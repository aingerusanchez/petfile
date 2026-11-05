-- La función que decide deja de estar publicada en la API.
--
-- `0011_orphaned_photos.sql` put `pet_photo_is_orphaned` in `public` and
-- granted it to `authenticated`, which is the pair of lines `0007` writes for
-- `pet_role` and `0001` for `is_pet_owner`. For those two it is right: they
-- take a `pet_id` the caller either reaches or does not, and they answer
-- through `pet_owners`, so asking about somebody else's dog returns the same
-- thing as not asking. **This one is different, and it was missed:** its
-- answer is a fact about `public.pets` rather than about the caller, and
-- PostgREST publishes every function in `public` to every role holding
-- `EXECUTE`. So any signed-in account could call
--
--     POST /rest/v1/rpc/pet_photo_is_orphaned
--     { "object_name": "<uuid>/avatar.jpg" }
--
-- and read `false` as «that ficha exists». An **oracle**: it hands over no
-- name, no photo and no diary, only the yes/no — which is still a fact about
-- somebody else's records, answered to somebody with no relationship to them.
--
-- **What bounds it is the uuid, and that is a real bound rather than a
-- comfort.** The question cannot be asked without one, and a pet id is 122
-- bits of randomness: it is not guessed, enumerated or walked. Holding one
-- means having had that ficha in hand. So nothing here is a breach, and this
-- file is not a fix for an exploit — it is the removal of a question that
-- never needed answering from outside. It was written the day after `0011`
-- landed, by the review that read it, and it changes no behaviour at all.
--
-- ---------------------------------------------------------------------------
-- Por qué un esquema y no un `revoke`
-- ---------------------------------------------------------------------------
--
-- The first thing to try is `revoke execute … from authenticated`, and it
-- **breaks the photos**. A policy expression is evaluated as the querying
-- user, function permission checks included — which is the same property
-- `0011`'s header leans on for the opposite reason, where a bare subquery
-- meeting the caller's RLS was the trap. The caller therefore needs `EXECUTE`
-- for the policy to be able to decide at all, and without it every read of
-- every pet photo fails rather than denies.
--
-- The grant has to stay, so the **publication** is what moves. PostgREST
-- serves only the schemas it is configured with — on Supabase, `public` and
-- `graphql_public` — and refuses `Accept-Profile` for anything else. A
-- function in `private` is therefore reachable from inside the database,
-- where the policy is, and from nowhere over HTTP. The asymmetry is the whole
-- of this file.
--
-- **One thing to check before trusting that**, because it is configuration
-- rather than schema and no `do $$` block below can see it: Dashboard → API
-- Settings → Exposed schemas must not list `private`. It does not by default,
-- and nothing in this repo adds it. `e2e/sharing-policies.spec.ts` asserts
-- the closure from outside, over the real API, which is the only check that
-- actually covers this.
--
-- ---------------------------------------------------------------------------
-- La función que sí se queda en `public`
-- ---------------------------------------------------------------------------
--
-- `orphaned_photos_installed()` exists for the e2e suite, which has to tell
-- «this migration is not applied, skip and say so» from «it is applied and
-- broken, fail». Until now it told them apart by calling
-- `pet_photo_is_orphaned` over RPC — the exact door this file closes — so the
-- probe had to be replaced along with it.
--
-- **It takes no arguments, which is what stops it being the same mistake.**
-- An oracle is a function whose answer depends on what you ask it about;
-- this one answers the same thing to everybody, about the deployment rather
-- than about anybody's dog. It is also not a catalog read: it calls the
-- private function at both of its ends, so a `private` function that exists
-- and is wrong reads as not installed rather than as fine.
--
-- The uuid in it is fixed rather than generated, so the function can honestly
-- be `stable`. If a pet ever held that exact id the probe would answer false
-- and the suite would skip a test — the failure is in the safe direction, and
-- the id is a v4 nobody will be assigned.
--
-- ---------------------------------------------------------------------------
-- Rerun, y la trampa de volver a pegar 0011
-- ---------------------------------------------------------------------------
--
-- Rerunnable, like every file here, and it needs nothing from `0011` — on a
-- database that went straight from `0009` to this file the policies get the
-- same branch and the `drop` below is a no-op. What it is **not** safe under
-- is `0011` being pasted *after* it: that file recreates the function in
-- `public`, grants it again, and points both policies back at it, which
-- reopens exactly what this one closes. `0011`'s header now says so at the
-- top. If both are ever pasted, this one goes last.
--
-- `alter policy`, never `drop` + `create`, for `0002`'s reason and `0009`'s.

-- ---------------------------------------------------------------------------
-- El esquema
-- ---------------------------------------------------------------------------
--
-- `usage` and nothing else, to `authenticated` and nothing else. `usage` on a
-- schema is the right to resolve a name inside it; it confers no privilege on
-- anything there, so the `grant execute` below stays the only thing that lets
-- the policy's call land. It gives away no enumeration either — `pg_proc` is
-- world-readable with or without this.
create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated;

comment on schema private is
  'Helpers called from inside RLS policies that must not be reachable over PostgREST. Written in 0012_private_orphan_check.sql: a policy expression runs as the querying user, so it needs EXECUTE, and the only way to keep the grant while removing the HTTP route is to put the function in a schema the API does not serve.';

-- ---------------------------------------------------------------------------
-- La función, movida sin tocarla
-- ---------------------------------------------------------------------------
--
-- Byte for byte `0011`'s body, which is deliberate: this file is about where
-- the function lives, and a rewrite smuggled into a move is the kind of
-- change nobody reviews. The two nullities, the `security definer` and the
-- reasons for both are documented at length in `0011_orphaned_photos.sql`,
-- and that header remains the explanation of what this does and why it is
-- not the `not exists` it looks like it should have been.
create or replace function private.pet_photo_is_orphaned(object_name text)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  segment text;
  owner_id uuid;
begin
  segment := (storage.foldername(object_name))[1];

  -- An object at the bucket root has no folder at all. See 0011's header.
  if segment is null then
    return false;
  end if;

  begin
    owner_id := segment::uuid;
  exception
    when invalid_text_representation then
      -- Not a pet id, so not a pet's abandoned photo. See 0011's header.
      return false;
  end;

  return not exists (select 1 from public.pets p where p.id = owner_id);
end;
$$;

comment on function private.pet_photo_is_orphaned(text) is
  'Whether a pet-photos object name begins with a pet id that no longer has a row. Written in 0011_orphaned_photos.sql, which explains why it is a function and not the not-exists it looks like: a subquery inside a policy meets the caller''s RLS, so a non-member would read "I cannot see that pet" as "that pet is gone" and be handed the delete on a live dog''s photo. Moved out of public in 0012_private_orphan_check.sql, where PostgREST was publishing it as an existence oracle for any pet id.';

revoke execute on function private.pet_photo_is_orphaned(text) from public;
grant execute on function private.pet_photo_is_orphaned(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Las dos políticas, apuntadas al sitio nuevo
-- ---------------------------------------------------------------------------
--
-- Identical to `0011`'s but for the schema on the call. Both, for the reason
-- that file paid for: the Storage API has to find an object before it can
-- delete it, so the branch on DELETE alone permits nothing at all.
alter policy "pet photos readable by their owners"
  on storage.objects
  using (
    bucket_id = 'pet-photos'
    and (
      exists (
        select 1
        from public.pet_owners po
        where po.user_id = auth.uid()
          and po.pet_id::text = (storage.foldername(name))[1]
          and public.pet_role(po.pet_id) is not null
      )
      or (
        auth.uid() is not null
        and private.pet_photo_is_orphaned(name)
      )
    )
  );

alter policy "pet photos deletable by their owners"
  on storage.objects
  using (
    bucket_id = 'pet-photos'
    and (
      exists (
        select 1
        from public.pet_owners po
        where po.user_id = auth.uid()
          and po.pet_id::text = (storage.foldername(name))[1]
          and public.pet_role(po.pet_id) in ('owner', 'tutor')
      )
      or (
        auth.uid() is not null
        and private.pet_photo_is_orphaned(name)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- La de public, retirada
-- ---------------------------------------------------------------------------
--
-- After the two `alter policy` above, nothing depends on it. If this raises
-- `cannot drop … because other objects depend on it`, one of them did not
-- take and the policy is still pointed at the old function — which is a far
-- better outcome than this dropping cleanly and the photos failing to load,
-- and is why the drop is here rather than before the alters.
drop function if exists public.pet_photo_is_orphaned(text);

-- ---------------------------------------------------------------------------
-- La sonda de la suite
-- ---------------------------------------------------------------------------
create or replace function public.orphaned_photos_installed()
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  return private.pet_photo_is_orphaned('avatar.jpg') is false
     and private.pet_photo_is_orphaned(
           '00000000-0000-4000-8000-000000000000/avatar.jpg') is true;
exception
  -- Not applied, or applied and the schema is gone. Either way the test this
  -- guards has nothing to assert against, which is a skip and not a failure.
  when undefined_function or invalid_schema_name or insufficient_privilege then
    return false;
end;
$$;

comment on function public.orphaned_photos_installed() is
  'Whether 0012_private_orphan_check.sql is applied, for e2e/sharing.ts to tell a missing migration from a broken one. It takes no argument on purpose: the probe it replaced asked private.pet_photo_is_orphaned about an id, which is the existence oracle 0012 exists to close.';

revoke execute on function public.orphaned_photos_installed() from public;
grant execute on function public.orphaned_photos_installed() to authenticated;

-- ---------------------------------------------------------------------------
-- La comprobación
-- ---------------------------------------------------------------------------
--
-- Three things this block can see and `0011`'s could not, because they are
-- the subject of this file rather than its side effects:
--
--   * **`proacl` is read rather than assumed.** A `revoke … from public` that
--     did not run leaves `proacl` null, and a null acl means the default —
--     `EXECUTE` to `PUBLIC`, which on a `security definer` is the function's
--     whole protection handed to `anon`. `aclexplode` of a null acl returns
--     no rows, so «no PUBLIC grant found» is exactly what the unprotected
--     state looks like. Both halves are therefore checked: not null, and no
--     grantee 0.
--
--   * **The old function is gone**, not merely unreferenced. Leaving it in
--     `public` with its grant intact would pass every other check here and
--     close nothing.
--
--   * **The policies name the private one.** `strpos` for `private.pet_photo`
--     rather than for the bare name, which `0011`'s version would still match
--     after this file had failed to do anything.
--
-- What it still cannot see is the one thing that would undo all of it: the
-- project's Exposed schemas setting. That is asserted from outside, in
-- `e2e/sharing-policies.spec.ts`.
do $$
declare
  live uuid;
  blind text;
  undecided text;
begin
  if to_regprocedure('private.pet_photo_is_orphaned(text)') is null then
    raise exception
      'private.pet_photo_is_orphaned(text) does not exist'
      using hint = 'This file creates it. If the create failed, the two alter policy statements below it will have failed too and the pet photos are still being decided by the public function. Rerun this whole file.';
  end if;

  if not exists (
    select 1
    from pg_proc
    where oid = 'private.pet_photo_is_orphaned(text)'::regprocedure
      and prosecdef
  ) then
    raise exception
      'private.pet_photo_is_orphaned(text) is not SECURITY DEFINER'
      using hint = 'Without it the function reads public.pets through the caller''s own RLS, so a non-member sees no row for a pet that exists, reads that as "the pet is gone", and may delete a live dog''s photo. Rerun this whole file. The behavioural checks below pass either way, because the SQL editor bypasses RLS.';
  end if;

  if to_regprocedure('public.pet_photo_is_orphaned(text)') is not null then
    raise exception
      'public.pet_photo_is_orphaned(text) is still there'
      using hint = 'That is the function PostgREST publishes, and leaving it standing closes nothing even with the policies pointed elsewhere. The drop in this file is conditional on nothing depending on it; if it raised, one of the two alter policy statements did not take. Rerun this whole file.';
  end if;

  if (select proacl is null
        from pg_proc
       where oid = 'private.pet_photo_is_orphaned(text)'::regprocedure)
  then
    raise exception
      'private.pet_photo_is_orphaned(text) carries the default grant'
      using hint = 'A null proacl is Postgres''s default for a function, and that default is EXECUTE to PUBLIC — which on a security definer hands anon everything it can read. The revoke in this file is what makes proacl non-null. Rerun this whole file.';
  end if;

  if exists (
    select 1
    from pg_proc p, aclexplode(p.proacl) a
    where p.oid = 'private.pet_photo_is_orphaned(text)'::regprocedure
      and a.grantee = 0
      and a.privilege_type = 'EXECUTE'
  ) then
    raise exception
      'private.pet_photo_is_orphaned(text) is executable by PUBLIC'
      using hint = 'Grantee 0 is PUBLIC, which includes anon. The schema keeps it off the API either way, but a security definer function readable by every role is not something to leave standing on the strength of one configuration setting. Rerun this whole file.';
  end if;

  if not has_function_privilege(
       'authenticated', 'private.pet_photo_is_orphaned(text)', 'EXECUTE')
     or not has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception
      'authenticated cannot call private.pet_photo_is_orphaned(text)'
      using hint = 'A policy expression is evaluated as the querying user, function permission checks included, so without both the schema USAGE and the function EXECUTE every read of every pet photo fails rather than denies. This is the one way to get this file wrong that takes the feature down. Rerun this whole file.';
  end if;

  if private.pet_photo_is_orphaned(gen_random_uuid()::text || '/avatar.jpg')
     is not true then
    raise exception
      'pet_photo_is_orphaned() does not recognise an abandoned photo'
      using hint = 'A path whose first segment is a uuid with no row in public.pets is exactly what deleting a ficha leaves behind. If this fails, deleting a pet still strands its photo in the bucket. Rerun this whole file.';
  end if;

  if private.pet_photo_is_orphaned('avatar.jpg') is not false then
    raise exception
      'pet_photo_is_orphaned() calls an object at the bucket root abandoned'
      using hint = 'storage.foldername() drops the file name, so it returns an empty array for a root-level object and [1] is null. The function must answer false for a null segment. Rerun this whole file.';
  end if;

  if private.pet_photo_is_orphaned('not-a-pet-id/avatar.jpg') is not false then
    raise exception
      'pet_photo_is_orphaned() mistakes an unparseable prefix for an abandoned photo'
      using hint = 'A first segment that is not a uuid is not a pet id. The cast must be caught and answered false — "I could not parse it" is not "it is abandoned". Rerun this whole file.';
  end if;

  select id into live from public.pets limit 1;

  if live is not null
     and private.pet_photo_is_orphaned(live::text || '/avatar.jpg')
         is not false then
    raise exception
      'pet_photo_is_orphaned() calls a live pet''s photo abandoned'
      using hint = 'This is the branch that protects every dog in the database: while a pets row exists, the orphan branch must be false and 0009''s membership test must be the whole rule. Rerun this whole file.';
  end if;

  if to_regprocedure('public.orphaned_photos_installed()') is null
     or public.orphaned_photos_installed() is not true then
    raise exception
      'public.orphaned_photos_installed() is missing or answers no'
      using hint = 'It calls the private function at both ends and returns false rather than raising when it cannot. Answering false here, with every check above passed, means it is looking somewhere other than where this file put the function. Rerun this whole file.';
  end if;

  select string_agg(format('"%s"', wanted.policyname), ', '
                    order by wanted.policyname)
    into blind
  from (values ('pet photos readable by their owners'),
               ('pet photos deletable by their owners')) as wanted(policyname)
  left join pg_policies p
    on p.schemaname = 'storage'
   and p.tablename = 'objects'
   and p.policyname = wanted.policyname
  where p.qual is null
     or strpos(p.qual, 'private.pet_photo_is_orphaned') = 0;

  if blind is not null then
    raise exception
      'these pet-photos policies do not use the private check: %', blind
      using hint = 'Both are needed and the DELETE one alone is not enough: the Storage API has to find an object before it can delete it, so without the branch on the SELECT policy the removal comes back empty with no error. A policy named here is either missing — 0005 creates it and 0009 rewrites it, so apply those first — or still calling the public function this file drops. Rerun this whole file.';
  end if;

  select string_agg(format('"%s"', p.policyname), ', ' order by p.policyname)
    into undecided
  from pg_policies p
  where p.schemaname = 'storage'
    and p.tablename = 'objects'
    and p.policyname in ('pet photos readable by their owners',
                         'pet photos deletable by their owners')
    and strpos(coalesce(p.qual, ''), 'pet_role') = 0;

  if undecided is not null then
    raise exception
      'these pet-photos policies decide without public.pet_role: %', undecided
      using hint = '0009_role_aware_policies.sql raises on every policy on storage.objects that names the pet-photos bucket without consulting pet_role, because membership alone reads a lapsed sitter and a relative as full tutors. The orphan branch is an addition to that test, never a replacement for it. Rerun this whole file.';
  end if;
end;
$$;
