-- AVISO: si vuelves a pegar este fichero, pega 0022 después.
-- `0022_past_walkers.sql` takes `pet_events` out of the rule below: a walk
-- keeps its author, and the author their name.
--
-- Closing an account takes its name off the diary, as `0006` always said.
--
-- `created_by` is `references auth.users (id) on delete set null`, so that
-- closing an account leaves its entries in place and unsigned. **`0010` undid
-- that without meaning to.** The `set null` of a foreign key is an ordinary
-- UPDATE and fires the table's triggers, and `force_created_by()` answered
-- every UPDATE with `new.created_by := old.created_by`: Postgres wrote the
-- null, the trigger put the id back, and the row kept naming an account that
-- no longer exists. Nothing raised, because Postgres does not check again
-- what its own referential action wrote.
--
-- Reproduced on 2026-12-22 on a local Postgres 17.5 with these migrations, on
-- every table that carries the trigger. The household's database had no such
-- row that day (667 entries, all of them signed by a live account): no
-- account with entries had been closed yet.
--
-- What it cost is not on the screen — a walk by nobody and a walk by an
-- unknown id are both «Paseo» (`0015`). It is a foreign key that does not
-- hold: creating it again, which is what restoring a dump does, fails with
-- `23503`. And it is an identifier kept of somebody who asked to leave.
--
-- **The rule now: the author may become null when the previous author's
-- account is gone, and at no other time.** Everything else is `0010`'s: the
-- author is observed on insert, and an update that declares one, or declares
-- nobody, is overwritten with what was there, in silence.
--
-- **Why it asks `auth.users` and not who is calling.** «Let the null through
-- when the caller is the table's owner» would also fit the foreign key, which
-- runs its update as that role, and would let a statement typed in the SQL
-- editor unsign a living author. The question is about the account, so it is
-- asked of the account. By the time the trigger runs, the deleted row is
-- already invisible to the transaction that deleted it.
--
-- **Why `security definer`, which `0010` did not need.** `authenticated` has
-- no `select` on `auth.users`. As invoker the referential action would work,
-- and `update … set created_by = null` through the API would stop being
-- ignored and start failing with `42501 permission denied for table users`
-- (measured). The owner also has to see past that table's RLS, which has no
-- policies: a reader it blinds would find *nobody* there, and every author
-- would look like a closed account. That is the dangerous direction, so the
-- block below checks it.
--
-- `supabase/AGENTS.md` warns that a `definer` trigger answers callers who may
-- not write. This one tells them nothing: an insert reads no table, and an
-- update only reaches the trigger past the policy's `using`.
--
-- **Rerunnable, and never followed by `0010`.** Pasting `0010` again puts the
-- old function back; if that ever happens, this file goes last.
--
-- Numbered `0020`: `0018` and `0019` are the illnesses'. It depends on
-- neither — the tables are read from the catalog, not listed.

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
    if new.created_by is null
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
  'Pins created_by to the caller on insert and to its previous value on update, except that it may become null once the previous author''s account is gone. Written in 0010_authorship.sql, which explains why it is a trigger and not a policy; 0020_closed_account_authors.sql added the exception, without which the foreign key''s on delete set null was undone.';

-- ---------------------------------------------------------------------------
-- The rows already affected, and the verification
-- ---------------------------------------------------------------------------
--
-- One block, because both walk the same tables: every one in `public` whose
-- `created_by` points at `auth.users`. The clean-up goes through the trigger
-- like any other update, so it can only unsign what the rule above allows.
--
-- What no block can check without closing an account is that closing one
-- works. That was done on the local database named in the header.

do $$
declare
  fn constant regprocedure := 'public.force_created_by()'::regprocedure;
  fn_owner oid;
  authored regclass;
  tables integer := 0;
  left_over bigint;
begin
  select p.proowner into fn_owner
  from pg_proc p
  where p.oid = fn and p.prosecdef;

  if fn_owner is null then
    raise exception 'public.force_created_by() must be security definer';
  end if;

  if not has_table_privilege(fn_owner, 'auth.users', 'select')
     or not (
       select r.rolbypassrls or r.rolsuper from pg_roles r where r.oid = fn_owner
     )
  then
    raise exception
      'the owner of public.force_created_by() cannot see every row of auth.users'
      using hint = 'An account it cannot see looks closed, and its author could be erased by hand. Run this file as postgres, from the Supabase SQL editor.';
  end if;

  for authored in
    select c.conrelid::regclass
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.connamespace = 'public'::regnamespace
      and c.confrelid = 'auth.users'::regclass
      and a.attname = 'created_by'
  loop
    tables := tables + 1;

    if not exists (
      select 1
      from pg_trigger t
      where t.tgrelid = authored
        and not t.tgisinternal
        and t.tgfoid = fn
        and (t.tgtype & 23) = 23
        and t.tgenabled in ('O', 'A')
    ) then
      raise exception 'created_by is still writable by hand on: %', authored;
    end if;

    execute format(
      'update %s t set created_by = null
       where t.created_by is not null
         and not exists (select 1 from auth.users u where u.id = t.created_by)',
      authored
    );

    execute format(
      'select count(*) from %s t
       where t.created_by is not null
         and not exists (select 1 from auth.users u where u.id = t.created_by)',
      authored
    ) into left_over;

    if left_over > 0 then
      raise exception '% rows of % still name a closed account', left_over, authored;
    end if;
  end loop;

  -- `0006` has three and `0016` two. Fewer means the search above is blind,
  -- and a loop over nothing passes everything.
  if tables < 5 then
    raise exception 'only % tables with an author were found', tables;
  end if;
end;
$$;
