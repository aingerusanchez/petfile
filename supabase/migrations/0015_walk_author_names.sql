-- AVISO: si vuelves a pegar este fichero, pega 0022 después.
-- `0022_past_walkers.sql` replaces the function below, so that a deleted
-- account keeps its name; what this header says about losing it is history.
--
-- Who walked the dog, by first name, and to nobody but the household.
--
-- `pet_events.created_by` has recorded the author of every entry since `0006`
-- and `0010` pins it, but the app could never turn that id into a name:
-- `profiles` is readable by its owner alone (`0001`, `profiles are
-- self-readable`), and `pet_owners`, which the household can read (`0008`),
-- carries no names. The diary now titles a walk «Paseo con Mikel», so it needs
-- one. `docs/specs/2026-12-18-quien-pasea-design.md` is the decision; this is
-- the only thing in the schema it needed.
--
-- **Why a function, and not a wider policy on `profiles`.** The spec for the
-- dog's profile (§10, amendment 4) already refused to widen that policy: it
-- would hand every co-member the full name and the photo, and a `using` written
-- wrong on that table crosses accounts. This function hands out less than any
-- policy could — **the first name, of the authors of walks, of one ficha** —
-- and nothing else leaves: no surname, no avatar, no email, no author of a meal
-- or a treatment. The household's own rule for what it asks of a person is the
-- onboarding form's, and the same one applies to what it shows of them.
--
-- **Why `security definer`.** It has to read `profiles` and `auth.users` past
-- their own RLS. The gate is its first and only condition,
-- `pet_role(p_pet_id) is not null`, which is the same question every
-- read policy on a pet table asks since `0009`.
--
-- **Zero rows for a stranger, and that is not an oracle.** A caller without
-- access gets an empty set, which is also exactly what a ficha with no walks
-- answers, so the call cannot tell a ficha that exists from one that does not
-- — the property `0012` had to restore for `pet_photo_is_orphaned`. It does
-- not raise for the same reason.
--
-- **The name is `profiles.display_name`, and failing that Google's own.**
-- `0001`'s backfill created profiles **with no name** for every account that
-- had signed in before it ran, and nothing ever rewrites `display_name`, so an
-- account in that state would title its walks «Paseo» for good.
-- `raw_user_meta_data` is what Google sent at the last sign-in — `full_name`
-- or `name`, the same pair `handle_new_user` and `lib/auth.tsx` read. A blank
-- value counts as absent at every step, so "   " falls through to the next
-- source rather than becoming an empty name.
--
-- **It belongs to an author, not to a member.** The join is to whoever wrote
-- the walk, not to `pet_owners`, so a person whose access is withdrawn keeps
-- their name on the walks they gave: their profile still exists. Only a
-- deleted account loses it — `created_by` is `on delete set null` — and then
-- the title is «Paseo», which is still true.
--
-- **When the invitation's alias arrives** (§10 of the same spec), it goes
-- here, ahead of the Google name, and the app does not change. The accepted
-- consequence is written in the design: the name is read when shown, so
-- renaming somebody retitles their old walks too.
--
-- **Numbered `0015`, not `0014`.** A `0014` was written, applied and removed
-- on 16-12-2026 (`supabase/AGENTS.md`); this file has nothing to do with it,
-- and reusing the number would make every mention of «0014» ambiguous.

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
      split_part(
        coalesce(
          nullif(btrim(p.display_name), ''),
          nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
          nullif(btrim(u.raw_user_meta_data ->> 'name'), '')
        ),
        ' ',
        1
      ) as name
    from (
      select distinct ev.created_by
      from public.pet_events ev
      where ev.pet_id = p_pet_id
        and ev.kind = 'walk'
        and ev.created_by is not null
    ) e (created_by)
    left join public.profiles p on p.id = e.created_by
    left join auth.users u on u.id = e.created_by
    where public.pet_role(p_pet_id) is not null
  ) authors
  where authors.name is not null;
$$;

comment on function public.walk_author_names(uuid) is
  'First name of each author of a walk on one pet, for callers with access to that pet; zero rows otherwise. Written in 0015_walk_author_names.sql, which explains why it is a function and not a wider policy on profiles.';

-- Name the roles, and keep `from public` beside them: Supabase grants new
-- functions in `public` to `anon` and `authenticated` by name, which revoking
-- from PUBLIC alone never touches (`0008`'s privileges section, measured).
-- `authenticated` gets it back because the app calls it; `anon` does not,
-- although the gate would already answer it with nothing — a function that is
-- only safe because of its own `where` is one edit away from not being safe.
revoke execute on function public.walk_author_names(uuid)
  from public, anon, authenticated;
grant execute on function public.walk_author_names(uuid) to authenticated;

-- Verification. What a catalog can say, it says here: the function exists, is
-- a definer with an empty search_path, and `anon` cannot execute it. What it
-- cannot say — that a stranger really gets zero rows over the API — is
-- `e2e/sharing-policies.spec.ts`'s «un extraño no saca nombres de una ficha
-- ajena».
do $$
declare
  fn oid := to_regprocedure('public.walk_author_names(uuid)');
begin
  if fn is null then
    raise exception 'public.walk_author_names(uuid) is missing';
  end if;
  if not (select prosecdef from pg_proc where oid = fn) then
    raise exception 'public.walk_author_names(uuid) is not security definer';
  end if;
  if not coalesce(
    (select 'search_path=""' = any (proconfig) from pg_proc where oid = fn),
    false
  ) then
    raise exception 'public.walk_author_names(uuid) has no empty search_path';
  end if;
  if has_function_privilege('anon', fn, 'execute') then
    raise exception 'anon can execute public.walk_author_names(uuid)';
  end if;
  if not has_function_privilege('authenticated', fn, 'execute') then
    raise exception 'authenticated cannot execute public.walk_author_names(uuid)';
  end if;
end;
$$;
