-- Repartir el acceso es una función, no una política.
--
-- `0007` gave `pet_owners` a level and an end, and nothing that could hand
-- either to somebody else — `create_pet_with_owner` writes a level, but only
-- `owner`, only for the caller, and only alongside the pet it is creating.
-- This file brings the only two things that can, and the reason they
-- are functions rather than policies is the whole security argument of the
-- feature: **an `UPDATE` policy on `pet_owners` would let a sitter raise their
-- own role, which is the entire hole in one line.** There is no such policy,
-- `anon` and `authenticated` have no `insert`/`update`/`delete` grant on that
-- table, and they never will — the same discipline `0001` applies to `pets`,
-- where `create_pet_with_owner` is the only way in. **Those two roles and not
-- "anybody":** `service_role` and `postgres` keep Supabase's own DML, which is
-- what the SQL editor and the dashboard are, and is how the row this project
-- had to migrate got inserted by hand in the first place. The boundary is
-- around the app's two roles, which is where the app's callers are.
--
-- Four things arrive:
--
--   * A unique index making "one `owner` per pet" a fact rather than
--     something `0007` checked once. Both functions below assume it.
--   * `grant_pet_access(pet, user, role, expires_at)` — hand out an access,
--     change one, or extend one. §7 of the sharing spec makes those the same
--     operation ("subir a un familiar a cuidador el viernes es la misma
--     operación que prorrogarlo"), so it is one upsert and there is no second
--     function for editing.
--   * `revoke_pet_access(pet, user)` — take it away. What that account wrote
--     stays, because §9 says the entries are what happened to the dog and not
--     property of whoever typed them. Nothing here has to arrange that: it is
--     what `created_by uuid references auth.users` already does.
--   * The `pet_owners` read policy widens from "your own row" to "every row
--     of a pet you can reach".
--
-- **Nobody can call either function after this migration, on purpose, and
-- that is the most important line in this header.**
--
-- Both are created and then granted to nobody — `revoke execute … from
-- public, anon, authenticated` is here, and the matching `grant execute … to
-- authenticated` is **in `0009_role_aware_policies.sql`**, not here. **Naming
-- the two roles is what makes that true**, and the first version of this file
-- named only `public`, which left both functions callable by everybody —
-- because Supabase grants those roles their own named execute and revoking
-- from PUBLIC does not reach a named grant. The measurement and the ACLs are
-- beside the revoke at the foot of this file, and they are what to read
-- before writing another `revoke … from public` and taking it for enough. It
-- is not tidiness. Every policy
-- that gates the dog's data still asks `is_pet_owner()`, which tests whether a
-- `pet_owners` row exists and nothing else — so until `0009` rewrites those
-- fifteen, a row granted as `relative` would confer select, update **and
-- delete** on `pets`, which cascades away every event, weight and treatment,
-- plus all four operations on the three log tables and on the photo. A lapsed
-- `expires_at` would change none of it, because only `pet_role` honours expiry
-- and almost nothing calls it yet. Every grantable role would be a full tutor
-- in that window.
--
-- The dependency is circular — role-aware policies cannot be tested without a
-- way to create a non-owner membership, and that way is this file — and the
-- way out is to make this file **inert on its own**. The plan's rule that no
-- intermediate point may let anyone do more than before then holds literally
-- rather than by anybody remembering. Whoever applies `0009` issues the two
-- grants with it; they are written out at the foot of this file, commented,
-- so there is one place to copy them from.
--
-- **Which leaves the read policy as the only thing this migration changes for
-- anybody**, and it is a loosening, which every other file in this phase is
-- forbidden. It hands every member a list of who else has access — `0001`'s
-- `user_id = auth.uid()` is why §3's «Amigos de Loki» cannot be drawn today.
-- **Knowing is not a privilege; handing out is**, and handing out is what the
-- two ungrantable functions above gate. What widens is a list of user ids,
-- levels and expiries among people who already share an animal — and no more
-- than that: **it is necessary and not sufficient for that screen.** `profiles`
-- is still self-readable only, so the list has levels and no names; the alias
-- that gives it names arrives with the invitations in phase 2. On the live
-- project today the whole effect is that the household's second tutor can see
-- the opener's row, which they share a dog with.
--
-- **Nobody may change or revoke themselves**, which is one rule covering two
-- failures that look unrelated: a sitter raising their own level, and the
-- pet's opener withdrawing their own access and leaving the household with
-- nobody who can hand anything out. The second has no recovery path — there is
-- no screen, no second owner and no `UPDATE` grant — so it is refused rather
-- than warned about.
--
-- **`owner` is not grantable.** Three values are: `tutor`, `sitter`,
-- `relative`. Giving somebody `owner` is transferring the dog, which is a
-- non-objective of the spec, and the marker §3 describes is a property of who
-- opened the ficha rather than a rank to be handed around.
--
-- **Both functions refuse with Postgres's own SQLSTATEs rather than with
-- P0001**, because the e2e suite asserts on them and a message is not an
-- interface. Three codes, and every raise below uses one of them:
--
--   * `42501` insufficient_privilege — *you* may not. PostgREST: 403.
--   * `22023` invalid_parameter_value — the call is yours to make and an
--     argument is not one these functions accept. PostgREST: 400. **This
--     includes a `p_user_id` naming no account**, which is checked rather
--     than left to the foreign key: `23503` with raw constraint text is not
--     an answer, and it would also let the caller tell a registered account
--     from an arbitrary uuid by error code alone.
--   * `P0002` no_data_found — raised by `revoke_pet_access` alone, when that
--     account has no access to withdraw. **PostgREST turns it into a 404, and
--     so it does `PGRST202`**, which is what a function missing from the
--     schema cache answers. A caller reading the status alone cannot tell
--     "that account never had access" from "this migration was never
--     applied", so read the code and not the status.
--
-- **Safe to rerun**, like `0007` and for the same delivery reason: this file
-- is applied by pasting it into the Supabase SQL editor, and a correction
-- afterwards reaches the project only by running it again. Everything below is
-- `create or replace` or a `drop … if exists` before its `create`.
--
-- **After applying it, PostgREST has to notice.** A function that is in the
-- database and not in the schema cache answers `PGRST202`, which reads exactly
-- like a migration that was never applied.

-- ---------------------------------------------------------------------------
-- One opener per pet, and now the database says so
-- ---------------------------------------------------------------------------
--
-- `0007` *verifies* this and refuses to finish without it; nothing *enforces*
-- it, so the day after it ran the table was free to grow a second `owner`
-- again. **That is not a hypothetical on this project**: the household's
-- second membership was inserted by hand in the Supabase dashboard and took
-- the column's `'owner'` default, which is the whole reason `0007` had to find
-- the opener by `joined_at` rather than by `role`.
--
-- It belongs in this file rather than in `0007` because this is where the
-- table starts being written: both functions below lean on "the caller is the
-- owner, and the row they are editing is not an owner's", and a second owner
-- row is what would make those two sentences describe different people.
-- Without it the guards in them are insurance; with it they are unreachable,
-- and `0007`'s one admitted rerun hazard — a hand-added second owner silently
-- demoted — cannot arise either.
--
-- A partial unique index, because the constraint is about one value of one
-- column and `tutor`, `sitter` and `relative` may repeat freely.
-- `if not exists` so the file can be rerun. **That clause matches on the
-- name and not on the definition**, so a rerun after this index is edited
-- here leaves the old one standing and says nothing — the same trap `0007`
-- avoids by dropping its constraint before adding it. Editing the predicate
-- below therefore means dropping `pet_owners_one_owner_per_pet` by hand
-- first, or giving the new one a new name.
--
-- It is a pure tightening and it cannot fail on data that `0007` has already
-- accepted: that migration committed against the live project only after
-- counting exactly one owner for every pet. If it fails here, something has
-- added one since, and the right answer is to look rather than to drop the
-- index.
create unique index if not exists pet_owners_one_owner_per_pet
  on public.pet_owners (pet_id)
  where role = 'owner';

-- ---------------------------------------------------------------------------
-- Handing out an access, changing it, extending it
-- ---------------------------------------------------------------------------
--
-- `security definer` for the reason `0001` gives for `create_pet_with_owner`:
-- it writes a table that no role has a privilege on, and the check that
-- decides whether it may is inside the function rather than in a policy.
--
-- The order of the refusals is not arbitrary. Who you are comes first, so a
-- caller with no business here learns nothing about the pet, the target
-- account or the arguments — including whether that pet exists at all, since
-- `pet_role` of a stranger's pet and of a pet that was never created both come
-- back null.
create or replace function public.grant_pet_access(
  p_pet_id uuid,
  p_user_id uuid,
  p_role text,
  p_expires_at timestamptz
)
returns public.pet_owners
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_role text;
  granted public.pet_owners;
begin
  if auth.uid() is null then
    raise exception 'not authenticated'
      using errcode = '42501';
  end if;

  -- Before the owner check, so a missing argument is answered as a missing
  -- argument. Without it `pet_role(null)` returns null and the next guard
  -- refuses with `42501` — "you may not" for a call that named no pet, which
  -- is the one place the taxonomy above would have lied.
  --
  -- **And `e2e/sharing.ts`'s readiness probe calls both functions with every
  -- argument null and reads `22023` as "applied, granted and running its own
  -- body".** It is a call that must be refused, which is what makes it
  -- side-effect-free. So nothing that raises `42501` may be inserted above
  -- this guard: the probe would read a working function as an ungranted one
  -- and skip five specs in silence, which is the one failure mode that
  -- costs nothing today and everything later.
  if p_pet_id is null then
    raise exception 'grant_pet_access needs the pet the access is to'
      using errcode = '22023';
  end if;

  -- §3: the account that opened the ficha is the only one that hands access
  -- out. `is distinct from` rather than `<>` because `pet_role` returns null
  -- for someone with no access at all, and `null <> 'owner'` is null, which
  -- `if` reads as false — the one typo that would turn this line into no line.
  if public.pet_role(p_pet_id) is distinct from 'owner' then
    raise exception 'only the account that opened this pet hands out access to it'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'grant_pet_access needs the account the access is for'
      using errcode = '22023';
  end if;

  -- Nobody changes themselves. Here it closes the smaller half — the opener
  -- cannot demote themselves to `tutor` and lose the key — and in
  -- `revoke_pet_access` it closes the half with no way back.
  if p_user_id = auth.uid() then
    raise exception 'nobody changes their own access'
      using errcode = '42501';
  end if;

  -- **`p_role is null` is spelled out and is not belt and braces.** `null not
  -- in ('tutor', …)` evaluates to null, `if null` is false, and the guard
  -- would wave a null straight through to an insert that fails on the
  -- not-null column with a message about nothing in particular.
  if p_role is null or p_role not in ('tutor', 'sitter', 'relative') then
    raise exception 'role % cannot be granted; the three that can are tutor, sitter and relative',
      coalesce(p_role, 'null')
      using errcode = '22023';
  end if;

  -- **The foreign key is not an error message.** Without this the insert
  -- below answers a uuid that names no account with `23503` and the raw text
  -- of `pet_owners_user_id_fkey`, which escapes the three codes this file
  -- promises and tells the caller, by code alone, which uuids are registered
  -- accounts and which are not. Read from `auth.users` because that is where
  -- the key points; `security definer` is what makes it readable, and the
  -- function is schema-qualified against `search_path = public`.
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'no account with that id'
      using errcode = '22023';
  end if;

  -- An end that has already been reached is not an end, it is a row `pet_role`
  -- reads as `relative` the instant it is written: an access dead on arrival,
  -- granted without a word and looking in the list exactly like a live one.
  -- Demoting somebody on purpose is `p_role => 'relative'`, which says so.
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'an access that has already ended is not an access'
      using errcode = '22023';
  end if;

  -- **An owner's row is not a target, not even for an owner.** Two checks
  -- above have already established that the caller is this pet's owner and
  -- that the target is somebody else, so reaching this raise needs two
  -- `owner` rows on one pet — which the index at the top of this file now
  -- forbids. It stays because it is the thing that index protects: without
  -- one of the two, the upsert below silently demotes the other owner, and if
  -- that were the row with the earliest `joined_at`, a later rerun of `0007`
  -- would find a pet with no owner and refuse. Two guards on a failure with
  -- no recovery path is the right number.
  select po.role into existing_role
    from public.pet_owners po
   where po.pet_id = p_pet_id
     and po.user_id = p_user_id;

  if existing_role = 'owner' then
    raise exception 'the access of the account that opened this pet is not editable'
      using errcode = '42501';
  end if;

  -- One statement for three operations, per §7. **`joined_at` is deliberately
  -- not in the SET list**: it is when this person's access began, which a
  -- change of role does not restart — and `0007` reads it to decide who opened
  -- the ficha, so rewriting it here would be rewriting that answer.
  insert into public.pet_owners (pet_id, user_id, role, expires_at)
  values (p_pet_id, p_user_id, p_role, p_expires_at)
  on conflict (pet_id, user_id) do update
     set role = excluded.role,
         expires_at = excluded.expires_at
  returning * into granted;

  return granted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Taking it away
-- ---------------------------------------------------------------------------
--
-- **It raises when there was nothing to withdraw**, rather than succeeding
-- quietly. An idempotent revoke reads better and says less: "that person no
-- longer has access" and "that person never did, you are looking at the wrong
-- row" are different answers, and the second is the one worth hearing. The
-- plan's rule applies — a permission that is calculated wrong does not throw,
-- it shows somebody something — so this side of the boundary is loud.
create or replace function public.revoke_pet_access(
  p_pet_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_role text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated'
      using errcode = '42501';
  end if;

  -- Above the owner check, and the readiness probe in `e2e/sharing.ts` reads
  -- the `22023` from here the same way it reads the grant's. See the longer
  -- note beside that one.
  if p_pet_id is null then
    raise exception 'revoke_pet_access needs the pet the access is to'
      using errcode = '22023';
  end if;

  if public.pet_role(p_pet_id) is distinct from 'owner' then
    raise exception 'only the account that opened this pet withdraws access to it'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'revoke_pet_access needs the account to withdraw from'
      using errcode = '22023';
  end if;

  -- The half of "nobody changes themselves" that has no way back: the opener
  -- withdrawing themselves leaves a pet whose every remaining member can read
  -- and write it and none of whom can hand access out or take it away.
  if p_user_id = auth.uid() then
    raise exception 'nobody withdraws their own access'
      using errcode = '42501';
  end if;

  select po.role into existing_role
    from public.pet_owners po
   where po.pet_id = p_pet_id
     and po.user_id = p_user_id;

  if existing_role is null then
    raise exception 'that account has no access to this pet'
      using errcode = 'P0002';
  end if;

  -- Same guard as the grant, and unreachable for the same reason: the only
  -- `owner` row this could reach is a second one, which the index at the top
  -- of this file forbids. Deleting it would be worse than editing it.
  if existing_role = 'owner' then
    raise exception 'the access of the account that opened this pet is not withdrawable'
      using errcode = '42501';
  end if;

  delete from public.pet_owners
   where pet_id = p_pet_id
     and user_id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who else has access
-- ---------------------------------------------------------------------------
--
-- `0001`'s policy showed you your own membership and nothing else, which is
-- the twentieth policy `0007`'s header counts and the one it says is widened
-- here rather than by `0009`: what it needs is not role-awareness but reach.
--
-- **No recursion**, which is the thing to check before believing this line:
-- `pet_role` is `security definer`, so it runs as the function's owner and
-- does not re-enter `pet_owners`' own RLS. It is the same trick `is_pet_owner`
-- has used from `0001` and `0006`'s twelve policies rely on.
--
-- `pet_role(pet_id) is not null` and not a list of roles: a familiar sees the
-- household too. Expiry is already discounted inside `pet_role`, so an access
-- that has lapsed to nothing stops seeing the list at the same moment it stops
-- seeing the dog, with no second place for that rule to be written wrong.
--
-- Dropped by `0001`'s name and recreated under a name that says what it now
-- means. Both drops are `if exists` so the file can be rerun.
drop policy if exists "memberships readable by the member" on public.pet_owners;
drop policy if exists "memberships readable by everyone with access" on public.pet_owners;

create policy "memberships readable by everyone with access"
  on public.pet_owners for select
  using (public.pet_role(pet_id) is not null);

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
--
-- **`revoke execute … from public` works, and it is not enough.** Those are
-- two different sentences and the difference is the whole of this comment:
-- every migration since `0001` has written that one line and taken it for the
-- door being shut, and what it actually shuts is one door of two.
--
-- Measured, in that order. `0008` was applied once with both `grant execute …
-- to authenticated` lines withheld exactly as this file withholds them, and
-- then called: signed in, both functions answered `22023` from their own
-- first guard; not signed in, both answered `42501 'not authenticated'`,
-- which is their own guard 1 and not a privilege failure. `anon` was reaching
-- the body with nothing granted to it by name.
--
-- Then `pg_proc.proacl` said why. A grant to PUBLIC appears in an ACL as an
-- entry with **no grantee before the `=`**, and there is no such entry on any
-- function in this schema: `0001`'s revoke did exactly what it says.
-- `is_pet_owner`, `pet_role` and `create_pet_with_owner` each carry an
-- `X/postgres` entry for `anon`, for `authenticated` and for the service
-- role — **named** grants, which Supabase issues to those three for new
-- functions in `public`, and which revoking from PUBLIC never touches. The
-- mechanism is one step over from where it looked.
--
-- (Those ACL entries are written out here in words rather than copied
-- verbatim: the literal form puts an `=` straight after a role name, and the
-- pre-commit hook reads that shape as a secret being assigned. The hook is
-- right not to be able to tell the difference, so the comment bends.)
--
-- `0001` already gets this right for *tables*, where it names the roles
-- — `revoke all on public.profiles, public.pets, public.pet_owners from anon,
-- authenticated` — and only functions were left naming `public` alone.
--
-- So: name the roles, and keep `from public` beside them. The second clause
-- is doing real work — it is what handles a PUBLIC grant nobody has issued
-- yet — it was simply never the clause that removed `anon`. After the two
-- statements below, `proacl` on both functions holds an `X/postgres` entry
-- for `postgres` and one for the service role, and nothing else, which is
-- the inert state this file is for.
--
-- **`service_role` keeping execute is expected and stays.** It is the
-- server-side key, it never reaches a client, and AGENTS.md already forbids
-- the app from referencing it.
--
-- **Do not do the same to `pet_role` or `is_pet_owner`.** The next person's
-- instinct will be that those two are inconsistent with these, and they are
-- not: both are called from **inside RLS policies**, which evaluate as the
-- querying role, so a role that cannot execute them meets an error where the
-- app expects an empty result. `grant_pet_access` and `revoke_pet_access`
-- are called from no policy at all, and that asymmetry is exactly what makes
-- revoking these two free and those two expensive.
--
-- **The hazard is latent, and this comment used to say it was live.** It
-- claimed that stripping `anon`'s execute makes an unauthenticated query
-- against `pets` raise instead of returning zero rows. It does not: `0001`
-- revokes all on `pets` from `anon`, so such a query is refused at the table
-- grant and never reaches a policy, let alone `pet_role`. The advice stands
-- — it is a true property of a function called from inside a policy — but
-- there is no example of it in this schema today, and it would start being
-- one the moment any role is given select on a pet table. Corrected here and
-- in `0009_role_aware_policies.sql`, which carried the same sentence.

revoke execute on function
  public.grant_pet_access(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
revoke execute on function
  public.revoke_pet_access(uuid, uuid)
  from public, anon, authenticated;

-- **And then nobody is granted it.** The two lines that would complete the
-- pair belong to `0009_role_aware_policies.sql`, for the reason set out in
-- the header: until the fifteen policies stop asking `is_pet_owner()`, any
-- membership these functions could create would be a full tutor's, delete of
-- the pet included. Applying this file alone therefore changes nothing anyone
-- can call, which is what lets it be applied alone at all.
--
-- They are written out here rather than only described, so `0009` has one
-- place to copy them from and nobody has to reconstruct the signatures:
--
--   grant execute on function
--     public.grant_pet_access(uuid, uuid, text, timestamptz) to authenticated;
--   grant execute on function
--     public.revoke_pet_access(uuid, uuid) to authenticated;
--
-- **`authenticated` and nothing else.** Whoever copies those two lines is
-- undoing half of the revoke above, so the other half has to survive it: the
-- revoke from `anon` is the part that is load-bearing, and `0009` must not
-- widen it back by granting to `public` or by re-running a `grant execute …
-- to anon, authenticated` out of habit. Both functions refuse an
-- unauthenticated caller in their first three lines anyway — but a function
-- that is only safe because of a check in its first three lines is one edit
-- away from not being safe at all, which is the entire reason this block
-- exists.
--
-- Until those two grants run, `e2e/sharing-policies.spec.ts` skips itself:
-- `sharingReady()` in `e2e/sharing.ts` recognises the ungranted state by
-- Postgres's `permission denied for function` and says which file is missing.

-- **Re-asserted, not inherited.** `0001` already revoked everything on
-- `pet_owners` and granted back only `select`, and this line says the same
-- thing again at the one moment the table starts being written to — because
-- the invariant the two functions above exist to protect is exactly "there is
-- no other way to write this table", and Supabase's "automatically expose new
-- tables" default privileges are what would quietly undo it.
revoke insert, update, delete on public.pet_owners from anon, authenticated;
grant select on public.pet_owners to authenticated;
