-- A meal plan starts today, and the tables now say so themselves.
--
-- `0016` gave a plan a start date «because the past must not be rewritten»,
-- and enforced it in one place: `save_meal_plan` refuses a `p_starts_on`
-- outside `current_date ± 1`. But the function is `security invoker` and the
-- tables grant `insert`, `update` and `delete` to `authenticated`, so the
-- rule held only for a caller polite enough to go through the function. An
-- owner or a tutor writing `pet_meal_plans` through the Data API with their
-- own session could date a plan a month back, edit an old one, or delete it —
-- and every day since without a mark would silently expect something else.
--
-- Found by the review that ran on the push of `0016` (21-12-2026). **The
-- reach was narrow and it is still a hole:** nobody outside the two roles
-- that already define the diet could do it, the app never does, and a mark
-- keeps its own copy of the ration. What it broke is the sentence `0016`
-- opens with.
--
-- **The rule goes into the policies, not into a trigger and not behind a
-- definer function.** Both alternatives were on the table:
--
--   - Revoking the writes and making `save_meal_plan` `security definer`
--     would make the function restate the role table by hand, which is what
--     `0016` chose not to do and `supabase/AGENTS.md` records why.
--   - A trigger would work, and it is where `0014` went wrong: a rule about
--     rows living apart from the policies that decide who may touch them.
--
-- A policy is already where «who may write this row» is answered, and «only
-- while it is at most a day old» is part of that answer.
--
-- **What the window does to each write:**
--
--   pet_meal_plans       insert  `starts_on` within a day of the server's date
--                        update  the row is inside the window before and after
--                        delete  the row is inside the window
--   pet_meal_plan_slots  insert, update, delete: its plan is inside the window
--
-- So a plan can be corrected, emptied or deleted the day it is made — which
-- is what the upsert in `save_meal_plan` does — and is fixed from the second
-- day on. **Taking a diet away stays what it was:** a new plan with no slots,
-- dated today. Nothing in the app deletes a plan.
--
-- **The day of slack is the same one, for the same reason:** «today» is the
-- household's local day and the server's date is UTC. `save_meal_plan` keeps
-- its own check, because it is the one that answers with a sentence
-- (`22023`, and a hint); a write that goes around it now gets `42501` for an
-- insert and touches no rows for an update or a delete, which is how RLS
-- refuses each.
--
-- **Reading is untouched**, and so are the marks: a day in the past can still
-- be answered for.
--
-- **`alter policy`, never `drop` + `create`** (`0009`): no instant without
-- protection, and pasting this file into the SQL editor twice writes the same
-- thing twice. The names stay, and now understate themselves by one clause.

-- ---------------------------------------------------------------------------
-- The plan
-- ---------------------------------------------------------------------------

alter policy "meal plans insertable by owners and tutors"
  on public.pet_meal_plans
  with check (
    public.pet_role(pet_id) in ('owner', 'tutor')
    and starts_on between current_date - 1 and current_date + 1
  );

alter policy "meal plans updatable by owners and tutors"
  on public.pet_meal_plans
  using (
    public.pet_role(pet_id) in ('owner', 'tutor')
    and starts_on between current_date - 1 and current_date + 1
  )
  with check (
    public.pet_role(pet_id) in ('owner', 'tutor')
    and starts_on between current_date - 1 and current_date + 1
  );

alter policy "meal plans deletable by owners and tutors"
  on public.pet_meal_plans
  using (
    public.pet_role(pet_id) in ('owner', 'tutor')
    and starts_on between current_date - 1 and current_date + 1
  );

-- ---------------------------------------------------------------------------
-- Its meals
-- ---------------------------------------------------------------------------
--
-- A slot still asks its plan (`0016`), and now asks it one thing more. Without
-- this half the plan's own row would be fixed and what it feeds would not: the
-- ration a day shows is the plan's grams over the number of slots.

alter policy "meal slots insertable by owners and tutors"
  on public.pet_meal_plan_slots
  with check (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id
        and public.pet_role(p.pet_id) in ('owner', 'tutor')
        and p.starts_on between current_date - 1 and current_date + 1
    )
  );

alter policy "meal slots updatable by owners and tutors"
  on public.pet_meal_plan_slots
  using (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id
        and public.pet_role(p.pet_id) in ('owner', 'tutor')
        and p.starts_on between current_date - 1 and current_date + 1
    )
  )
  with check (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id
        and public.pet_role(p.pet_id) in ('owner', 'tutor')
        and p.starts_on between current_date - 1 and current_date + 1
    )
  );

alter policy "meal slots deletable by owners and tutors"
  on public.pet_meal_plan_slots
  using (
    exists (
      select 1 from public.pet_meal_plans p
      where p.id = plan_id
        and public.pet_role(p.pet_id) in ('owner', 'tutor')
        and p.starts_on between current_date - 1 and current_date + 1
    )
  );

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- A fact about the schema: each of the six write policies names the start
-- date in every predicate it has. That a backdated plan is actually refused
-- is a fact about the API, and `e2e/sharing-policies.spec.ts` asserts it.

do $$
declare
  unbounded text;
begin
  select string_agg(
           format('%s (%s)', p.policyname, lower(p.cmd)),
           ', ' order by p.tablename, p.cmd
         )
    into unbounded
  from pg_policies p
  where p.schemaname = 'public'
    and p.tablename in ('pet_meal_plans', 'pet_meal_plan_slots')
    and p.cmd in ('INSERT', 'UPDATE', 'DELETE')
    and (
      (p.cmd in ('UPDATE', 'DELETE')
        and coalesce(p.qual, '') not like '%starts_on%')
      or (p.cmd in ('INSERT', 'UPDATE')
        and coalesce(p.with_check, '') not like '%starts_on%')
    );

  if unbounded is not null then
    raise exception 'a meal plan can still be written outside its start window by: %', unbounded;
  end if;

  if (
    select count(*) from pg_policies p
    where p.schemaname = 'public'
      and p.tablename in ('pet_meal_plans', 'pet_meal_plan_slots')
      and p.cmd in ('INSERT', 'UPDATE', 'DELETE')
  ) <> 6 then
    raise exception 'pet_meal_plans and pet_meal_plan_slots should have six write policies between them';
  end if;
end;
$$;
