-- The course of an illness, and the dose that was given.
--
-- The vet says «Flora, 1 sobre al día, 7 días», and until now that could only
-- be read. «¿Le has dado ya la pastilla?» was answered by asking the other
-- tutor. `docs/specs/2026-12-22-tomas-de-medicacion-design.md` is the
-- decision.
--
--   pet_illness_medicines   what has to be given: a name, an amount, one to
--                           four hours, a first day and perhaps a last one.
--   pet_events              what was given: an ordinary `medication` entry,
--                           with three columns that say which dose it answers.
--
-- **A given dose is a diary entry, and a confirmed meal is not one (`0016`).**
-- `pet_events` holds things that happened at an hour. A meal is confirmed
-- without one, and storing it there meant inventing it. A dose is given at an
-- hour, and that hour is the thing worth keeping. Being an entry, it already
-- has its sheet, its place in the search and in the calendar, and its
-- permissions: **the policies of `pet_events` do not change here**, because
-- they already let a sitter write an entry and correct their own.
--
-- **`times` is a column and its position is the dose's identity.** A mark
-- points at a position (`dose_slot`), so a position never changes hands:
-- taking an hour away leaves a null in its place, and the hours are not kept
-- in order. Sorting them, or closing the gap, would turn a dose that was
-- given into another one. One column also means a medicine is saved in one
-- write, with no function behind it.
--
-- **One dose, one row, and the second tap loses.**
-- `unique (medicine_id, dose_day, dose_slot)` is the whole mechanism, as on
-- the meals: the phone that arrives late gets `23505`. A null `medicine_id`
-- equals no other, so every ordinary entry is outside the rule.
--
-- **The day a dose belongs to is not always the day it was given.** The one
-- due at 23:30 and given at 00:20 is yesterday's, so `dose_day` is stored
-- beside `occurred_at`. They may differ by a day and no more, read in UTC,
-- which is the only clock a constraint can use.
--
-- **Deleting a medicine leaves its doses, and `set null` names one column.**
-- What was given was given: the entry copied the name and the amount, and it
-- stays as a loose medication. The foreign key spans `(medicine_id, pet_id)`
-- so a dose cannot answer the course of another ficha, and a bare
-- `on delete set null` would null both. `pet_id` admits no null, so no illness
-- with a given dose could ever be deleted. Naming the column needs Postgres 15
-- or newer; the project runs 17.6.
--
-- **That is also why `pet_events_dose_complete` reads one way only.** A linked
-- entry must be a medication and carry its slot and its day. The reverse, «a
-- slot implies a medicine», is false the moment the medicine is deleted: the
-- slot and the day survive it, and a two-way check would refuse the delete.
-- They survive without effect, so `pet_events_dose_near` asks only a linked
-- entry too: a loose one can be moved to any day.
--
-- **Who may do what** — `pet_illnesses`' row from `0018`, word for word:
--
--   table                   read                   insert         update / delete
--   ----------------------  ---------------------  -------------  ---------------
--   pet_illness_medicines   owner, tutor, sitter   owner, tutor   owner, tutor
--
-- A sitter reads the course and marks its doses, and does not decide it. A
-- relative does not see the course and does see the doses given, as they see
-- any other medication in the diary.
--
-- **No policy here carries a date, unlike `0018`'s.** An illness cannot begin
-- in the future; a course can begin tomorrow, and that is a normal thing to
-- write at the vet's door.
--
-- **`updated_at` is written by the app**, as on the other tables that have
-- one. There is no trigger behind it (`0010`).
--
-- **This file runs once.** `add constraint`, `create table` and
-- `create policy` have no «or replace», so pasting it a second time stops at
-- the first statement with «relation already exists». A correction is a new
-- migration.
--
-- Numbered `0019`. There is still no `0014` (`supabase/AGENTS.md`).

-- ---------------------------------------------------------------------------
-- The course
-- ---------------------------------------------------------------------------

-- `id` is already unique alone. This is what the foreign key below points at,
-- so that a medicine and its illness belong to the same ficha.
alter table public.pet_illnesses
  add constraint pet_illnesses_id_pet_key unique (id, pet_id);

create table public.pet_illness_medicines (
  id uuid primary key default gen_random_uuid(),
  illness_id uuid not null,
  pet_id uuid not null references public.pets (id) on delete cascade,
  name text not null check (btrim(name) <> '' and char_length(name) <= 40),
  -- Free text, as the vet says it: «1 sobre», «media pastilla».
  amount text check (amount is null or char_length(amount) <= 30),
  -- The position is the dose's identity; a null is the gap of one taken away.
  times time[] not null check (
    array_ndims(times) = 1
    and cardinality(times) between 1 and 4
    and cardinality(array_remove(times, null)) >= 1
  ),
  starts_on date not null,
  -- Null is «until somebody ends it».
  ends_on date check (ends_on is null or ends_on >= starts_on),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- What a dose points at.
  unique (id, pet_id),
  foreign key (illness_id, pet_id)
    references public.pet_illnesses (id, pet_id) on delete cascade
);

create index pet_illness_medicines_illness_idx
  on public.pet_illness_medicines (illness_id, pet_id);
create index pet_illness_medicines_pet_idx
  on public.pet_illness_medicines (pet_id);

-- ---------------------------------------------------------------------------
-- The dose
-- ---------------------------------------------------------------------------

alter table public.pet_events
  add column medicine_id uuid,
  add column dose_slot smallint check (dose_slot between 1 and 4),
  add column dose_day date,
  add constraint pet_events_medicine_fkey foreign key (medicine_id, pet_id)
    references public.pet_illness_medicines (id, pet_id)
    on delete set null (medicine_id),
  add constraint pet_events_dose_complete check (
    medicine_id is null
    or (kind = 'medication' and dose_slot is not null and dose_day is not null)
  ),
  add constraint pet_events_dose_near check (
    medicine_id is null
    or abs((occurred_at at time zone 'UTC')::date - dose_day) <= 1
  ),
  add constraint pet_events_dose_once unique (medicine_id, dose_day, dose_slot);

-- The day view asks for the doses of a day by the course's day.
create index pet_events_dose_day_idx
  on public.pet_events (pet_id, dose_day) where dose_day is not null;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.pet_illness_medicines enable row level security;

create policy "illness medicines readable by those who care for the pet"
  on public.pet_illness_medicines for select
  using (public.pet_role(pet_id) in ('owner', 'tutor', 'sitter'));
create policy "illness medicines insertable by owners and tutors"
  on public.pet_illness_medicines for insert
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));
create policy "illness medicines updatable by owners and tutors"
  on public.pet_illness_medicines for update
  using (public.pet_role(pet_id) in ('owner', 'tutor'))
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));
create policy "illness medicines deletable by owners and tutors"
  on public.pet_illness_medicines for delete
  using (public.pet_role(pet_id) in ('owner', 'tutor'));

-- ---------------------------------------------------------------------------
-- Authorship
-- ---------------------------------------------------------------------------
--
-- `0010`'s trigger: the author is observed on insert and preserved on update.

create trigger pet_illness_medicines_force_created_by
  before insert or update on public.pet_illness_medicines
  for each row execute function public.force_created_by();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
--
-- Revoke first, then grant explicitly, for the reason `0001` records. The
-- three columns of `pet_events` need nothing: its grants cover the table.

revoke all on public.pet_illness_medicines from anon, authenticated;

grant select, insert, update, delete
  on public.pet_illness_medicines to authenticated;

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- Facts about the schema only. Who reads the course and who marks a dose are
-- facts about the API, and `e2e/sharing-policies.spec.ts` asserts them.

do $$
declare
  missing text;
begin
  if not (
    select c.relrowsecurity from pg_class c
    where c.oid = 'public.pet_illness_medicines'::regclass
  ) then
    raise exception
      'row level security is switched off on pet_illness_medicines';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'public.pet_illness_medicines'::regclass
      and not t.tgisinternal
      and t.tgfoid = 'public.force_created_by()'::regprocedure
      and (t.tgtype & 23) = 23
      and t.tgenabled in ('O', 'A')
  ) then
    raise exception
      'created_by is still writable by hand on pet_illness_medicines';
  end if;

  if (
    select array_agg(p.cmd order by p.cmd) from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'pet_illness_medicines'
  ) is distinct from array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
    raise exception
      'pet_illness_medicines should have four policies, one per command';
  end if;

  select string_agg(wanted.conname, ', ' order by wanted.conname)
    into missing
  from (values
    ('pet_events_medicine_fkey'),
    ('pet_events_dose_complete'),
    ('pet_events_dose_near'),
    ('pet_events_dose_once')
  ) as wanted(conname)
  where not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.pet_events'::regclass
      and c.conname = wanted.conname
  );

  if missing is not null then
    raise exception 'pet_events is missing: %', missing;
  end if;
end;
$$;
