-- AVISO: si vuelves a pegar este fichero, pega 0012 después.
--
-- `0012_private_orphan_check.sql` moves `pet_photo_is_orphaned` out of
-- `public`, where PostgREST was publishing it as an existence oracle for any
-- pet id, and points both policies below at the copy it puts in `private`.
-- This file recreates the public one, grants it again, and points the
-- policies back at it — so rerunning it on its own reopens what `0012`
-- closed. Nothing else here changed: the rest of this header is still the
-- explanation of what the branch does, why it is not a trigger, why it is
-- not the bare `not exists` it looks like, and why it takes two policies.
--
-- Borrar la ficha deja de abandonar la foto en el bucket.
--
-- `v0.30.1` inverted the two halves of «Borrar la ficha» in
-- `app/(tabs)/profile.tsx`: the row goes first and the photo after it. That
-- was the conservative direction and it is not in question here — since
-- `0009_role_aware_policies.sql` removing the photo is
-- `pet_role(...) in ('owner','tutor')` while deleting the ficha is
-- `pet_role(id) = 'owner'`, so the household's second tutor used to exercise
-- the permission they keep *before* the one they lost: the dog's photo was
-- really gone, the row was not, and the screen said «Borrada».
--
-- **The cost of inverting it is this file.** `pet_owners.pet_id` is
-- `on delete cascade` (`0001_initial_schema.sql`) and all four Storage
-- policies resolve access through `pet_owners`. The instant the `pets` row
-- goes, there is no membership row left to pass through, so **nobody** can
-- delete that object any more: `removePetPhoto` is refused exactly as
-- silently as the row delete used to be, and the file stays in a private
-- bucket that nothing can read, sign or remove. `lib/pets.ts` and the screen
-- both say so in a comment, and both of those comments stop being true with
-- this file.
--
-- ---------------------------------------------------------------------------
-- Por qué no es un disparador, que es lo que se va a proponer
-- ---------------------------------------------------------------------------
--
-- The natural-looking fix is an `after delete` trigger on `public.pets`,
-- `security definer`, deleting from `storage.objects` where the first path
-- segment is the pet's id. **It is the wrong tool twice, and the second
-- reason survives the first.**
--
--   * **Supabase rejects it.** Their Storage release of 2026-03-05 reports
--     that `DELETE FROM storage.objects` run directly in SQL was the most
--     common cause of orphaned objects, and that a statement-level trigger
--     now rejects `DELETE` on the Storage schema tables — on by default, for
--     every project, with the Storage API setting the flag that exempts its
--     own deletes. An exception inside an `after delete` trigger aborts the
--     transaction that fired it, so `delete from pets` would fail and **no
--     ficha could be deleted at all**. That trades a leaked file for a dead
--     feature, and it would land the day somebody pasted the migration.
--
--   * **And where it got through it would make the orphan worse.** The
--     documentation is explicit — deleting an object with a SQL query «will
--     not remove the object from the bucket and will result in the object
--     being orphaned». The row in `storage.objects` is metadata; the bytes
--     live in S3. Deleting the row destroys the only handle anybody has for
--     ever finding those bytes again, which turns a file somebody can list
--     into one nobody can. A findable orphan is strictly better than an
--     unfindable one.
--
-- So the removal stays where it already is: the Storage API call at the foot
-- of `handleDelete`, which deletes the row *and* the object, and which this
-- file's one job is to stop having refused.
--
-- ---------------------------------------------------------------------------
-- Lo que sí hace
-- ---------------------------------------------------------------------------
--
-- The same branch on **two** policies, SELECT and DELETE: an object whose
-- first path segment is not any pet's id may be found, and removed, by any
-- signed-in account.
--
-- **That it takes two is measured, and the first version of this file got it
-- wrong.** With the branch on DELETE alone the removal still came back empty.
-- The Storage API has to *find* an object before it can delete it, so the
-- binding constraint was never the DELETE policy — it was SELECT, which also
-- resolves through `pet_owners` and therefore also died with the membership.
-- Measured against a database with that first version applied: the function
-- answered `true`, `list()` returned `[]`, `createSignedUrl` answered «Object
-- not found», and `remove()` returned `[]` with no error. A policy that
-- permits deleting something invisible permits nothing at all.
--
-- **No SQL check could have caught it**, which is worth knowing before
-- trusting the block at the foot of this file: the catalog says the DELETE
-- policy carries the branch, and it did. What the catalog cannot say is that
-- the service deleting the object needs a different policy to see it first.
-- Only `e2e/sharing-policies.spec.ts` found this, against the real Storage
-- API, which is the argument for that test existing at all.
--
-- **It gives nothing away about a live dog, and that is the half that
-- matters.** The prefix is the pet's id. If a `pets` row with that id exists
-- both branches are false and `0009`'s predicates are the whole rule, so a
-- live dog's photo is exactly as protected as it was yesterday. The state
-- cannot be manufactured either: reaching it takes a deleted pet, and `0009`
-- leaves deleting to the `owner`.
--
-- **What it does widen is reading an abandoned object, and that is said out
-- loud rather than buried.** Before this file nobody could read one; now any
-- signed-in account can, until it is collected — and «can» is the whole of
-- it: list the folder, download the bytes, sign a url for them, remove them.
--
-- **This paragraph used to say the uuid bounded that, and it does not.** The
-- claim was that the id is 122 bits of randomness, so holding it means having
-- had access to that ficha before it was deleted. A stranger does not need to
-- hold it: the bucket hands it over. Measured on 2026-11-05 with a throwaway
-- Playwright spec against the real Storage API, signed in as an account with
-- no membership of any kind. With the pet alive, `list('')` answered `[]` and
-- so did `list('<petId>')`. With the `pets` row deleted and the object left
-- behind — which is exactly what a failed removal leaves — `list('')`
-- answered `["<petId>"]`, `list('<petId>')` answered `["avatar.jpg"]`,
-- `download()` returned the photo and `createSignedUrl()` succeeded. The
-- folder name *is* the pet id, so the branch that makes an orphan collectable
-- also enumerates every orphan there is, to anybody with an account.
--
-- The other two bounds stand. There is no ficha behind it any more, so the
-- object is the whole of what is exposed: no name, no dates, no diary. And in
-- the normal path the window is the milliseconds between the row delete and
-- the removal on the next line of `handleDelete`. **But the long window is
-- precisely the failure case**, and that is the uncomfortable half: an
-- uncollected orphan is what this file exists to make recoverable, so the
-- state in which the exposure lasts is the state this branch is for.
--
-- Narrower was not available *here*: SELECT on `storage.objects` is one
-- permission covering both finding an object and fetching it, so "may delete"
-- cannot be granted without it. Narrower is available one layer up, and is a
-- known follow-up rather than an oversight — a `before delete` trigger on
-- `pets` recording who was a member, so this branch can ask «was I in this
-- household» instead of «does this ficha exist».
--
-- `auth.uid() is not null` is on the branch rather than implied by the grant
-- below. The grant is what actually keeps `anon` out; the clause is what says
-- so where the rule is read, because this branch exists for an app finishing
-- its own delete and for nothing else.
--
-- ---------------------------------------------------------------------------
-- La trampa, que es por qué hay una función y no un `not exists`
-- ---------------------------------------------------------------------------
--
-- The spelling that reads naturally is inline:
--
--     not exists (
--       select 1 from public.pets p
--       where p.id::text = (storage.foldername(name))[1]
--     )
--
-- **and it is a privilege escalation.** A subquery inside a policy is
-- evaluated as the caller, so it meets `pets`'s own RLS, and since `0009`
-- that policy is `pet_role(id) is not null`. A non-member therefore sees no
-- row for a ficha that very much exists, «I cannot see it» becomes «it is not
-- there», the branch turns true, and they may delete a live dog's photo —
-- which is the precise thing `0009` spent four `alter policy` on storage
-- preventing. The version that is easy to read is the version that is wrong.
--
-- So the existence question is asked by a `security definer` function, which
-- answers it from outside RLS, and the policy below never contains a bare
-- `select … from public.pets`. The function is the whole of the defence; it
-- is not a tidying.
--
-- ---------------------------------------------------------------------------
-- Las dos nulidades
-- ---------------------------------------------------------------------------
--
-- **`storage.foldername` drops the file name**, returning the folder parts
-- alone, so for an object at the bucket root it returns an **empty array**
-- rather than an array holding the name. `[1]` is then null, `null::uuid` is
-- null, and `p.id = null` matches nothing — so the obvious code would call a
-- root-level object abandoned and hand anybody the delete on it. The function
-- answers false for a null segment.
--
-- **A segment that is not a uuid raises** `invalid_text_representation` on the
-- cast, and a raise inside a policy is a failed statement rather than a
-- denial — which is a policy somebody can switch off from outside by putting
-- a badly named object in the bucket. Nothing can do that today: every insert
-- policy compares against `po.pet_id::text`, which no malformed string
-- equals. The function catches it anyway and answers false, because «I could
-- not parse it» is not «it is abandoned», and because the cost of being wrong
-- here is every delete on the bucket.
--
-- ---------------------------------------------------------------------------
-- Lo que no lleva
-- ---------------------------------------------------------------------------
--
-- **It does not collect the orphans already in the bucket.** It makes them
-- collectable, which is the half that needs SQL: with this policy in force
-- any signed-in account may remove them through the Storage API, and their
-- paths are `<pet_id>/avatar.<ext>` for ids no longer in `pets`. The sweep is
-- therefore a script against the Storage API, not another migration — and
-- deliberately not a `delete from storage.objects`, for the second reason at
-- the top of this file. `docs/supabase-setup.md` carries the query that lists
-- them.
--
-- **No change to the two write policies.** Putting a photo on a pet, and
-- replacing it, are operations on a pet that still exists; neither has the
-- problem this file is about, and an abandoned object nobody may write is one
-- that cannot be used as somewhere to park a file.
--
-- ---------------------------------------------------------------------------
-- Rerun
-- ---------------------------------------------------------------------------
--
-- `alter policy`, never `drop` + `create`, for `0002`'s reason and `0009`'s:
-- there is no instant at which the object stands unprotected. And the new
-- predicate still names `pet_role`, which is not decoration — `0009`'s
-- verification block raises on **every** policy on `storage.objects` that
-- mentions the bucket without consulting `pet_role`, so a version of this
-- branch that dropped the membership `exists` would pass today and fail the
-- next time `0009` is pasted.

-- ---------------------------------------------------------------------------
-- La función
-- ---------------------------------------------------------------------------
--
-- `security definer` for the reason `0001` gives for `is_pet_owner` and
-- `0007` for `pet_role`: it is called from inside a policy, and a policy that
-- reads a table through the caller's own RLS evaluates a policy inside a
-- policy. `stable` because it reads a table and nothing else.
create or replace function public.pet_photo_is_orphaned(object_name text)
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

  -- An object at the bucket root has no folder at all. See the header.
  if segment is null then
    return false;
  end if;

  begin
    owner_id := segment::uuid;
  exception
    when invalid_text_representation then
      -- Not a pet id, so not a pet's abandoned photo. See the header.
      return false;
  end;

  return not exists (select 1 from public.pets p where p.id = owner_id);
end;
$$;

comment on function public.pet_photo_is_orphaned(text) is
  'Whether a pet-photos object name begins with a pet id that no longer has a row. Written in 0011_orphaned_photos.sql, which explains why it is a function and not the not-exists it looks like: a subquery inside a policy meets the caller''s RLS, so a non-member would read "I cannot see that pet" as "that pet is gone" and be handed the delete on a live dog''s photo.';

-- The default grant on a function is EXECUTE to PUBLIC, which on a
-- `security definer` is the whole of its protection handed to `anon`. Same
-- pair of lines as `0007` writes for `pet_role`, for the same reason.
revoke execute on function public.pet_photo_is_orphaned(text) from public;
grant execute on function public.pet_photo_is_orphaned(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Las dos políticas
-- ---------------------------------------------------------------------------
--
-- **SELECT first, because it is the one that was missing.** `0009`'s branch
-- is unchanged and still first: everybody with live access sees the photo.
-- The second is what lets the Storage API find an abandoned object, which is
-- the step that has to succeed before the DELETE policy below is ever
-- consulted.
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
        and public.pet_photo_is_orphaned(name)
      )
    )
  );

-- The first branch is `0009`'s, unchanged and still first: ending up with no
-- image is part of editing it, and it is a tutor's to do.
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
        and public.pet_photo_is_orphaned(name)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- La comprobación
-- ---------------------------------------------------------------------------
--
-- **The behavioural half cannot see the failure that matters, which is why
-- there is a catalog half.** This block runs in the SQL editor as `postgres`,
-- who bypasses RLS on `public.pets` — so a `pet_photo_is_orphaned` recreated
-- by hand *without* `security definer` would answer every question below
-- correctly and still hand a non-member a live dog's photo in production.
-- `prosecdef` is the only thing that catches it, and it is the single most
-- expensive way this file can be got wrong.
--
-- The four behavioural cases are the four branches of the function, in the
-- order the header introduces them, and `is not true` / `is not false` rather
-- than `not` so that a null — which a future rewrite could return and which
-- `not null` would quietly swallow — lands on the raise.
--
-- The live-pet case is skipped when the database has no pets at all, which is
-- a legitimate state for a fresh project; everything else holds unconditionally.
--
-- `qual` is read back rather than trusted because `alter policy` succeeding
-- says the statement ran, not that this file's version of it ran: a later
-- hand edit in the dashboard leaves the policy standing under the same name.
-- `strpos` rather than `like`, for `0009`'s reason — `_` is a wildcard in
-- `LIKE` and both tokens here are full of them.
--
-- **Both policies are checked, and the first version of this block checked
-- only DELETE.** It passed, and the feature did not work: see the header. The
-- `left join` is what makes a policy that is not there at all get reported
-- rather than skipped, which a plain `where` over `pg_policies` would do
-- silently.
--
-- **And this block still cannot prove the feature works**, which is the
-- honest limit of it: everything here is the catalog agreeing with the file,
-- and the thing that was wrong was a fact about the Storage API that no
-- catalog states. The proof is `e2e/sharing-policies.spec.ts`.
do $$
declare
  live uuid;
  blind text;
  undecided text;
begin
  if not exists (
    select 1
    from pg_proc
    where oid = 'public.pet_photo_is_orphaned(text)'::regprocedure
      and prosecdef
  ) then
    raise exception
      'public.pet_photo_is_orphaned(text) is not SECURITY DEFINER'
      using hint = 'Without it the function reads public.pets through the caller''s own RLS, so a non-member sees no row for a pet that exists, reads that as "the pet is gone", and may delete a live dog''s photo. Rerun this whole file. Note that the behavioural checks below pass either way, because the SQL editor bypasses RLS.';
  end if;

  if public.pet_photo_is_orphaned(gen_random_uuid()::text || '/avatar.jpg')
     is not true then
    raise exception
      'pet_photo_is_orphaned() does not recognise an abandoned photo'
      using hint = 'A path whose first segment is a uuid with no row in public.pets is exactly what deleting a ficha leaves behind. If this fails, deleting a pet still strands its photo in the bucket. Rerun this whole file.';
  end if;

  if public.pet_photo_is_orphaned('avatar.jpg') is not false then
    raise exception
      'pet_photo_is_orphaned() calls an object at the bucket root abandoned'
      using hint = 'storage.foldername() drops the file name, so it returns an empty array for a root-level object and [1] is null. The function must answer false for a null segment; a null compared against pets.id matches nothing and would read as "abandoned". Rerun this whole file.';
  end if;

  if public.pet_photo_is_orphaned('not-a-pet-id/avatar.jpg') is not false then
    raise exception
      'pet_photo_is_orphaned() mistakes an unparseable prefix for an abandoned photo'
      using hint = 'A first segment that is not a uuid is not a pet id, so the object is not a pet''s abandoned photo. The cast must be caught and answered false — "I could not parse it" is not "it is abandoned". Rerun this whole file.';
  end if;

  select id into live from public.pets limit 1;

  if live is not null
     and public.pet_photo_is_orphaned(live::text || '/avatar.jpg')
         is not false then
    raise exception
      'pet_photo_is_orphaned() calls a live pet''s photo abandoned'
      using hint = 'This is the branch that protects every dog in the database: while a pets row exists, the orphan branch of the delete policy must be false and 0009''s membership test must be the whole rule. Rerun this whole file.';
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
     or strpos(p.qual, 'pet_photo_is_orphaned') = 0;

  if blind is not null then
    raise exception
      'these pet-photos policies cannot reach an abandoned photo: %', blind
      using hint = 'Both are needed and the DELETE one alone is not enough: the Storage API has to find an object before it can delete it, so without the branch on the SELECT policy the removal comes back empty with no error. A policy named here is either missing — 0005 creates it and 0009 rewrites it, so apply those first — or not calling public.pet_photo_is_orphaned. Rerun this whole file.';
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
