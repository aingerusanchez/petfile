-- A closed account keeps its first name on the walks it gave.
--
-- `0015` let that name go: `created_by` was `on delete set null`, so closing
-- an account left its walks reading «Paseo». But a dog's log outlives the
-- accounts of the people who walked it — somebody who left, somebody who
-- died — and those walks happened. `docs/specs/2026-12-31-nombres-de-quien-
-- paseo-design.md` is the decision. Withdrawing access never lost the name,
-- and still does not: that account exists.
--
-- **How it works.** Just before an account is deleted, its first name is
-- copied to `private.past_walkers`, once per ficha it walked. The walk keeps
-- the account's id, and `walk_author_names` looks there last. The app does
-- not change: it already asks for `(user_id, name)` and matches the id.
--
-- **Why `pet_events.created_by` loses its foreign key.** The id has to outlive
-- the account: it is what ties a walk to its name, and what tells apart two
-- people called the same. Meals, medication and incidents of that account
-- keep the id too, since they share the table; nothing turns it into a name.
-- The other tables with an author keep their foreign key, and `0020` as it is.
--
-- **Why `force_created_by()` changes again.** `0020` lets an author become
-- null once the account is gone. On `pet_events` that id now stays, so whoever
-- may edit the walk could have emptied it through the API and taken the name
-- with it (measured). There, the author never becomes null.
--
-- **Why the table lives in `private`.** Nobody reads it but
-- `walk_author_names`, whose gate is `pet_role(p_pet_id) is not null`, and
-- PostgREST does not serve that schema (`0012`). No policy is needed because
-- no role is granted anything.
--
-- **To forget somebody**, delete their row here; their walks read «Paseo»:
--
--   delete from private.past_walkers where user_id = '…';
--
-- **It is not retroactive.** An account closed between `0020` and this file
-- has already lost its walks' author.
--
-- Measured on 2026-12-31 on a local Postgres 17.5 with these migrations,
-- because the e2e suite cannot close an account: it holds no `service_role`.
--
-- **Rerunnable, and it goes last.** Pasting `0010`, `0015` or `0020` again
-- puts an older function back; if that ever happens, paste this one after.

create table if not exists private.past_walkers (
  pet_id uuid not null references public.pets (id) on delete cascade,
  -- No foreign key, which is the point: the account it names is gone.
  user_id uuid not null,
  name text not null,
  primary key (pet_id, user_id)
);

comment on table private.past_walkers is
  'First name of each closed account that walked a pet, so its walks keep it. Written only by the before-delete trigger on auth.users and read only by public.walk_author_names. See 0022_past_walkers.sql.';

revoke all on private.past_walkers from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The name of a live account
-- ---------------------------------------------------------------------------
--
-- `0015`'s rule, moved here so the name kept is the name that was shown. Not
-- `security definer`: its two callers are, and nobody else may call it.

create or replace function private.account_first_name(p_user_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select split_part(
    coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), '')
    ),
    ' ',
    1
  )
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user_id;
$$;

revoke execute on function private.account_first_name(uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Keeping it
-- ---------------------------------------------------------------------------

create or replace function private.remember_past_walker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.past_walkers (pet_id, user_id, name)
  select walked.pet_id, old.id, kept.name
  from (
    select distinct e.pet_id
    from public.pet_events e
    where e.created_by = old.id and e.kind = 'walk'
  ) walked
  cross join (select private.account_first_name(old.id)) kept (name)
  where kept.name is not null
  on conflict (pet_id, user_id) do nothing;

  return old;
end;
$$;

revoke execute on function private.remember_past_walker()
  from public, anon, authenticated;

-- Before, not after: `profiles` cascades with the account and holds the name.
create or replace trigger on_auth_user_deleted_remember_walker
  before delete on auth.users
  for each row execute function private.remember_past_walker();

alter table public.pet_events
  drop constraint if exists pet_events_created_by_fkey;

-- ---------------------------------------------------------------------------
-- Not letting it be erased
-- ---------------------------------------------------------------------------
--
-- `0020`'s function with one condition more: `tg_table_name`.

create or replace function public.force_created_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- The author is observed, never declared. A caller with no session
    -- stores a null author; see `0010`.
    new.created_by := auth.uid();
  elsif tg_op = 'UPDATE' then
    if tg_table_name <> 'pet_events'
       and new.created_by is null
       and old.created_by is not null
       and not exists (
         select 1 from auth.users u where u.id = old.created_by
       )
    then
      -- The foreign key's `on delete set null`. Let it land.
      return new;
    end if;

    -- Including when it is null: an orphaned entry stays orphaned.
    new.created_by := old.created_by;
  else
    raise exception
      'force_created_by() fired on % and only knows INSERT and UPDATE', tg_op
      using errcode = '0A000',
            hint = 'This trigger must be declared BEFORE INSERT OR UPDATE FOR EACH ROW. On any other event it would have no row to pin and would silently do nothing.';
  end if;

  return new;
end;
$$;

comment on function public.force_created_by() is
  'Pins created_by to the caller on insert and to its previous value on update. Outside pet_events it may become null once the previous author''s account is gone, which is what the foreign key''s on delete set null needs. Written in 0010_authorship.sql, which explains why it is a trigger and not a policy; 0020_closed_account_authors.sql added the exception and 0022_past_walkers.sql took pet_events out of it.';

-- ---------------------------------------------------------------------------
-- Showing it
-- ---------------------------------------------------------------------------

create or replace function public.walk_author_names(p_pet_id uuid)
returns table (user_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select authors.user_id, authors.name
  from (
    select
      e.created_by as user_id,
      coalesce(private.account_first_name(e.created_by), w.name) as name
    from (
      select distinct ev.created_by
      from public.pet_events ev
      where ev.pet_id = p_pet_id
        and ev.kind = 'walk'
        and ev.created_by is not null
    ) e (created_by)
    left join private.past_walkers w
      on w.pet_id = p_pet_id and w.user_id = e.created_by
    where public.pet_role(p_pet_id) is not null
  ) authors
  where authors.name is not null;
$$;

comment on function public.walk_author_names(uuid) is
  'First name of each author of a walk on one pet, for callers with access to that pet; zero rows otherwise. Written in 0015_walk_author_names.sql, which explains why it is a function and not a wider policy on profiles; since 0022_past_walkers.sql a closed account keeps its name.';

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- What this file asks for and something outside it could have refused.

do $$
begin
  if exists (
    select 1
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.contype = 'f'
      and c.conrelid = 'public.pet_events'::regclass
      and a.attname = 'created_by'
  ) then
    raise exception
      'pet_events.created_by still has a foreign key, under another name'
      using hint = 'Closing an account would empty the author of its walks. Drop that constraint and rerun this file.';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgfoid = 'private.remember_past_walker()'::regprocedure
      and t.tgenabled in ('O', 'A')
  ) then
    raise exception 'no enabled trigger keeps the name of a deleted account';
  end if;

  if has_table_privilege('authenticated', 'private.past_walkers', 'select, insert, update, delete')
     or has_table_privilege('anon', 'private.past_walkers', 'select, insert, update, delete')
     or has_function_privilege('authenticated', 'private.account_first_name(uuid)', 'execute')
  then
    raise exception 'past walkers or account names are reachable by a signed-in account';
  end if;

  if has_function_privilege('anon', 'public.walk_author_names(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.walk_author_names(uuid)', 'execute')
  then
    raise exception 'walk_author_names(uuid) has the wrong grants';
  end if;
end;
$$;
