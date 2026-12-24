-- How a course ends, where it starts, and what the vet said about giving it.
--
-- The first real course written into `0019` was «2 pastillas, 1/4 cada 8 h»:
-- eight doses that begin in the middle of a day. A course could only say
-- «N days» or «until somebody ends it», so eight doses had no way to be
-- written, and the doses of that first morning stood as «sin confirmar»
-- although nobody was ever meant to give them. The decision is in
-- `docs/specs/2026-12-22-tomas-de-medicacion-design.md`, «Enmienda del
-- 24-12-2026».
--
--   note         how to give it: «con la comida, 4 h después de la pastilla».
--   total_doses  the course is over once this many have been given.
--   first_slot   the dose the first day begins with.
--   last_slot    the dose the last day ends with.
--
-- **A course has one end: a day, a number of doses, or neither.** Both at once
-- would leave two answers to «is there another one today?», so the table
-- refuses it. Ending a counted course by hand turns it into a dated one.
--
-- **The count is of doses given, not of doses planned.** Two pills are eight
-- quarters whatever was forgotten on the way, so a missed dose moves the end.
-- That is worked out by reading `pet_events`, and nothing here stores it: the
-- last dose may be marked by a sitter, who may not write this table.
--
-- **`first_slot` and `last_slot` are positions, as `pet_events.dose_slot` is.**
-- The app compares the hours those positions hold. One that names a gap says
-- nothing, and the whole day counts: a check against `times` would refuse
-- taking away an hour, for no harm it prevents.
--
-- **Policies, trigger and grants do not change.** `0019`'s cover the whole
-- row, and none of these columns decides who may do what. The rules that must
-- hold are constraints, so they hold for a client that is not the app too.
--
-- **Every row there is stays valid:** the four columns admit null, and null is
-- what a course meant until today.
--
-- **This file runs once**, as `0019`. Numbered `0021`: `0020` belongs to
-- another branch and neither depends on the other, so either may run first.
-- There is still no `0014` (`supabase/AGENTS.md`).

alter table public.pet_illness_medicines
  add column note text
    constraint pet_illness_medicines_note_check
    check (note is null or (btrim(note) <> '' and char_length(note) <= 500)),
  add column total_doses smallint
    constraint pet_illness_medicines_total_doses_check
    check (total_doses between 1 and 999),
  add column first_slot smallint
    constraint pet_illness_medicines_first_slot_check
    check (first_slot between 1 and 4),
  add column last_slot smallint
    constraint pet_illness_medicines_last_slot_check
    check (last_slot between 1 and 4),
  add constraint pet_illness_medicines_one_end
    check (total_doses is null or ends_on is null),
  -- The last dose of no day in particular means nothing.
  add constraint pet_illness_medicines_last_slot_has_day
    check (last_slot is null or ends_on is not null);

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------

do $$
declare
  missing text;
begin
  select string_agg(wanted.conname, ', ' order by wanted.conname)
    into missing
  from (values
    ('pet_illness_medicines_note_check'),
    ('pet_illness_medicines_total_doses_check'),
    ('pet_illness_medicines_first_slot_check'),
    ('pet_illness_medicines_last_slot_check'),
    ('pet_illness_medicines_one_end'),
    ('pet_illness_medicines_last_slot_has_day')
  ) as wanted(conname)
  where not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.pet_illness_medicines'::regclass
      and c.conname = wanted.conname
  );

  if missing is not null then
    raise exception 'pet_illness_medicines is missing: %', missing;
  end if;

  if not (
    select c.relrowsecurity from pg_class c
    where c.oid = 'public.pet_illness_medicines'::regclass
  ) then
    raise exception
      'row level security is switched off on pet_illness_medicines';
  end if;
end;
$$;
