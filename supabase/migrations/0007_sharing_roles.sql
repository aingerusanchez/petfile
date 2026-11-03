-- `pet_owners` stops meaning "are you a member?" and starts meaning "are you
-- a member at this level, until this time?".
--
-- Three things arrive here and nothing else: the vocabulary (`expires_at`,
-- and the four role values `owner`, `tutor`, `sitter`, `relative`), the one
-- rule that vocabulary is not allowed to break (the opener's access has no
-- end), and the function that reads both, `pet_role(pet_id)`. **Nobody can do more or less
-- after this migration than before it**, and that is deliberate. (A rerun
-- has one exception to that, in the demoting direction; it is stated where
-- it arises, at the verification inside the block below.) **Not one policy
-- in the schema reads `role`.** Fifteen call `is_pet_owner`, which
-- stays standing and still only asks whether the row exists; the four Storage
-- policies of `0005` inline that same existence test against `pet_owners`;
-- and a twentieth, `"memberships readable by the member"` on `pet_owners`
-- itself (`0001`), asks only `user_id = auth.uid()`. 'member' becoming
-- 'tutor' is therefore invisible to every one of them. `pet_role` is created
-- here with no caller whatsoever: `0009_role_aware_policies.sql` rewrites all
-- nineteen — the fifteen and the four of Storage — and the twentieth is
-- widened by `0008_sharing_grants.sql` rather than by `0009`, because what it
-- needs is for the opener to see the whole list (§3) and not just their own
-- row. That is what lets this phase ship as four migrations applied one at a
-- time against a live project rather than as one nobody can review: at no
-- intermediate point does anyone gain a permission over the dog's data. The
-- one exception is the twentieth itself, and it is deliberate: `0008` widens
-- it so that a member can see who else the ficha is shared with, which §9.2
-- grants on purpose. Seeing the list is not repartir.
--
-- **That sentence used to promise an `0011_photo_writes.sql` for the four,
-- and there will never be such a file.** Deferring them was the plan until
-- somebody asked what the gap between `0009` and `0011` would allow: every
-- grantable role holding replace and delete on the dog's photo, because those
-- four policies inline the membership test rather than calling
-- `is_pet_owner`, so rewriting that function's callers does not reach them.
-- "Apply them in the same sitting" is a sentence, not a guard rail. They were
-- folded into `0009`, whose header says so. Nothing is missing from this
-- phase; only the number is.
--
-- `member` does not survive. The two values the initial schema allowed were
-- 'owner' and 'member'; the four that replace them come from §1 of the
-- sharing spec, and the plan records why `sitter` rather than `caregiver`
-- (this role carries an expiry and drops to relative when it lapses, so
-- temporariness is half its definition, and `caregiver` does not say it).
-- `owner` is kept despite §2 of the spec rejecting the word *propietario* on
-- screen: §2 is about what the app says, not about what the column stores,
-- and the interface renders both `owner` and `tutor` as "Tutor".

-- ---------------------------------------------------------------------------
-- The end of an access
-- ---------------------------------------------------------------------------
--
-- Null means no end. A weekend sitter has a timestamp. Nothing writes this
-- column yet — `0008_sharing_grants.sql` brings the two functions that do,
-- `grant_pet_access` and `revoke_pet_access`; the third function of this
-- phase, `pet_role` below, only ever reads it — so every row is null after
-- this migration and the expiry branch of `pet_role` is unreachable until
-- then. That is the same "changes
-- nobody's permissions" promise, stated for the column rather than for the
-- function.
--
-- **An `owner` may never carry one, and that is a constraint rather than a
-- convention** — see `pet_owners_owner_never_expires` at the foot of the
-- block below. `pet_role`'s `case` is exhaustive, so an `owner` whose
-- timestamp has passed comes back as `relative`, and once `0009` makes the
-- policies role-aware that silently turns the only person who can grant or
-- revoke into a read-only one. §3 says the opener is the only account that
-- hands access out; there would then be nobody, and nothing would raise. One
-- stray timestamp does it: a bug in `0008`, a dashboard edit, a prorrogar
-- called with the wrong row. The column is introduced here, so the guard rail
-- belongs here.
--
-- **A `tutor` is deliberately left free to carry one.** §7 says the end is
-- optional and that a tutor does not have one, which is a convention about
-- how accesses are handed out, not a rule the schema should enforce: a
-- temporary tutor dropping to relative when the time runs out is §7's own
-- rule working exactly as written. Only the case that is certainly wrong is
-- forbidden.
--
-- `if not exists` because this file gets rerun. On the live project the
-- column is already there — an earlier version of this migration was applied
-- and committed — and a rerun is how anything added here afterwards reaches
-- it. The clause also covers the smaller case it was first written for: the
-- block below can refuse to finish, and this statement goes back with it.
-- That last half used to hedge — "whether the client ran the script as one
-- transaction or committed each statement" is something the author cannot
-- see — and the project has since settled it: the Supabase SQL editor sends
-- a paste as one implicit transaction, which is why it refuses `CREATE INDEX
-- CONCURRENTLY`. `docs/supabase-setup.md` says the same, and the two are
-- meant to agree, because that file is the one somebody reads while a paste
-- is half-finished. The existing `grant select on public.pet_owners to
-- authenticated` already covers the new column.

alter table public.pet_owners add column if not exists expires_at timestamptz;

-- ---------------------------------------------------------------------------
-- The rows that exist today
-- ---------------------------------------------------------------------------
--
-- **The pet's opener is found by `joined_at`, not by `role`.** `role`
-- defaults to 'owner', and the second tutor's row in this household was
-- inserted by hand in the Supabase dashboard rather than by
-- `create_pet_with_owner`, so it took that default: **both rows said 'owner'
-- before this ran**, and reading the column would have handed the house two
-- owners. `joined_at` is the one fact nobody typed — the membership row is
-- written in the same transaction as the pet itself, so the earliest row per
-- pet is the person who opened the ficha. Ties break by `user_id`, not
-- because a tie is expected but so that two rows written in the same
-- microsecond give the same answer on every run, including a rerun.
--
-- Measured, not predicted: the first real run against the live project
-- changed exactly one row — the household's second membership, 'owner' to
-- 'tutor' — left the other pets' rows alone, and committed.
--
-- **The order inside this block is forced, and it is not the obvious one.**
-- "Migrate the data before tightening the check" is right about the
-- tightening and wrong about the drop: the old constraint allows only
-- ('owner', 'member'), so an UPDATE writing 'tutor' is refused while it
-- still stands. The drop therefore comes first, the rows are rewritten with
-- nothing checking them, the result is verified, and only then is the new
-- constraint added.
--
-- **It is one DO block for that reason.** A DO block is a single statement,
-- so the window in which `pet_owners` has no check on `role` cannot outlive
-- it: a raise below rolls back the drop along with everything else, and the
-- table is never left loose. Running these statements separately in the
-- SQL editor would leave the table unconstrained if the verification tripped
-- — which is precisely the case the verification exists for.
--
-- **The constraint's name is queried, not guessed.** Postgres generated it at
-- CREATE TABLE time and `0001` never named it, so `pet_owners_role_check` is
-- a likely answer and not a certain one. The lookup matches on the column the
-- constraint covers rather than on the text of its definition, and refuses to
-- proceed unless it finds exactly one — a second check over `role` appearing
-- from somewhere is a thing to stop on, not to pick the first of.
--
-- **It asks for a check whose columns are exactly `role`**, which is not
-- pedantry: `pet_owners_owner_never_expires` at the foot of this block
-- covers `role` *and* `expires_at`, so a lookup that merely asked whether
-- `role` is among the columns would find two on every rerun and refuse. The
-- set comparison is what keeps the refusal meaningful instead of guaranteed.
--
-- **The block is safe to run twice, and on this project that is the delivery
-- mechanism rather than a virtue.** The tutor has already applied an earlier
-- version of this file to the live database; it committed, and there is no
-- `0007b`. Rerunning this same file is therefore the only way anything
-- written here afterwards reaches that project, and the state it has to
-- survive is a known one: `expires_at` already present, `pet_owners_role_check`
-- already present and already four-valued, every role already `owner` or
-- `tutor`, and the expiry guard either absent or already present. Every
-- statement below is written for that run as much as for a first one. The
-- escalation it would otherwise carry — an unguarded rewrite promoting a
-- `sitter` or `relative` granted by `0008` back up to `tutor` — is guarded
-- by one clause on the UPDATE, with the reasoning beside it.

do $$
declare
  constraint_names text[];
  bad_count integer;
  bad_list text;
begin
  select array_agg(con.conname::text order by con.conname)
    into constraint_names
  from pg_constraint con
  where con.conrelid = 'public.pet_owners'::regclass
    and con.contype = 'c'
    -- The constraint's column set is exactly {role} — not merely "role is
    -- among its columns", which would also match
    -- `pet_owners_owner_never_expires` and make every rerun refuse. Written
    -- as a set comparison rather than with array functions over `conkey`
    -- because `attnum = any (conkey)` is the one idiom `int2vector` is
    -- certain to support, and this lookup now runs against live data.
    and (
      select array_agg(att.attname::text order by att.attname)
      from pg_attribute att
      where att.attrelid = con.conrelid
        and att.attnum = any (con.conkey)
    ) = array['role']::text[];

  if constraint_names is null or cardinality(constraint_names) <> 1 then
    raise exception
      'expected exactly one single-column check constraint over pet_owners.role, found %',
      coalesce(array_to_string(constraint_names, ', '), 'none')
      using hint = 'Inspect pg_constraint for public.pet_owners before rerunning.';
  end if;

  execute format(
    'alter table public.pet_owners drop constraint %I',
    constraint_names[1]
  );

  -- **The rewrite only touches the vocabulary it replaces, and that last
  -- `where` is a privilege boundary rather than a tidiness.** Without it, a
  -- second run of this file rewrites *every* row from its rank — so a row
  -- `0008_sharing_grants.sql` granted as `sitter` or `relative` comes back
  -- as `tutor`. Silently, and in the direction that **hands out** access
  -- rather than withdrawing it: a sitter would gain the health history and
  -- the whole ficha, a relative would gain everything. The unguarded form is
  -- harmless on the values that exist today — 'owner' and 'member' before
  -- the first run, 'owner' and 'tutor' after it, and a rerun maps each of
  -- those to itself. It stops being harmless in the very next file, which is
  -- the worst moment for a hazard to appear, because by then nobody is
  -- reading this one.
  --
  -- **A second run is a path a careful person walks**, not a hypothetical:
  -- both raises in this block hand the reader a hint that invites a rerun
  -- once they have fixed what tripped it, and `docs/supabase-setup.md` tells
  -- a fresh setup to paste each file in `supabase/migrations/` into the SQL
  -- Editor in order, oldest first.
  --
  -- It fails in the safe direction. A row the filter skips keeps the role it
  -- already carries, which after `0008` is one somebody chose on purpose, so
  -- the worst a skip can do is leave a grant alone. **The first run is not
  -- weakened:** the constraint just dropped admitted nothing but 'owner' and
  -- 'member', so on a first run the filter matches every row and the
  -- behaviour is identical. And the ranking still reads the whole table —
  -- only the writing is confined, because the opener has to be found against
  -- the entire household however the other rows read.
  with target as (
    select
      pet_id,
      user_id,
      case
        when row_number() over (
          partition by pet_id
          order by joined_at, user_id
        ) = 1 then 'owner'
        else 'tutor'
      end as role
    from public.pet_owners
  )
  update public.pet_owners po
     set role = t.role
    from target t
   where t.pet_id = po.pet_id
     and t.user_id = po.user_id
     and po.role in ('owner', 'member')
     and po.role is distinct from t.role;

  -- Exactly one owner per pet, or this migration refuses to finish. It runs
  -- against a live household and the failure it guards is silent: a pet with
  -- two owners gives the second tutor powers §3 of the spec says are the
  -- opener's, and a pet with none leaves nobody who can grant or revoke
  -- access to it once `0009` makes the policies role-aware.
  --
  -- **A pet with no membership row at all is caught by the same count, and
  -- that pet is not a hypothetical.** `pet_owners.user_id` is
  -- `on delete cascade` on `auth.users` and `pets` has no foreign key back to
  -- a user, so deleting an account takes its memberships away and leaves its
  -- pets standing with none. **And the scope here is the whole project, not
  -- this household**: the count reads `public.pets` unqualified, and the SQL
  -- Editor runs as `postgres` with RLS bypassed, so one stranger's pet
  -- orphaned by a deleted account refuses the migration for everybody. That
  -- is the right trade — after this phase such a pet is unreachable by
  -- design, so it should be noticed rather than inherited — but the hint has
  -- to say what to do about it, because a bare uuid and "fix the memberships"
  -- is not an instruction. Measured on the live project: the first real run
  -- of this file found no such pet and committed.
  --
  -- **Deliberately outside the confinement above.** One owner per pet is the
  -- invariant, not a by-product of the rewrite, so it is re-asserted on a run
  -- that writes nothing at all — which costs one query and is most of what a
  -- rerun is still good for.
  --
  -- **What a rerun catches, and the one thing it does not.** If ownership has
  -- *moved* to a row that is not the earliest, the rerun's ranking demotes
  -- that row, this count then sees a pet with no owner, and the whole block
  -- rolls back: a refusal, not a household left ownerless. If a second
  -- `owner` row has been *added* by hand since, the rerun demotes it to
  -- `tutor` — `'owner'` is in the confinement's list, so the UPDATE reaches
  -- it — the count then sees exactly one owner, and the run commits. A rerun
  -- that quietly changed a row. **The file accepts that and says so rather
  -- than arguing it away:** the direction is a demotion, which is the safe
  -- one, but the header promises nobody can do more *or less*, and this is
  -- less. Closing it would mean telling a first run from a rerun by reading
  -- the text of a constraint definition, which is the fragility the lookup
  -- above exists to avoid, for a case that needs a hand-added second owner
  -- before it can happen at all.
  select
    count(*),
    string_agg(
      format('%s (%s owners)', s.pet_id, s.owners), ', ' order by s.pet_id
    )
    into bad_count, bad_list
  from (
    select
      p.id as pet_id,
      count(*) filter (where po.role = 'owner') as owners
    from public.pets p
    left join public.pet_owners po on po.pet_id = p.id
    group by p.id
  ) s
  where s.owners <> 1;

  if bad_count > 0 then
    raise exception
      '% pet(s) did not end up with exactly one owner: %', bad_count, bad_list
      using hint = 'Each id above is a pet whose membership rows do not add up to exactly one owner. A pet with none is usually the residue of a deleted account: either give it an owner row in public.pet_owners or delete the pet. A pet with two: demote one. Nothing was rewritten and the previous check constraint is back, so a hand-fix writes whichever role vocabulary was in force before this run. Then rerun this migration.';
  end if;

  alter table public.pet_owners
    add constraint pet_owners_role_check
    check (role in ('owner', 'tutor', 'sitter', 'relative'));

  -- The opener's access has no end, and this is where that stops being a
  -- sentence in a comment. Only the certainly-wrong case is forbidden: a
  -- non-null `expires_at` on an `owner`, which `pet_role` would read as
  -- `relative` and which would leave the household with nobody able to grant
  -- or revoke. A `tutor` is left free to carry one, because §7 makes the end
  -- optional rather than forbidden and a temporary tutor dropping to relative
  -- is that rule working.
  --
  -- **Dropped before it is added because this file is delivered by rerunning
  -- it**, not because repeat-safety is a virtue in the abstract: the earlier
  -- version is already applied to the live project, so a bare `add
  -- constraint` would fail on the duplicate name the one time it matters. The
  -- drop-and-add also means the definition in this file is the definition in
  -- the database, rather than whatever a previous run happened to leave. If a
  -- stray timestamp has already landed on an owner, the add refuses and the
  -- whole block rolls back — which is the point of having it.
  alter table public.pet_owners
    drop constraint if exists pet_owners_owner_never_expires;

  alter table public.pet_owners
    add constraint pet_owners_owner_never_expires
    check (role <> 'owner' or expires_at is null);
end;
$$;

-- ---------------------------------------------------------------------------
-- The effective role
-- ---------------------------------------------------------------------------
--
-- What the caller's level actually is right now, with the expiry already
-- discounted, or null when they have no access to this pet. §7 of the spec in
-- four lines: an access that has lapsed **drops to relative** rather than
-- disappearing, because that is what the tutor describes of his brother —
-- while he is minding the dog he writes, the rest of the year he watches the
-- walks. A relative has nowhere to drop to, so a relative whose time is up
-- loses access instead. Stating the fall first and the floor second is what
-- makes this one rule with one edge rather than two rules.
--
-- **The `case` is exhaustive, and that is why the block above ends with a
-- constraint.** Nothing here special-cases `owner`: an `owner` carrying a
-- lapsed timestamp would come out of this function as `relative`, and the
-- household would be left with nobody who can grant or revoke.
-- `pet_owners_owner_never_expires` is what makes that unreachable, so this
-- function does not have to.
--
-- `security definer` for the reason `0001` gives for `is_pet_owner`:
-- `pet_owners` carries RLS of its own, and a policy on another table reading
-- it directly evaluates a policy inside a policy. `stable` because it reads
-- the database and `now()` does not move within a transaction. No caller yet
-- — see the header.
create or replace function public.pet_role(p_pet_id uuid)
returns text
language sql
security definer
stable
set search_path = public
as $$
  select case
    when po.expires_at is null or po.expires_at > now() then po.role
    when po.role = 'relative' then null
    else 'relative'
  end
  from public.pet_owners po
  where po.pet_id = p_pet_id and po.user_id = auth.uid();
$$;

-- Revoke before granting, as every function in this schema does: CREATE
-- FUNCTION grants EXECUTE to PUBLIC by default, so a `security definer`
-- function that reads a membership table is callable by `anon` out of the
-- box unless this line is here.
revoke execute on function public.pet_role(uuid) from public;
grant execute on function public.pet_role(uuid) to authenticated;
