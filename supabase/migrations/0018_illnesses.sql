-- The illnesses: what the vet said is wrong with him, and since when.
--
-- On 2026-09-11 the household logged «Diarrea y vómitos» and, a minute later,
-- three medications. They were not three doses given: they were a prescription
-- being written down in the only place there was. The diary says «this
-- happened at this hour», and all three hours were false.
-- `docs/specs/2026-10-16-illnesses-design.md` is the decision, and its
-- «Amendments, 2026-12-22» win where the two disagree.
--
-- **The diary records what happens to the dog; Salud records what is decided
-- about him.** An illness starts with a diagnosis and goes on with a course,
-- so it is not a `pet_events` row: nothing about it has an hour. It is a table
-- of its own for the reason the weights and the treatments are (`0006`).
--
-- **Three fields, and what is missing is missing on purpose.** A start date, a
-- title and a description in Markdown. No end date and no status: nobody knows
-- how long it will last on the day it starts. And the course is prose, because
-- «la flora en el desayuno y la pastilla en el almuerzo, separadas por 6h» is
-- the sentence that matters and no column would have held it.
--
-- **Who may do what** — `pet_treatments`' row from `0009`, word for word:
--
--   table           read                   insert         update / delete
--   --------------  ---------------------  -------------  ---------------
--   pet_illnesses   owner, tutor, sitter   owner, tutor   owner, tutor
--
-- A sitter reads it because whoever minds the dog gives the medication. **A
-- relative does not see that it exists**: the household decided it on
-- 2026-12-22, and it is hidden from them whole, like the treatments.
--
-- **An illness is not dated in the future, and the policies say so.** That is
-- the lesson of `0017`: a rule that lives only in the form is a rule about the
-- form, and `authenticated` can write this table through the Data API. The
-- condition is `started_on <= current_date + 1`: «today» is the household's
-- local day and the server's date is UTC, so a day of slack covers every time
-- zone. Unlike a meal plan's window there is no lower bound — writing down in
-- December what began in October is the normal case — and so `using` carries no
-- date: an old illness can still be corrected and deleted.
--
-- **`updated_at` is written by the app**, as on the other tables that have
-- one. There is no trigger behind it (`0010`).
--
-- **This file runs once.** `create table` and `create policy` have no «or
-- replace», so pasting it a second time stops at the first statement with
-- «relation already exists». A correction is a new migration.
--
-- Numbered `0018`. There is still no `0014` (`supabase/AGENTS.md`).

create table public.pet_illnesses (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets (id) on delete cascade,
  -- The household's local day. A date and not an instant, for the reason
  -- `pet_treatments.administered_on` is one.
  started_on date not null,
  title text not null
    check (btrim(title) <> '' and char_length(title) <= 80),
  -- Markdown, as the vet dictated it. Optional: at the vet's door there is
  -- already a name and not yet a protocol.
  description text
    check (description is null or char_length(description) <= 2000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Salud lists a pet's illnesses newest first.
create index pet_illnesses_pet_started_idx
  on public.pet_illnesses (pet_id, started_on desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.pet_illnesses enable row level security;

create policy "illnesses readable by those who care for the pet"
  on public.pet_illnesses for select
  using (public.pet_role(pet_id) in ('owner', 'tutor', 'sitter'));
create policy "illnesses insertable by owners and tutors, never ahead of time"
  on public.pet_illnesses for insert
  with check (
    public.pet_role(pet_id) in ('owner', 'tutor')
    and started_on <= current_date + 1
  );
create policy "illnesses updatable by owners and tutors, never ahead of time"
  on public.pet_illnesses for update
  using (public.pet_role(pet_id) in ('owner', 'tutor'))
  with check (
    public.pet_role(pet_id) in ('owner', 'tutor')
    and started_on <= current_date + 1
  );
create policy "illnesses deletable by owners and tutors"
  on public.pet_illnesses for delete
  using (public.pet_role(pet_id) in ('owner', 'tutor'));

-- ---------------------------------------------------------------------------
-- Authorship
-- ---------------------------------------------------------------------------
--
-- `0010`'s trigger: the author is observed on insert and preserved on update.

create trigger pet_illnesses_force_created_by
  before insert or update on public.pet_illnesses
  for each row execute function public.force_created_by();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
--
-- Revoke first, then grant explicitly, for the reason `0001` records.

revoke all on public.pet_illnesses from anon, authenticated;

grant select, insert, update, delete on public.pet_illnesses to authenticated;

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- Facts about the schema only. That a relative cannot read an illness is a
-- fact about the API, and `e2e/sharing-policies.spec.ts` is what asserts it.
--
-- The policies are counted by command and not only in total, because the check
-- after it looks for a write policy *without* the date: with no write policy
-- at all it would find nothing wrong.

do $$
declare
  undated text;
begin
  if not (
    select c.relrowsecurity from pg_class c
    where c.oid = 'public.pet_illnesses'::regclass
  ) then
    raise exception 'row level security is switched off on pet_illnesses';
  end if;

  if not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'public.pet_illnesses'::regclass
      and not t.tgisinternal
      and t.tgfoid = 'public.force_created_by()'::regprocedure
      and (t.tgtype & 23) = 23
      and t.tgenabled in ('O', 'A')
  ) then
    raise exception 'created_by is still writable by hand on pet_illnesses';
  end if;

  if (
    select array_agg(p.cmd order by p.cmd) from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'pet_illnesses'
  ) is distinct from array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
    raise exception 'pet_illnesses should have four policies, one per command';
  end if;

  select string_agg(format('%s (%s)', p.policyname, lower(p.cmd)), ', ' order by p.cmd)
    into undated
  from pg_policies p
  where p.schemaname = 'public'
    and p.tablename = 'pet_illnesses'
    and p.cmd in ('INSERT', 'UPDATE')
    and coalesce(p.with_check, '') not like '%started_on%';

  if undated is not null then
    raise exception 'an illness can still be dated in the future by: %', undated;
  end if;
end;
$$;
