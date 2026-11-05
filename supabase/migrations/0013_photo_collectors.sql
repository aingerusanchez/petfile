-- Recoger una foto abandonada deja de estar abierto a cualquiera con sesión.
--
-- `0011_orphaned_photos.sql` opened a branch on the `pet-photos` SELECT and
-- DELETE policies so that an object whose first path segment is no pet's id
-- could be found and removed — without it, deleting a ficha stranded its
-- photo forever, because `pet_owners.pet_id` cascades and all four Storage
-- policies resolve access through that table. The branch it opened was
-- `auth.uid() is not null and <is orphaned>`: **any signed-in account.**
--
-- That file admits the widening and bounds it three ways. The first bound is
-- false, and this is the migration that closes what it was covering for.
--
-- ---------------------------------------------------------------------------
-- Lo que se midió, que es por qué este fichero existe
-- ---------------------------------------------------------------------------
--
-- Measured on 2026-11-05 against the real Storage API, with a guest account
-- holding no membership of anything. With the pet **alive**, which is the
-- control that says the measurement measures something:
--
--     list('')            -> []
--     list('<pet id>')    -> []
--
-- After the owner deleted the `pets` row and left the object — which is
-- exactly what a failed removal leaves behind:
--
--     list('')            -> ["<pet id>"]
--     list('<pet id>')    -> ["avatar.jpg"]
--     download(...)       -> the bytes
--     createSignedUrl(..) -> a working link
--
-- **A stranger does not need the pet id. The bucket hands it over.** So
-- `0011`'s "the id is 122 bits of randomness, so holding it means having had
-- access to that ficha" does not hold: it is true of `download`, which makes
-- you name a path, and false of `list`, which resolves through
-- `storage.search` under the caller's own RLS and therefore returns every row
-- the orphan branch permits. The folder names are the pet ids.
--
-- The other two bounds in that header stand and are worth keeping in view:
-- there is no ficha behind an orphan, so the object is the whole of what is
-- exposed — no name, no dates, no diary — and in the normal path the window
-- is the milliseconds between the row delete and the removal on the next
-- line of `confirmDelete`. **The long window is the failure case**, which is
-- the uncomfortable half: an uncollected orphan is precisely what `0011`
-- exists to make recoverable, so the state this file closes is the state that
-- file was built for.
--
-- ---------------------------------------------------------------------------
-- El cambio: una pregunta sobre el llamante en vez de sobre los datos de otro
-- ---------------------------------------------------------------------------
--
-- The branch asks «does this ficha exist?», which is a fact about somebody
-- else's records. That is the same shape `0012_private_orphan_check.sql` had
-- just finished closing in the function — it calls it an oracle — and the
-- reason it is hard to bound is that nothing in the question mentions who is
-- asking.
--
-- So the question changes to one about the caller: **«was I in this
-- household before the ficha was deleted?»** A `before delete` trigger on
-- `public.pets` records the membership that is about to cascade away, and the
-- branch consults that record.
--
-- **It needs no `security definer` to be safe, and that is the whole gain.**
-- `0011` had to wrap its question in one because a bare subquery inside a
-- policy is evaluated as the caller and meets `public.pets`'s own RLS, so a
-- non-member reads «I cannot see it» as «it is not there» — the escalation
-- that file's header is mostly about. Here the subquery meeting the caller's
-- RLS is the *mechanism*: a row the caller cannot see denies, which is the
-- safe direction. Not seeing your own row means not collecting, and the worst
-- a mistake in that table's policy can do is strand a file.
--
-- ---------------------------------------------------------------------------
-- Por qué se apunta a todo miembro y no solo a quien podía borrar la foto
-- ---------------------------------------------------------------------------
--
-- The precise rule would be «whoever could have removed that photo a moment
-- earlier», which since `0009_role_aware_policies.sql` is a live `owner` or
-- `tutor`. This file records **every** membership row instead, and the
-- difference is deliberate.
--
-- `public.pet_role` answers for `auth.uid()` and for nobody else, so applying
-- the precise rule means either a second variant taking a user id — a
-- refactor of the function nineteen policies hang off, inside a migration
-- whose subject is something else — or a second place in the schema
-- comparing `expires_at` to `now()`, which `AGENTS.md` names as the thing not
-- to do, because two places computing an expiry is two places to drift.
--
-- What the looser rule actually costs: a lapsed `relative` may **remove** an
-- abandoned file they could already **read**. Set against the state this file
-- replaces — any account with a login may list, download and remove it — it
-- is not a close call. If the precise rule is ever wanted, the honest way to
-- get it is to give `pet_role` a two-argument form first, in its own file.
--
-- ---------------------------------------------------------------------------
-- La pregunta de huérfano se queda, aunque sobre
-- ---------------------------------------------------------------------------
--
-- A row in the ledger below implies the ficha was deleted: nothing writes one
-- except the trigger, and the trigger fires on `delete`. So
-- `private.pet_photo_is_orphaned` is redundant in the new branch, and it is
-- kept anyway.
--
-- **Because of what the two failure modes cost.** Keeping it, a bug that
-- wrote a ledger row for a live ficha is a file somebody cannot collect.
-- Dropping it, the same bug is a live dog's photo offered to its former
-- household's every level — and `0009` spent four `alter policy` statements
-- establishing that while a `pets` row exists, membership and level are the
-- whole rule. The redundant call is what keeps that sentence true no matter
-- what the trigger does.
--
-- ---------------------------------------------------------------------------
-- Los huérfanos anteriores a este fichero
-- ---------------------------------------------------------------------------
--
-- They have no ledger row and cannot get one: the membership that would have
-- filled it cascaded away when the ficha was deleted, and nothing anywhere
-- records who it was. **After this file, nobody can collect them** — not the
-- former household, not a stranger, nobody short of `service_role`.
--
-- That is a regression for exactly those objects and it is the right trade:
-- the alternative is leaving the bucket listable to close a gap that, by
-- definition, has already stopped growing the moment this applies. The count
-- was **zero** when this was written — the four that existed were test
-- detritus of 5 and 8 bytes, swept the day `0011` landed — and
-- `docs/supabase-setup.md` carries the query that counts them. **Run it
-- before applying this**, and sweep what it finds first; afterwards the
-- sweep is the only route.
--
-- ---------------------------------------------------------------------------
-- Rerun
-- ---------------------------------------------------------------------------
--
-- Rerunnable like every file here. It needs `0011` and `0012` applied, for
-- the function and the policies it alters. **If `0009` is ever pasted again
-- it reverts these two policies to membership-only, and then `0012` and this
-- file go after it, in that order** — `0009`'s own verification block passes
-- either way, because it checks for `pet_role` and both versions have it.

-- ---------------------------------------------------------------------------
-- El registro
-- ---------------------------------------------------------------------------
--
-- No foreign key on `pet_id`, which is the point of the table: the row it
-- would reference is the row whose disappearance creates the need. `user_id`
-- does cascade, so closing an account drops that person's claims and they
-- stop being able to collect — the same direction as everything else here.
--
-- `deleted_at` is not read by anything. It is here because a ledger whose
-- rows cannot be dated is a ledger nobody can ever prune, and pruning is the
-- open question below.
create table if not exists public.pet_photo_collectors (
  pet_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  deleted_at timestamptz not null default now(),
  primary key (pet_id, user_id)
);

comment on table public.pet_photo_collectors is
  'Who was in a pet''s household at the moment its ficha was deleted, so the pet-photos policies can let exactly those accounts collect the photo it left behind. Written in 0013_photo_collectors.sql. Rows are inserted only by the before-delete trigger on public.pets; no role holds insert, update or delete on this table.';

-- **How big it gets, and the one thing left open.** One row per member per
-- deleted ficha — single digits for this household, and bounded by deletions
-- rather than by time. A row stays after its object is collected, because
-- nothing in Postgres can observe that the object is gone: the removal
-- belongs to the Storage API, and `0011`'s header explains at length why a
-- trigger cannot be put on the other side of it. If the table ever needs
-- pruning, `deleted_at` is what to prune on, and the cost of pruning too
-- early is an orphan nobody can collect.
--
-- **The e2e suite is by far the biggest writer here, and whoever prunes has
-- to know that before they read the contents.** `resetE2EPets()` empties its
-- account in every `beforeEach`, so a single run of the suite deletes a few
-- hundred fichas and this trigger fires on every one of them. The rows are
-- three columns and the test fichas have one member each, so the size is not
-- the point — the point is that almost everything in this table belongs to
-- the four e2e accounts and to no household at all. A prune that reasons
-- about "how many families have deleted a pet" from a row count will be
-- wrong by two orders of magnitude. `e2e/accounts.ts` holds the addresses.

alter table public.pet_photo_collectors enable row level security;

-- Your own claims and nobody else's. This is the policy the new branch leans
-- on: it is evaluated as the caller, and a row the caller cannot see denies.
drop policy if exists "collectors see their own claims"
  on public.pet_photo_collectors;

create policy "collectors see their own claims"
  on public.pet_photo_collectors for select
  using (user_id = auth.uid());

-- `select` and nothing else, which is what makes the trigger the only writer.
-- A forged row here would be a claim on somebody else's abandoned photo, so
-- this table gets the same treatment `0008` gave `pet_owners`: one door.
revoke all on public.pet_photo_collectors from public, anon, authenticated;
grant select on public.pet_photo_collectors to authenticated;

-- ---------------------------------------------------------------------------
-- El disparador que lo llena
-- ---------------------------------------------------------------------------
--
-- **`before delete`, and the timing is load-bearing.** The rows it reads are
-- the ones the `on delete cascade` on `pet_owners.pet_id` is about to remove;
-- an `after delete` would find none and write nothing, silently, which is the
-- failure shape this repo keeps meeting. There is no verification block that
-- catches it either — the trigger would exist, be enabled, and point at the
-- right function.
--
-- **`security definer`, so that no role needs `insert` on the table above.**
-- The deleting account cannot write its own claim; the trigger writes it on
-- the way past. Postgres checks `execute` on a trigger function when the
-- trigger is created rather than when it fires, so the default grant is left
-- alone here for the reason `0010_authorship.sql` sets out: plpgsql refuses a
-- direct call to a `returns trigger` function and PostgREST does not expose
-- one, so the revoke buys nothing and cannot be verified from this branch.
create or replace function public.remember_pet_photo_collectors()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.pet_photo_collectors (pet_id, user_id)
  select old.id, po.user_id
  from public.pet_owners po
  where po.pet_id = old.id
  on conflict (pet_id, user_id) do nothing;

  return old;
end;
$$;

comment on function public.remember_pet_photo_collectors() is
  'Copies a pet''s memberships into pet_photo_collectors just before the pets row is deleted and the memberships cascade away. Written in 0013_photo_collectors.sql: it must be BEFORE DELETE, because an AFTER DELETE fires once pet_owners is already empty and writes nothing at all.';

create or replace trigger pets_remember_photo_collectors
  before delete on public.pets
  for each row execute function public.remember_pet_photo_collectors();

-- ---------------------------------------------------------------------------
-- Las dos políticas
-- ---------------------------------------------------------------------------
--
-- Both, and the file that learned this paid for it: the Storage API has to
-- **find** an object before it can delete it, so the branch on DELETE alone
-- permits nothing at all. `0011` shipped that way once, the catalogue agreed
-- it had the branch, and the removal still came back empty. No `do $$` block
-- below can see this; `e2e/sharing-policies.spec.ts` is what covers it.
--
-- `auth.uid() is not null` is gone from the branch, where it used to be the
-- whole of the caller test. The `exists` subsumes it: `auth.uid()` is null
-- for `anon`, no row has a null `user_id`, so the subquery is empty and the
-- branch is false. The grant is still what actually keeps `anon` out.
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
        private.pet_photo_is_orphaned(name)
        and exists (
          select 1
          from public.pet_photo_collectors c
          where c.user_id = auth.uid()
            and c.pet_id::text = (storage.foldername(name))[1]
        )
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
        private.pet_photo_is_orphaned(name)
        and exists (
          select 1
          from public.pet_photo_collectors c
          where c.user_id = auth.uid()
            and c.pet_id::text = (storage.foldername(name))[1]
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- La comprobación
-- ---------------------------------------------------------------------------
--
-- What it can see is the catalogue agreeing with this file. What it cannot
-- see is the two things that have already caught this project out: that the
-- Storage API needs the SELECT branch before the DELETE branch can do
-- anything, and the project's Exposed schemas setting. Both are asserted from
-- outside, in `e2e/sharing-policies.spec.ts`.
--
-- The write grants are read from the catalogue rather than assumed, for the
-- reason `0012` reads `proacl`: a `revoke` that did not run leaves no trace
-- that looks like a failure, and on this table the default is the whole of
-- the protection. `has_table_privilege` is asked per operation, because a
-- partial grant is the shape a hand-edit leaves.
do $$
declare
  writable text;
begin
  if to_regclass('public.pet_photo_collectors') is null then
    raise exception
      'public.pet_photo_collectors does not exist'
      using hint = 'This file creates it. If the create failed, the two alter policy statements below it failed too and the orphan branch is still open to every signed-in account. Rerun this whole file.';
  end if;

  if not (select relrowsecurity
            from pg_class
           where oid = 'public.pet_photo_collectors'::regclass) then
    raise exception
      'row level security is off on public.pet_photo_collectors'
      using hint = 'Without it every signed-in account reads every claim, and the exists() in the two policies below turns true for anybody — which is the state this file exists to leave behind. Rerun this whole file.';
  end if;

  select string_agg(op, ', ' order by op) into writable
  from (values ('insert'), ('update'), ('delete')) as ops(op)
  cross join (values ('anon'), ('authenticated')) as roles(r)
  where has_table_privilege(roles.r, 'public.pet_photo_collectors', ops.op);

  if writable is not null then
    raise exception
      'a role can write public.pet_photo_collectors by hand: %', writable
      using hint = 'The trigger is meant to be the only writer. A forged row here is a claim on somebody else''s abandoned photo. Rerun this whole file; if it persists, something outside these migrations granted it.';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'public.pets'::regclass
      and not t.tgisinternal
      and t.tgfoid = 'public.remember_pet_photo_collectors()'::regprocedure
      -- row = 1, before = 2, delete = 8. See 0010's header for the bitmask.
      and (t.tgtype & 11) = 11
      and t.tgenabled in ('O', 'A')
  ) then
    raise exception
      'public.pets has no enabled BEFORE DELETE FOR EACH ROW trigger running remember_pet_photo_collectors()'
      using hint = 'Without it no claim is ever recorded, and every ficha deleted from now on strands its photo for everybody including the household that owned it. An AFTER DELETE trigger fails this check on purpose: by then pet_owners has already cascaded and the function would write nothing, silently. Rerun this whole file.';
  end if;

  if not exists (
    select 1 from pg_proc
    where oid = 'public.remember_pet_photo_collectors()'::regprocedure
      and prosecdef
  ) then
    raise exception
      'remember_pet_photo_collectors() is not SECURITY DEFINER'
      using hint = 'It inserts into a table no role holds insert on, so without the definer context every delete of a ficha fails outright. Rerun this whole file.';
  end if;

  select string_agg(format('"%s"', wanted.policyname), ', '
                    order by wanted.policyname)
    into writable
  from (values ('pet photos readable by their owners'),
               ('pet photos deletable by their owners')) as wanted(policyname)
  left join pg_policies p
    on p.schemaname = 'storage'
   and p.tablename = 'objects'
   and p.policyname = wanted.policyname
  where p.qual is null
     or strpos(p.qual, 'pet_photo_collectors') = 0
     or strpos(p.qual, 'pet_photo_is_orphaned') = 0
     or strpos(p.qual, 'pet_role') = 0;

  if writable is not null then
    raise exception
      'these pet-photos policies are not asking all three questions: %', writable
      using hint = 'Each needs the membership test through pet_role (0009), the orphan test (0011/0012) and the claim test this file adds. Both policies need them and the DELETE one alone is not enough: the Storage API has to find an object before it can delete it, so without the branch on SELECT the removal comes back empty with no error. A policy named here is missing — 0005 creates it, 0009, 0011 and 0012 rewrite it — or still carries an older version. Apply those in order and rerun this whole file.';
  end if;
end;
$$;
