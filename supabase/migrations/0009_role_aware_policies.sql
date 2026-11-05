-- AVISO: si vuelves a pegar este fichero, pega 0012 después.
--
-- The four Storage policies below are rewritten whole, membership-only, so
-- re-pasting this file silently reverts `0011_orphaned_photos.sql` and
-- `0012_private_orphan_check.sql` with it — and nothing says so: the `do $$`
-- block at the foot of this file passes, and `orphaned_photos_installed()`
-- still answers `true` because it probes the function, which is untouched,
-- rather than the policies, which are not. The only thing that notices is an
-- e2e test, which then fails rather than skips. After `0009`, re-apply `0012`.
--
-- Las políticas preguntan qué nivel, no si eres miembro.
--
-- `0007` gave `pet_owners` a level and an end and `pet_role()` to read both;
-- `0008` brought the only two functions that can write them and then granted
-- those functions to nobody. **This is the file that makes the level mean
-- something.** The **nineteen** policies that gate the dog's data stop asking
-- "is there a membership row" — `is_pet_owner()` on fifteen of them, the same
-- test written out by hand on the four of Storage — and start asking
-- `public.pet_role()`, which is the caller's effective level with the expiry
-- already discounted.
--
-- The matrix is §1 of `docs/specs/2026-10-26-compartir-la-ficha-design.md`,
-- and this is the whole of it in one place:
--
--   table            select                  insert            update                          delete
--   ---------------  ----------------------  ----------------  ------------------------------  --------------
--   pets             any role                —                 owner, tutor                    owner
--   pet_events       any role                owner, tutor,     owner, tutor; sitter only        same as update
--                                            sitter            the ones they wrote
--   pet_weights      any role                owner, tutor      owner, tutor                    owner, tutor
--   pet_treatments   owner, tutor, sitter    owner, tutor      owner, tutor                    owner, tutor
--   the photo        any role                owner, tutor      owner, tutor                    owner, tutor
--
-- **The photo is the row that was nearly missed, and the reason is worth
-- keeping.** §1 does not list it as a table because it is not one: it is an
-- object in a bucket, and `0005` wrote its four policies with the membership
-- test inlined rather than through `is_pet_owner`. So a file that rewrites
-- every caller of `is_pet_owner` rewrites fifteen of the nineteen and leaves
-- the photo open — a granted relative replacing or deleting the dog's
-- picture, which is the third item of the plan's Review Focus. The first
-- draft of this migration did exactly that and said "apply `0011` in the same
-- sitting"; a sentence is not a guarantee, and the four statements are the
-- same four lines as the other fifteen. They are here.
--
-- **`pet_treatments` is the only table a relative cannot see at all, and that
-- is what buys the rest of the table its shape.** §1 hid the vets from a
-- relative in its first draft and could not: `vet_primary` and
-- `vet_emergency` are two `jsonb` columns of the pet's own row — the row a
-- relative needs for the name, the photo and the birthday — and Postgres
-- protects rows, not columns. So the pet's row is read whole and equally by
-- everybody, the sharing governs writes, and exactly one entire table is
-- hidden. That symmetry is what makes the rest fit.
--
-- **A sitter edits and deletes only what they wrote**, via `created_by =
-- auth.uid()`, which is §10: every entry is a correction waiting to happen,
-- and a sitter's mis-tap that needed a WhatsApp to the tutor would rebuild
-- the problem this feature exists to remove.
--
-- ---------------------------------------------------------------------------
--
-- **`alter policy`, never `drop` + `create`**, for the reason `0002` already
-- wrote down: there is no instant at which the table stands unprotected. It
-- also makes this file idempotent for free — a rerun writes the same
-- expression over the same policy — which matters because that is how this
-- project delivers a correction: the tutor pastes the file into the Supabase
-- SQL editor again.
--
-- **The names are left alone, and they now understate themselves.** "pets
-- deletable by their owners" is the opener alone, and "events updatable by
-- the pet's owners" admits a sitter for their own rows. Renaming is the one
-- thing `alter policy` cannot do idempotently — a second run would look for a
-- name that no longer exists — and a rerun that fails is worse than a name
-- that is a little loose. The predicate is the definition; the name is a
-- label.
--
-- **Every predicate is written in the positive, and that is a correctness
-- rule rather than a style.** `pet_role` returns **null** for an account with
-- no access at all, and a policy whose expression evaluates to null denies —
-- so `in ('owner', 'tutor')` is safe on a null and `is distinct from
-- 'relative'` would be the opposite: true for a stranger. Not one predicate
-- below is phrased as "not this role". The same argument covers `created_by =
-- auth.uid()`: `created_by` is nullable (`on delete set null`), and a null
-- there makes the comparison null, which denies. An entry orphaned by a
-- deleted account is therefore nobody's to edit but a tutor's, which is the
-- safe direction and the right one.
--
-- **`pet_role` is called twice in the two policies with a sitter branch.**
-- It is `security definer` and `stable`, so both calls answer the same within
-- a statement and Postgres is free to fold them; the rule reads as the
-- sentence it is, which is worth more here than one saved call.
--
-- ---------------------------------------------------------------------------
--
-- **`is_pet_owner` is left standing and marked obsolete.** After this file
-- nothing in this repository calls it, **which is true by inspection and not
-- by anything below enforcing it**: the verification block hunts policies
-- that fail to consult `pet_role`, never mentions `is_pet_owner`, and would
-- not see it in a trigger, a column default, a view or another function in
-- any case. Dropping it is a one-line migration the day somebody confirms
-- nothing outside this repository calls it either. That day is not this one.
--
-- **The two `grant execute` lines `0008` withheld are at the foot of this
-- file, and their position is the whole of their safety.** Until the policies
-- above them are role-aware, making the granting functions callable is
-- exactly the loosening `0008` exists to avoid: a membership granted as
-- `relative` would confer select, update **and** delete on `pets` — which
-- cascades away every event, weight and treatment — plus all four operations
-- on the three log tables and on the photo. Within one file the order of the
-- statements is what guarantees that cannot happen, and the verification
-- block between them is what guarantees the order was enough.
--
-- **That guarantee now covers nineteen policies rather than fifteen, and
-- that is why the Storage four are in this file and not the next one.** The
-- grants are what make the phase testable — nothing can create a non-owner
-- membership without them — so they cannot be deferred, and every policy a
-- new membership can reach has to be role-aware before they run. Splitting
-- them across two migrations leaves either a hole between the two or three
-- tasks shipping with tests that never ran. Nineteen `alter policy` in one
-- file is the price, and they are all the same four lines.
--
-- ---------------------------------------------------------------------------
--
-- **A refused UPDATE or DELETE is silent, and somebody is going to debug
-- that.** RLS does not raise for either: the row is filtered out of the
-- statement, nothing matches, and PostgREST answers success. A sitter
-- editing the pet's profile therefore gets no error and no change, and a
-- relative removing the photo gets `{ data: [], error: null }` from Storage
-- with the object still in the bucket. **That is RLS behaving correctly and
-- the app not yet knowing**: §5 of the spec hides the action rather than the
-- screen, and that is phase 3. Until then the silence is the behaviour, and
-- it is not a bug in the call that produced it.
--
-- **`deletePet` is the one place where it was a bug, and v0.30.1 closed
-- it.** That call read only `error`, so the second tutor pressing «borrar la
-- ficha» was told the record was deleted — and the screen had already taken
-- the dog's photo out of the bucket first, exercising the permission a tutor
-- *keeps* before the one they lost. `lib/pets.ts` now asks for a
-- representation (`.delete().select("id")`) and reads an empty array as the
-- refusal it is; the screen removes the photo only after the row is
-- confirmed gone. Anything else that learns to delete under this file wants
-- the same two lines.
--
-- An INSERT is the loud one — a `with check` violation raises `42501`, which
-- PostgREST passes through as a 403 — which is why the e2e matrix asserts a
-- code on the inserts and asserts *the row that did not move* on everything
-- else.

-- ---------------------------------------------------------------------------
-- La ficha
-- ---------------------------------------------------------------------------
--
-- Read by anyone with any level, which is the decision the header is about:
-- name, photo, birthday, and the two vet columns, all in one row that is read
-- whole or not at all.
alter policy "pets readable by their owners"
  on public.pets
  using (public.pet_role(id) is not null);

-- Edited by the two tutors. A sitter reads the ficha and does not rewrite it;
-- §4's line is that a sitter records facts and consults plans, and the pet's
-- own row — the goal, the vets, the breed — is all plan.
alter policy "pets writable by their owners"
  on public.pets
  using (public.pet_role(id) in ('owner', 'tutor'))
  with check (public.pet_role(id) in ('owner', 'tutor'));

-- Deleted by the account that opened it, alone. It cascades to every event,
-- weight, treatment and membership the animal has, and §1 gives that to the
-- opener for the same reason it gives them the handing out of access: it is
-- the one action with no way back.
alter policy "pets deletable by their owners"
  on public.pets
  using (public.pet_role(id) = 'owner');

-- ---------------------------------------------------------------------------
-- El diario
-- ---------------------------------------------------------------------------
--
-- Read by anyone with any level. A relative sees how he is doing — the walks
-- with their notes — which is §1's description of what that level is for.
alter policy "events readable by the pet's owners"
  on public.pet_events
  using (public.pet_role(pet_id) is not null);

-- Written by the three levels that write. **This is the feature in one
-- line:** the weekend the dog stays with the tutor's brother, the person
-- holding the lead is the person who presses, and what lands in the diary is
-- "54 min a las 17:12" rather than a long walk in the afternoon, recounted
-- later over WhatsApp.
--
-- **Nothing here checks `created_by`, on purpose.** An insert may still
-- declare any author it likes, which §8 calls out as a security column the
-- moment sharing is on — and the plan puts the fix in a trigger rather than a
-- policy, because a `with check` cannot see the previous row and so cannot
-- say "unchanged". `0010_authorship.sql` is that trigger. Until it lands the
-- hole is self-harm rather than escalation: an entry a sitter attributes to
-- somebody else is an entry the sitter can no longer edit.
alter policy "events insertable by the pet's owners"
  on public.pet_events
  with check (public.pet_role(pet_id) in ('owner', 'tutor', 'sitter'));

-- §10, both halves. A tutor corrects anything; a sitter corrects what they
-- wrote and nothing else. The `using` clause reads the row as it stands and
-- the `with check` the row as it would be, which is `0002`'s lesson: without
-- the second a sitter could move their own entry onto another pet.
alter policy "events updatable by the pet's owners"
  on public.pet_events
  using (
    public.pet_role(pet_id) in ('owner', 'tutor')
    or (public.pet_role(pet_id) = 'sitter' and created_by = auth.uid())
  )
  with check (
    public.pet_role(pet_id) in ('owner', 'tutor')
    or (public.pet_role(pet_id) = 'sitter' and created_by = auth.uid())
  );

alter policy "events deletable by the pet's owners"
  on public.pet_events
  using (
    public.pet_role(pet_id) in ('owner', 'tutor')
    or (public.pet_role(pet_id) = 'sitter' and created_by = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- El peso
-- ---------------------------------------------------------------------------
--
-- Read by everybody — §1 lists the weight curve among the things a relative
-- watches — and written by the two tutors. The scale is not something that
-- happens while somebody is minding the dog for a weekend; it is a measure
-- the health half is built on.
alter policy "weights readable by the pet's owners"
  on public.pet_weights
  using (public.pet_role(pet_id) is not null);

alter policy "weights insertable by the pet's owners"
  on public.pet_weights
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));

alter policy "weights updatable by the pet's owners"
  on public.pet_weights
  using (public.pet_role(pet_id) in ('owner', 'tutor'))
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));

alter policy "weights deletable by the pet's owners"
  on public.pet_weights
  using (public.pet_role(pet_id) in ('owner', 'tutor'));

-- ---------------------------------------------------------------------------
-- Vacunas y tratamientos
-- ---------------------------------------------------------------------------
--
-- **The one table a relative cannot see.** Three levels read it and two write
-- it: a sitter reads the medication schedule so they can follow it, which is
-- §1's "además lee la pauta de medicación para poder seguirla", and never
-- writes it, which is §4's plan-against-fact line. A relative is not minding
-- the dog and has nothing to follow.
--
-- This is also the cell the brief calls easiest to write backwards, because
-- `in ('owner', 'tutor', 'sitter')` and "everyone but the relative" are the
-- same set today and not the same sentence: the second is a negation, and a
-- negation over a null lets a stranger through.
alter policy "treatments readable by the pet's owners"
  on public.pet_treatments
  using (public.pet_role(pet_id) in ('owner', 'tutor', 'sitter'));

alter policy "treatments insertable by the pet's owners"
  on public.pet_treatments
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));

alter policy "treatments updatable by the pet's owners"
  on public.pet_treatments
  using (public.pet_role(pet_id) in ('owner', 'tutor'))
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));

alter policy "treatments deletable by the pet's owners"
  on public.pet_treatments
  using (public.pet_role(pet_id) in ('owner', 'tutor'));

-- ---------------------------------------------------------------------------
-- La foto
-- ---------------------------------------------------------------------------
--
-- **Reading is inherited by everyone with access; putting, replacing and
-- removing are the two tutors'.** `0005` gave the photo to every member
-- because at the time every member was a tutor, and its header used to say
-- sharing "gives them the photo too without touching storage" — half true,
-- and the half that is not is why these four are here. (That comment was
-- `0005`'s to correct, and this branch corrected it; `0005` itself is
-- applied and unchanged below the header.)
--
-- **These are `alter policy` on `storage.objects`, which is a table this
-- project does not own**, and the one reason to believe that works is that
-- `0005` ran `create policy` on the same table through the same SQL editor
-- and committed. Both statements need the same privilege, so that is real
-- evidence rather than an analogy.
--
-- **The residual risk is the names, not the privilege.** These four are
-- altered by the names `0005` gave them. If they were ever recreated through
-- the dashboard's storage-policy UI they carry generated suffixes instead,
-- and all four alters raise "policy does not exist".
--
-- **What that costs is a rollback of everything above it.** The Supabase
-- SQL Editor submits a paste as one implicit transaction — it rejects
-- `CREATE INDEX CONCURRENTLY`, which is the evidence — so a raise here takes
-- the fifteen above back with it. That is the project's settled position,
-- written out in `docs/supabase-setup.md` and no longer hedged in `0007`
-- either. **And the half that matters does not depend on it: the two grants
-- at the foot of the file never run, so nothing can create a membership and
-- the household stays exactly where `0008` left it** — true whether the
-- fifteen rolled back or stood.
--
-- **Not one of these casts the folder name to `uuid`, and that is the whole
-- of their shape.** The obvious rewrite is
-- `pet_role(((storage.foldername(name))[1])::uuid)`, and it is a trap:
-- `storage.objects` holds **every bucket's** rows, a cast of a path segment
-- that is not a uuid **raises** rather than denying, and `and` does not
-- promise to evaluate `bucket_id = 'pet-photos'` first — the planner orders
-- by cost. One object anywhere in the project whose first path segment is a
-- word would turn every photo read in the app into an error. So the `exists`
-- of `0005` is kept exactly as it was, comparing `pet_id::text` — a cast that
-- cannot fail, in the direction that cannot fail — and the only thing added
-- to it is the question of level, asked of a real `uuid` column.
--
-- **The two layers agree, which is the thing to check before believing
-- this.** The subquery reads `public.pet_owners`, which carries RLS of its
-- own — `0008` made it `pet_role(pet_id) is not null` — so the membership row
-- has to be visible *and* carry the level. No recursion: that policy's test
-- is `security definer` and does not re-enter the table. And the two answers
-- never disagree. A live member sees their own row and `pet_role` decides. A
-- lapsed sitter is `relative`, which is not null, so the row is visible and
-- the level refuses the write. A lapsed relative is null, the row is
-- invisible, and `exists` is false — the same denial, reached twice.
--
-- `(storage.foldername(name))[1]` is the pet's id: `storage.foldername`
-- splits the object name on "/" and drops the file, so an object with no
-- folder gives an empty array and `[1]` is null, which matches no pet.
--
-- ---------------------------------------------------------------------------
--
-- **Withdrawing an access does not retract bytes already delivered, and that
-- is a fact about the product rather than about these four policies.** A
-- policy decides a *request*. A phone that fetched the photo while the access
-- lasted holds it, and Supabase Storage sets `cache-control: max-age=3600` on
-- an upload by default — so for up to an hour after a revoke, or after an
-- expiry, that device can show the picture again out of its own cache with
-- nothing asked of anybody. Measured against the live project on 03-11-2026:
-- with a relative's access granted to lapse in eight seconds, the same client
-- that had downloaded the photo downloaded it again after the lapse, while a
-- client that had never asked was refused. The `list` endpoint refused both,
-- which is why only the download looked wrong.
--
-- **Nothing here is broken and nothing here can fix it.** §9 of the spec
-- settles what happens to the entries somebody wrote — they stay, because
-- they are what happened to the dog — and says nothing about what their phone
-- already holds. Revocation looks immediate from the server's side and is not
-- quite immediate from the other one.
--
-- **And the cache is the smaller half. The signed URL is the larger one.**
-- The bucket is private, so `lib/photos.ts` signs a read URL at render time
-- — for 3600 seconds, `SIGNED_URL_TTL_SECONDS`. That URL is a bearer token:
-- it carries its own authorisation in the query string, so it works from any
-- client, with no session at all, until it expires. A revoked relative who
-- had the profile screen open therefore holds a link anybody can open for up
-- to an hour, and it can be forwarded. **Nothing in the database closes it**
-- — these four policies decide who may ask for a *new* signature, which is
-- the only thing a revoke takes away. Whoever builds the «retirar acceso»
-- screen should say so there rather than promise an immediacy the storage
-- layer does not have.
--
-- **Do not shorten the TTL on the strength of this paragraph.** It is a
-- product decision about how many re-signs every avatar render costs, and it
-- belongs to whoever owns that screen.
--
-- Both halves are written here because this is the paragraph somebody will
-- be reading when a withdrawal does not look immediate, and because the
-- places they could be answered are all elsewhere: a shorter `cacheControl`
-- on upload or a shorter signature in `lib/photos.ts`, or a screen in phase
-- 3 that stops showing a pet the moment the access ends. Neither is this
-- file's, and neither is this phase's.

alter policy "pet photos readable by their owners"
  on storage.objects
  using (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
        and public.pet_role(po.pet_id) is not null
    )
  );

-- The first write of a photo onto a pet that has none.
alter policy "pet photos writable by their owners"
  on storage.objects
  with check (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
        and public.pet_role(po.pet_id) in ('owner', 'tutor')
    )
  );

-- And every later one: the path is `<pet_id>/avatar.<ext>` and the client
-- upserts, so a replacement is an UPDATE of the same object rather than a
-- second row. Both clauses, for `0002`'s reason — without the `with check` a
-- tutor could move the object into another pet's folder.
alter policy "pet photos replaceable by their owners"
  on storage.objects
  using (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
        and public.pet_role(po.pet_id) in ('owner', 'tutor')
    )
  )
  with check (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
        and public.pet_role(po.pet_id) in ('owner', 'tutor')
    )
  );

-- Ending up with no image is part of editing it, and it is a tutor's to do.
alter policy "pet photos deletable by their owners"
  on storage.objects
  using (
    bucket_id = 'pet-photos'
    and exists (
      select 1
      from public.pet_owners po
      where po.user_id = auth.uid()
        and po.pet_id::text = (storage.foldername(name))[1]
        and public.pet_role(po.pet_id) in ('owner', 'tutor')
    )
  );

-- ---------------------------------------------------------------------------
-- La función que se queda sin llamantes
-- ---------------------------------------------------------------------------
--
-- Written into the database and not only into this file, so the next person
-- reading `is_pet_owner` in the dashboard — where nobody is reading a
-- migration — finds out there before calling it. `comment on` is idempotent.
--
-- Not dropped: `pet_role` is a replacement for what it is used for inside
-- this schema and not proof that nothing outside the schema calls it, and the
-- execute grants of `0001` are still in place. Dropping it is one line on the
-- day somebody has checked.
comment on function public.is_pet_owner(uuid) is
  'Obsolete since 0009_role_aware_policies.sql. It answers "does a membership row exist", which stopped being the question when pet_owners grew a level and an expiry: it reads a lapsed sitter and a relative as full tutors. Use public.pet_role(uuid), which returns the caller''s effective level with the expiry already discounted, or null. No policy in public calls this any more.';

-- ---------------------------------------------------------------------------
-- La comprobación que está entre las políticas y los permisos
-- ---------------------------------------------------------------------------
--
-- **It sits here rather than at the end for a reason that is the opposite of
-- tidiness.** The two grants below are what make `grant_pet_access` callable,
-- and the only thing that makes them safe is that every policy above has
-- already stopped reading membership as permission. If one of them has not —
-- a sixteenth policy somebody added on one of these four tables, a rerun of
-- an older file putting a predicate back — then the grants must not run, and
-- a raise here is what stops them. The database is left in `0008`'s inert
-- state, which is the state this phase is designed to be interruptible in.
--
-- The question asked is "which policy that a membership can reach decides
-- without consulting `pet_role`", not "which one still mentions
-- `is_pet_owner`". The second is the case that exists today; the first is the
-- invariant, and it catches a policy that consults neither — which is
-- precisely how the photo was nearly missed, since `0005`'s four never
-- mentioned `is_pet_owner` at all.
--
-- **It walks two populations, because they cannot be asked the same
-- question.** On the five tables in `public` the rule is absolute: every row
-- hangs off a pet, so there is no policy on them that can honestly decide any
-- other way, and any policy there that does not name `pet_role` is a
-- straggler. `storage.objects` is **one table for every bucket in the
-- project**, so a policy on it about somebody else's bucket is none of this
-- file's business and the storage half has to be scoped by what the policy
-- says rather than by the table it is on.
--
-- **`public.pet_owners` is in the first list although its own policy is
-- already role-aware**, and it is the most important name on it: a
-- hypothetical `UPDATE` policy on that table is the entire escalation `0008`
-- is built to prevent — a sitter raising their own level — and a net with a
-- hole in it where the worst case would land is not a net. It passes today;
-- the point is that it is asked.
--
-- **The storage scope asks three names and not one, because the first
-- version asked only `pet_owners` and that was the same mistake it exists to
-- catch.** A policy gating this bucket through `public.is_pet_owner(…)`
-- renders as `is_pet_owner(...)`, which contains neither `pet_owners` — no
-- trailing `s` — nor `pet_role`: invisible to the scope, and the grants would
-- have run straight over it. So the scope is the bucket's own name, or the
-- membership table, or the obsolete helper; any one of the three puts the
-- policy in front of the question.
--
-- **`strpos` rather than `like`, deliberately.** `_` is a single-character
-- wildcard in `LIKE`, so `'%pet_role%'` also matches `petXrole`. It is a
-- difference nothing real would ever hit, and over-matching in the scope
-- direction is harmless anyway — but the one place it would matter is the
-- straggler test itself, where a false match is a policy waved through. A
-- substring search has no wildcards to reason about.
--
-- `qual` is null on an INSERT policy and `with_check` is null on SELECT and
-- DELETE, hence the two `coalesce`s and the space between them: concatenating
-- them without would make every one of the nineteen look empty, and joining
-- them without a separator could invent a token across the seam.
--
-- **And the second query, which is the one the first cannot replace.**
-- `alter table … disable row level security` leaves every policy standing in
-- `pg_policies`, so the straggler check passes with the text of nineteen
-- perfect policies and none of them in force. The block above guarantees what
-- the policies *say*; `pg_class.relrowsecurity` is the only thing that
-- guarantees anybody is listening. The grants must not run over an open
-- table, and that is a different sentence from "over a wrong policy".
do $$
declare
  undecided text;
  unprotected text;
begin
  select
    string_agg(
      format('%s.%s "%s" (%s)', t.schemaname, t.tablename, t.policyname, t.cmd),
      ', ' order by t.schemaname, t.tablename, t.policyname
    )
    into undecided
  from (
    select
      p.schemaname,
      p.tablename,
      p.policyname,
      p.cmd,
      coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') as expr
    from pg_policies p
  ) t
  where strpos(t.expr, 'pet_role') = 0
    and (
      (
        t.schemaname = 'public'
        and t.tablename in (
          'pets', 'pet_owners', 'pet_events', 'pet_weights', 'pet_treatments'
        )
      )
      or (
        t.schemaname = 'storage'
        and t.tablename = 'objects'
        and (
          strpos(t.expr, 'pet-photos') > 0
          or strpos(t.expr, 'pet_owners') > 0
          or strpos(t.expr, 'is_pet_owner') > 0
        )
      )
    );

  if undecided is not null then
    raise exception
      'policies a membership can reach still decide without public.pet_role: %',
      undecided
      using hint = 'Every policy on pets, pet_owners, pet_events, pet_weights and pet_treatments, and every policy on storage.objects that names the pet-photos bucket, pet_owners or is_pet_owner, must consult public.pet_role — membership alone reads a lapsed sitter and a relative as full tutors. Fix or remove the policies named above and rerun this migration. The two grant execute lines at the foot of this file have NOT run, so grant_pet_access and revoke_pet_access remain callable by nobody and no new membership can be created.';
  end if;

  select
    string_agg(format('%s.%s', n.nspname, c.relname), ', '
               order by n.nspname, c.relname)
    into unprotected
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where (n.nspname, c.relname) in (
          ('public', 'pets'),
          ('public', 'pet_owners'),
          ('public', 'pet_events'),
          ('public', 'pet_weights'),
          ('public', 'pet_treatments'),
          ('storage', 'objects')
        )
    and not c.relrowsecurity;

  if unprotected is not null then
    raise exception
      'row level security is switched off on: %', unprotected
      using hint = 'A table with RLS disabled keeps every one of its policies listed in pg_policies and obeys none of them, so the check above passed on the text of policies nobody is applying. Run alter table <name> enable row level security on each table listed, then rerun this migration. The two grant execute lines at the foot of this file have NOT run.';
  end if;
end;
$$;

-- **Two halves of the check need no code**, which is worth saying so nobody
-- adds them. A policy that was *dropped* rather than left behind is caught by
-- the nineteen `alter policy` statements themselves: each one names its
-- policy, and `alter policy` on a name that is not there raises. And a count
-- of nineteen would say the same thing a second time while refusing a
-- legitimate twentieth later.

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
--
-- **The two lines `0008` wrote out in a comment and deliberately did not
-- run.** Copied from the foot of that file verbatim, signatures included.
--
-- **Last in the file, and that is the guarantee rather than the layout.**
-- Everything a membership can reach is above them — the fifteen policies on
-- the four tables and the four over the photo — and the block above refuses
-- to finish if one of the nineteen is not asking the level. Only then does
-- anything become able to create a membership at all.
--
-- **`authenticated` and nothing else.** This undoes half of `0008`'s `revoke
-- execute … from public, anon, authenticated`, and the half that must survive
-- is `anon`. That file measured why naming the roles is the part that works:
-- revoking from PUBLIC never touches the named grants Supabase issues to
-- `anon`, `authenticated` and the service role, so a `grant … to public` or a
-- habitual `grant … to anon, authenticated` here would quietly hand both
-- functions back to every unauthenticated caller. Both refuse `auth.uid() is
-- null` in their first three lines — and a function that is safe only because
-- of a check in its first three lines is one edit from not being safe at all,
-- which is why the privilege is the boundary and the check is the courtesy.
--
-- **Do not extend this to `pet_role` or `is_pet_owner`, and the reason is a
-- latent hazard rather than something that happens today.** Those two are
-- called from inside RLS policies, which evaluate as the querying role, so a
-- role without execute on them meets an error where the app expects an empty
-- result. **There is no live example of it in this schema** — `0001` revokes
-- all on `pets`, `pet_events`, `pet_weights` and `pet_treatments` from
-- `anon`, so an unauthenticated read is refused at the table grant and never
-- reaches a policy at all. (An earlier draft of this comment, and of the one
-- in `0008`, claimed that read "raises" because `pet_role` was unreachable.
-- It does not; it never gets that far. Both are corrected.) The hazard
-- becomes real the moment any role is given select on a pet table, which is
-- exactly when nobody will be reading this file.
--
-- After these two lines `e2e/sharing-policies.spec.ts` stops skipping:
-- `sharingReady()` in `e2e/sharing.ts` probes both functions with every
-- argument null and reads the `22023` from their own first guard as
-- "applied, granted, running their own body".

grant execute on function
  public.grant_pet_access(uuid, uuid, text, timestamptz) to authenticated;
grant execute on function
  public.revoke_pet_access(uuid, uuid) to authenticated;
