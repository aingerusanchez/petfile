-- The meal plan, and a mark per meal of the day.
--
-- Until now a meal was a free row in `pet_events` somebody remembered to log,
-- and one day in four had a single one: nothing told a forgotten dinner from
-- a dog that did not eat. `docs/specs/2026-12-21-comidas-por-tomas-design.md`
-- is the decision: the household says once what the animal eats and when,
-- the diary shows each of those meals as a check, and «no ha comido» becomes
-- something a person states rather than something an empty log implies.
--
-- **Three tables, and why none of them is `pet_events`.**
--
--   pet_meal_plans       what it eats, from a day on. One row per change.
--   pet_meal_plan_slots  the meals of that plan: a name and an approximate
--                        hour, which only orders the meal within the day.
--   pet_meal_marks       one row per day and meal somebody has answered for.
--
-- `pet_events` holds things that happened at an hour, and `occurred_at`
-- admits no null. A meal that was not eaten happened at no hour, and the
-- household asked for meals to carry none at all: confirming both after
-- dinner would stamp breakfast with 22:40. Storing them there meant inventing
-- an anchor hour — one that could fall in the future, or on another day — and
-- exceptions in the four places every entry shares. It is the reason weights
-- and treatments have their own tables (`0006`).
--
-- **The plan has a start date because the past must not be rewritten.** The
-- exercise goal is not versioned and that was accepted (PRODUCT.md,
-- 10-09-2026); here it cannot be, because a plan without a date would change
-- what every past day expected. A day uses the plan with the latest
-- `starts_on` that is not after it. A plan with no slots is how a household
-- says «no plan from today»: the days after it expect nothing again.
--
-- **A mark copies the meal's name and its ration**, so a later plan does not
-- reword what was already confirmed, and so the search can find the food by
-- name. `slot` is the meal's position in the plan, not a foreign key: a plan
-- corrected the same day keeps the marks already made, by position.
--
-- **One mark per day and meal, and the second tap loses.** The unique index is
-- the whole mechanism: the phone that arrives late gets `23505`, reads it as
-- «somebody already answered» and re-reads the day. Not an upsert — the
-- second phone has a stale screen, and letting it win would let a bare «sí»
-- overwrite a «no ha comido» with its note.
--
-- **Who may do what** — the diary's own table from `0009`, extended:
--
--   table                 read       insert                  update / delete
--   --------------------  ---------  ----------------------  ---------------------------
--   pet_meal_plans        any role   owner, tutor            owner, tutor
--   pet_meal_plan_slots   any role   owner, tutor            owner, tutor
--   pet_meal_marks        any role   owner, tutor, sitter    owner, tutor; sitter only
--                                                            the ones they wrote
--
-- The plan is read by everybody because the diary needs it to draw the meals;
-- it is written by the two who write the ficha. The marks follow `pet_events`
-- line for line: whoever is minding the dog is the one feeding it.
--
-- Numbered `0016`. There is still no `0014` (`supabase/AGENTS.md`).

-- ---------------------------------------------------------------------------
-- The plan
-- ---------------------------------------------------------------------------

create table public.pet_meal_plans (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets (id) on delete cascade,
  -- The household's local day. A date and not an instant, for the reason
  -- `pet_weights.measured_on` is one.
  starts_on date not null,
  kind text not null check (kind in ('kibble', 'mixed', 'fresh')),
  -- What is in the bowl, as the household names it: «SP salmón», «FfJ pollo».
  -- Optional, because the grams are what the ration is computed from.
  kibble_name text check (kibble_name is null or length(kibble_name) between 1 and 60),
  -- Grams a day, shared out evenly among the plan's meals.
  kibble_grams integer check (kibble_grams is null or kibble_grams between 1 and 5000),
  fresh_name text check (fresh_name is null or length(fresh_name) between 1 and 60),
  fresh_grams integer check (fresh_grams is null or fresh_grams between 1 and 5000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Saving twice on one day is a correction, not two plans.
  unique (pet_id, starts_on),
  -- Each kind carries the components it names and no other.
  constraint pet_meal_plans_kind_matches check (
    (kind = 'kibble' and kibble_grams is not null
       and fresh_grams is null and fresh_name is null)
    or (kind = 'fresh' and fresh_grams is not null
       and kibble_grams is null and kibble_name is null)
    or (kind = 'mixed' and kibble_grams is not null and fresh_grams is not null)
  )
);

create table public.pet_meal_plan_slots (
  plan_id uuid not null references public.pet_meal_plans (id) on delete cascade,
  -- Order within the day, and what a mark points at.
  position smallint not null check (position between 1 and 4),
  name text not null check (length(btrim(name)) between 1 and 40),
  -- The house clock, with no zone: «towards ten» means ten wherever the dog is.
  eats_at time not null,
  primary key (plan_id, position)
);

-- ---------------------------------------------------------------------------
-- The marks
-- ---------------------------------------------------------------------------

create table public.pet_meal_marks (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets (id) on delete cascade,
  day date not null,
  slot smallint not null check (slot between 1 and 4),
  status text not null check (status in ('eaten', 'partial', 'skipped')),
  -- Copied from the plan at the moment of marking. See the header.
  slot_name text not null check (length(btrim(slot_name)) between 1 and 40),
  ration text check (ration is null or length(ration) <= 200),
  note text check (note is null or length(note) <= 2000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (pet_id, day, slot),
  -- «No ha comido» always says why. The sheet asks for it; this is the same
  -- rule for a client that does not.
  constraint pet_meal_marks_skipped_says_why check (
    status <> 'skipped' or btrim(coalesce(note, '')) <> ''
  )
);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.pet_meal_plans enable row level security;
alter table public.pet_meal_plan_slots enable row level security;
alter table public.pet_meal_marks enable row level security;

create policy "meal plans readable by anybody with access"
  on public.pet_meal_plans for select
  using (public.pet_role(pet_id) is not null);
create policy "meal plans insertable by owners and tutors"
  on public.pet_meal_plans for insert
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));
create policy "meal plans updatable by owners and tutors"
  on public.pet_meal_plans for update
  using (public.pet_role(pet_id) in ('owner', 'tutor'))
  with check (public.pet_role(pet_id) in ('owner', 'tutor'));
create policy "meal plans deletable by owners and tutors"
  on public.pet_meal_plans for delete
  using (public.pet_role(pet_id) in ('owner', 'tutor'));

-- **A slot has no `pet_id`, so it asks its plan.** The subquery is evaluated
-- as the caller and meets `pet_meal_plans`'s own policy, and that is the safe
-- direction (`0013`): a plan the caller cannot see denies.
create policy "meal slots readable by anybody with access"
  on public.pet_meal_plan_slots for select
  using (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id and public.pet_role(p.pet_id) is not null
    )
  );
create policy "meal slots insertable by owners and tutors"
  on public.pet_meal_plan_slots for insert
  with check (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id and public.pet_role(p.pet_id) in ('owner', 'tutor')
    )
  );
create policy "meal slots updatable by owners and tutors"
  on public.pet_meal_plan_slots for update
  using (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id and public.pet_role(p.pet_id) in ('owner', 'tutor')
    )
  )
  with check (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id and public.pet_role(p.pet_id) in ('owner', 'tutor')
    )
  );
create policy "meal slots deletable by owners and tutors"
  on public.pet_meal_plan_slots for delete
  using (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id and public.pet_role(p.pet_id) in ('owner', 'tutor')
    )
  );

-- `pet_events`'s four, from `0009`, word for word.
create policy "meal marks readable by anybody with access"
  on public.pet_meal_marks for select
  using (public.pet_role(pet_id) is not null);
create policy "meal marks insertable by those who write the diary"
  on public.pet_meal_marks for insert
  with check (public.pet_role(pet_id) in ('owner', 'tutor', 'sitter'));
create policy "meal marks updatable by tutors, and by their sitter author"
  on public.pet_meal_marks for update
  using (
    public.pet_role(pet_id) in ('owner', 'tutor')
    or (public.pet_role(pet_id) = 'sitter' and created_by = auth.uid())
  )
  with check (
    public.pet_role(pet_id) in ('owner', 'tutor')
    or (public.pet_role(pet_id) = 'sitter' and created_by = auth.uid())
  );
create policy "meal marks deletable by tutors, and by their sitter author"
  on public.pet_meal_marks for delete
  using (
    public.pet_role(pet_id) in ('owner', 'tutor')
    or (public.pet_role(pet_id) = 'sitter' and created_by = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Authorship
-- ---------------------------------------------------------------------------
--
-- `0010`'s trigger: the author is observed on insert and preserved on update,
-- which is what the sitter half of the two policies above rests on.

create trigger pet_meal_plans_force_created_by
  before insert or update on public.pet_meal_plans
  for each row execute function public.force_created_by();

create trigger pet_meal_marks_force_created_by
  before insert or update on public.pet_meal_marks
  for each row execute function public.force_created_by();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
--
-- Revoke first, then grant explicitly, for the reason `0001` records.

revoke all
  on public.pet_meal_plans, public.pet_meal_plan_slots, public.pet_meal_marks
  from anon, authenticated;

grant select, insert, update, delete
  on public.pet_meal_plans, public.pet_meal_plan_slots, public.pet_meal_marks
  to authenticated;

-- ---------------------------------------------------------------------------
-- Saving a plan
-- ---------------------------------------------------------------------------
--
-- A plan and its meals land together or not at all, which two requests from
-- the app cannot promise.
--
-- **`security invoker`, so the policies above still decide.** Nothing here
-- needs to see past RLS, and a definer function on these tables would be the
-- one place where the role table is restated by hand (`supabase/AGENTS.md`,
-- on the trigger that was `0014`).
--
-- **The day comes from the phone and is checked here.** «Today» is the
-- household's local day and the server's clock is UTC, so the date is an
-- argument — and an argument is a thing a client can lie in. A plan dated a
-- month ago would change what every day since expected, which is the one
-- thing a start date exists to prevent. One day either side of the server's
-- own date covers every time zone and nothing else.

create or replace function public.save_meal_plan(
  p_pet_id uuid,
  p_starts_on date,
  p_kind text,
  p_kibble_name text,
  p_kibble_grams integer,
  p_fresh_name text,
  p_fresh_grams integer,
  p_slots jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan uuid;
  v_slots jsonb := coalesce(p_slots, '[]'::jsonb);
begin
  if p_pet_id is null or p_starts_on is null then
    raise exception 'save_meal_plan needs a pet and a day'
      using errcode = '22023';
  end if;

  if p_starts_on not between current_date - 1 and current_date + 1 then
    raise exception 'a meal plan starts today, not on %', p_starts_on
      using errcode = '22023',
            hint = 'starts_on must be within one day of the server''s date. A plan dated in the past would change what the days since expected.';
  end if;

  if jsonb_typeof(v_slots) <> 'array' or jsonb_array_length(v_slots) > 4 then
    raise exception 'a meal plan takes an array of at most four slots'
      using errcode = '22023';
  end if;

  insert into public.pet_meal_plans (
    pet_id, starts_on, kind,
    kibble_name, kibble_grams, fresh_name, fresh_grams
  )
  values (
    p_pet_id, p_starts_on, p_kind,
    nullif(btrim(p_kibble_name), ''), p_kibble_grams,
    nullif(btrim(p_fresh_name), ''), p_fresh_grams
  )
  on conflict (pet_id, starts_on) do update
    set kind = excluded.kind,
        kibble_name = excluded.kibble_name,
        kibble_grams = excluded.kibble_grams,
        fresh_name = excluded.fresh_name,
        fresh_grams = excluded.fresh_grams
  returning id into v_plan;

  delete from public.pet_meal_plan_slots where plan_id = v_plan;

  insert into public.pet_meal_plan_slots (plan_id, position, name, eats_at)
  select
    v_plan,
    s.ordinality,
    btrim(s.value ->> 'name'),
    (s.value ->> 'at')::time
  from jsonb_array_elements(v_slots) with ordinality as s (value, ordinality);

  return v_plan;
end;
$$;

comment on function public.save_meal_plan(
  uuid, date, text, text, integer, text, integer, jsonb
) is
  'Writes a pet''s meal plan for a day and replaces its slots, in one transaction. Security invoker: the policies on pet_meal_plans and pet_meal_plan_slots decide who may. Written in 0016_meal_plans.sql, which explains why the start date is an argument and why it is checked.';

revoke execute on function public.save_meal_plan(
  uuid, date, text, text, integer, text, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.save_meal_plan(
  uuid, date, text, text, integer, text, integer, jsonb
) to authenticated;

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- Facts about the schema only. That a stranger cannot read a plan is a fact
-- about the API, and `e2e/sharing-policies.spec.ts` is what asserts it.

do $$
declare
  unprotected text;
  unguarded text;
  fn oid := to_regprocedure(
    'public.save_meal_plan(uuid, date, text, text, integer, text, integer, jsonb)'
  );
begin
  select string_agg(c.relname, ', ' order by c.relname)
    into unprotected
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relname in (
      'pet_meal_plans', 'pet_meal_plan_slots', 'pet_meal_marks'
    )
    and not c.relrowsecurity;

  if unprotected is not null then
    raise exception 'row level security is switched off on: %', unprotected;
  end if;

  select string_agg(wanted.relname, ', ' order by wanted.relname)
    into unguarded
  from (values ('pet_meal_plans'), ('pet_meal_marks')) as wanted (relname)
  where not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    where c.relnamespace = 'public'::regnamespace
      and c.relname = wanted.relname
      and not t.tgisinternal
      and t.tgfoid = 'public.force_created_by()'::regprocedure
      and (t.tgtype & 23) = 23
      and t.tgenabled in ('O', 'A')
  );

  if unguarded is not null then
    raise exception 'created_by is still writable by hand on: %', unguarded;
  end if;

  if fn is null then
    raise exception 'public.save_meal_plan is missing';
  end if;
  if (select prosecdef from pg_proc where oid = fn) then
    raise exception 'public.save_meal_plan must be security invoker';
  end if;
  if has_function_privilege('anon', fn, 'execute') then
    raise exception 'anon can execute public.save_meal_plan';
  end if;
  if not has_function_privilege('authenticated', fn, 'execute') then
    raise exception 'authenticated cannot execute public.save_meal_plan';
  end if;
end;
$$;
