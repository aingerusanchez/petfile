-- AVISO: si vuelves a pegar este fichero, pega 0020 y 0022 después.
--
-- `0020_closed_account_authors.sql` replaces `force_created_by()`. The version
-- below also undoes the foreign key's `on delete set null`, so an entry goes
-- on naming an account that was closed; rerunning this file on its own brings
-- that back.
--
-- Quién apuntó una entrada deja de ser un dato que se pueda declarar.
--
-- `created_by` has been on `pet_events`, `pet_weights` and `pet_treatments`
-- since `0006`, and exactly one thing has been protecting it: a column
-- default. **A default is what happens when nobody says otherwise, and saying
-- otherwise is free.** `insert … (created_by) values ('<somebody else>')` is a
-- legal statement for everybody who may insert at all, and `update … set
-- created_by = …` is a legal statement for everybody who may update.
--
-- **The window is open right now rather than hypothetically.** `0009` issued
-- the two `grant execute` lines, so an access can be handed out today: the
-- weekend sitter who writes the diary can sign their entries with the tutor's
-- name, and the second tutor can take the sitter's name off one. §8 of
-- `docs/specs/2026-10-26-compartir-la-ficha-design.md` is about exactly that —
-- «hoy la columna tiene un valor por defecto pero nada la protege, así que con
-- el reparto puesto pasa a ser una columna de seguridad» — and this file is
-- the half of §8 that is not a screen.
--
-- One function and three `before insert or update` triggers. No policy
-- changes, no column changes, no grants.
--
-- ---------------------------------------------------------------------------
-- Por qué un disparador y no una política
-- ---------------------------------------------------------------------------
--
-- §8 ends with «Se fija en la política», and that sentence cannot be carried
-- out. A policy decides whether a statement may run; it does not edit what the
-- statement writes. So the policy version of this rule is `with check
-- (created_by = auth.uid())`, and it is right about one half and wrong about
-- the other:
--
--   * **On insert it is right, and the trigger subsumes it.** The clause would
--     refuse an insert that declares somebody else's author; the trigger
--     overwrites the declaration instead, which reaches the same stored row
--     and does it without turning a hostile field into an error the app has to
--     explain.
--
--   * **On update it is wrong twice.** A `with check` sees only the row as it
--     *would be* — `old` is not in scope anywhere in a policy expression — so
--     it cannot express "this column did not change", which is the actual
--     rule. And what it *can* express, `created_by = auth.uid()`, forbids §10:
--     a tutor correcting a sitter's typo would have to put their own name on
--     the entry to be allowed to save it, which is the one thing §8 exists to
--     stop. The spec asks for both and a policy can hold at most one of them.
--
-- **An automated security review of `0009` suggested precisely that `with
-- check`, and this paragraph is here because the next reviewer will suggest it
-- again.** It is a good reading of the insert and a wrong reading of the
-- update, and the second mistake is the expensive one: it looks like a
-- tightening and it breaks a feature of the spec.
--
-- **The trigger does not make `0009`'s `created_by = auth.uid()` predicates
-- redundant.** Those decide *who may touch the row* — §10's "a sitter corrects
-- what they wrote" — and this file decides *what is stored in the column*. Two
-- questions, two mechanisms, and neither one answers the other.
--
-- ---------------------------------------------------------------------------
-- Cómo se ordena esto con las políticas de 0009
-- ---------------------------------------------------------------------------
--
-- **A `before` row trigger runs before the RLS `with check`, and after the
-- RLS `using`.** That order is what makes the three paragraphs below true, so
-- it is worth stating plainly: on an update Postgres filters the scan with
-- `using` against the row *as it stands*, then fires this trigger, then
-- evaluates `with check` against the tuple the trigger produced. On an insert
-- there is no `using`, and `with check` likewise sees the trigger's output.
--
--   * **A sitter editing their own entry stays able to.** `using` passed
--     because `old.created_by = auth.uid()`; the trigger writes
--     `new.created_by := old.created_by`; so the sitter branch of the `with
--     check` holds by construction. The trigger cannot lock somebody out of
--     an entry they just passed the `using` clause of.
--
--   * **A sitter who also declares another author on that edit now succeeds
--     quietly where they used to get `42501`.** The `with check` saw the
--     declared value before; it sees the restored one now. That is not a
--     loosening: nothing moved that they could not already move, and the only
--     thing they lost is the ability to break their own entry, which `0009`'s
--     header calls self-harm rather than escalation.
--
--   * **A sitter cannot reach somebody else's entry to claim it.** That is
--     `0009`'s `using`, upstream of every trigger, and it is still the whole
--     of that answer. The row is filtered out, no trigger fires, and nothing
--     is written.
--
-- **`insert … on conflict do update` fires both branches in the right order**,
-- which matters because `lib/weights.ts` upserts on `(pet_id, measured_on)`:
-- the proposed tuple goes through the insert branch, the conflict then routes
-- it through the update branch with `old` being the row already there, and the
-- stored author is the person who first weighed him. That was already the
-- behaviour — PostgREST does not put `created_by` in the `set` list — and it
-- is now the behaviour on purpose.
--
-- **Nothing in `app/`, `components/` or `lib/` sends this column**, on insert
-- or on update, so no screen changes and no test of the app's own calls
-- changes. The only writers that ever named it are a hostile request and the
-- e2e specs that impersonate one.
--
-- ---------------------------------------------------------------------------
-- Las dos nulidades, que son las dos cosas fáciles de hacer mal aquí
-- ---------------------------------------------------------------------------
--
-- **A row whose `created_by` is already null stays null.** The column is
-- `on delete set null` so that closing an account does not take the animal's
-- history with it, which leaves entries with no author at all. On update the
-- trigger copies `old` to `new`, nulls included, and that is deliberate in
-- both directions:
--
--   * Writing `auth.uid()` into the null instead would mean the first tutor to
--     fix a typo on an orphaned entry silently becomes its author — §8 saying
--     something that is not true, which is worse than §8 saying nothing.
--   * And it keeps `0009`'s reasoning intact: `created_by = auth.uid()` is
--     null on such a row, a null predicate denies, so an orphaned entry is a
--     tutor's to correct and no sitter's. An orphan that could be adopted by
--     editing it would be a sitter's way into a row the policy refuses them.
--
-- **A caller with no `auth.uid()` writes a null author, and is not exempted.**
-- `service_role`, `postgres` and the SQL editor have no JWT, so the insert
-- branch stores null — which is exactly what `default auth.uid()` already
-- stored for those callers, so nothing regresses. The branch is *not*
-- conditioned on `auth.uid() is not null`: "leave the declared value alone
-- when I cannot tell who you are" is a branch that can be reached, and a
-- column that is undeclarable except along one path is a declarable column.
-- A genuine import or backfill therefore has to say so out loud —
-- `alter table public.pet_events disable trigger pet_events_force_created_by`,
-- run, re-enable — which is a sentence somebody chooses to type rather than
-- a hole somebody finds.
--
-- ---------------------------------------------------------------------------
-- Rerun, privilegios, y lo que no lleva
-- ---------------------------------------------------------------------------
--
-- **`create or replace trigger`, not `drop` + `create`**, for `0002`'s reason
-- and `0009`'s: there is no instant at which the table stands unprotected, and
-- the file is idempotent for free — which is how this project delivers a
-- correction, by pasting the file into the Supabase SQL editor again. It needs
-- Postgres 14 or newer. On anything older the statement is a syntax error,
-- which is loud and fixable by dropping the three triggers by name first;
-- a silent half-application is the failure this file is not allowed to have.
--
-- **`force_created_by()` is not `security definer`, and it needs nothing
-- granted to anybody.** It reads `auth.uid()` and assigns a field: no table is
-- touched, so there is no privilege for a definer context to supply. Postgres
-- checks `execute` on a trigger function when the trigger is *created*, not
-- when it fires, so the house habit of `revoke execute … from public, anon,
-- authenticated` would be invisible on the happy path and would be a change
-- this branch cannot verify — there is no local database here, and the cost of
-- being wrong is every insert on three tables. It buys nothing either: plpgsql
-- refuses a direct call to a `returns trigger` function on its own, and
-- PostgREST does not expose one. So the default grant stays, deliberately and
-- not by oversight.
--
-- **No `updated_at` here.** Touching the row's clock from a trigger is a
-- second, unrelated change to the same three tables, and the app already sets
-- it on the one update path that has one.

-- ---------------------------------------------------------------------------
-- La función
-- ---------------------------------------------------------------------------
--
-- `tg_op` is branched on explicitly, and the third branch is unreachable and
-- loud on purpose: wiring this onto a `delete` would make `new` unassigned,
-- and a trigger that quietly does nothing is the exact failure this file is
-- about. It raises rather than returning `new` untouched.
create or replace function public.force_created_by()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- The author is observed, never declared. A caller with no session
    -- stores a null author; see the header.
    new.created_by := auth.uid();
  elsif tg_op = 'UPDATE' then
    -- Including when it is null: an orphaned entry stays orphaned.
    new.created_by := old.created_by;
  else
    raise exception
      'force_created_by() fired on % and only knows INSERT and UPDATE', tg_op
      using errcode = '0A000',
            hint = 'This trigger must be declared BEFORE INSERT OR UPDATE FOR EACH ROW. On any other event it would have no row to pin and would silently do nothing.';
  end if;

  return new;
end;
$$;

comment on function public.force_created_by() is
  'Pins created_by to the caller on insert and to its previous value on update, for pet_events, pet_weights and pet_treatments. Written in 0010_authorship.sql, which explains why this is a trigger and not the with check that §8 of the sharing spec asks for: a policy expression cannot see the previous row, so it cannot require that a column is unchanged, and the version it can express would stop a tutor correcting a sitter''s entry without taking the sitter''s name off it.';

-- ---------------------------------------------------------------------------
-- Los tres disparadores
-- ---------------------------------------------------------------------------
--
-- Three identical statements rather than anything cleverer: there is no
-- "create this trigger on each of these tables" in Postgres that is not a
-- `do` block building strings, and three lines that say what they do beat a
-- loop that has to be read twice.
--
-- `before`, because an `after` trigger cannot change the row — it would see
-- the declared author and be able to do nothing about it but raise.

create or replace trigger pet_events_force_created_by
  before insert or update on public.pet_events
  for each row execute function public.force_created_by();

create or replace trigger pet_weights_force_created_by
  before insert or update on public.pet_weights
  for each row execute function public.force_created_by();

create or replace trigger pet_treatments_force_created_by
  before insert or update on public.pet_treatments
  for each row execute function public.force_created_by();

-- ---------------------------------------------------------------------------
-- La comprobación
-- ---------------------------------------------------------------------------
--
-- **It asks what the three statements above cannot answer for themselves.** A
-- `create or replace trigger` that ran says a trigger of that name exists; it
-- says nothing about the other two if the paste was partial, nothing about a
-- trigger of the same name left over from a hand-written version that fires on
-- `insert` alone, and nothing about one that has been switched off with
-- `alter table … disable trigger` — which this file's own header hands
-- somebody as the way to do an import, so it is a state that can genuinely be
-- left behind. **A disabled trigger is listed in `pg_trigger` and fires for
-- nobody**, which is the same shape as `0009`'s second query: the text being
-- right is a different sentence from anybody listening.
--
-- The firing conditions are a bitmask in `pg_trigger.tgtype`, stable since 9.x:
-- row = 1, before = 2, insert = 4, delete = 8, update = 16. So a
-- `before insert or update … for each row` trigger is 1 + 2 + 4 + 16 = 23, and
-- `(tgtype & 23) = 23` is "at least those four", which passes a trigger that
-- also covers `delete` and fails every weakening of the four that matter.
--
-- `tgfoid` is checked too, so a trigger carrying the right name into some
-- other function is not mistaken for this one. `tgisinternal` excludes the
-- triggers Postgres creates for foreign keys, which these tables have three of.
--
-- **Every way of being unsure lands on the raise**, which is the one property
-- a check like this has to have: the join is a `left join` so a table that is
-- not there at all is reported rather than skipped, and a null `tgenabled` or
-- `tgisinternal` excludes that trigger from the `exists` rather than
-- satisfying it. There is no path through this block that stays quiet because
-- it could not tell.
do $$
declare
  unguarded text;
begin
  select string_agg(format('public.%s', wanted.relname), ', '
                    order by wanted.relname)
    into unguarded
  from (values ('pet_events'), ('pet_weights'), ('pet_treatments'))
         as wanted(relname)
  left join pg_class c
    on c.relname = wanted.relname
   and c.relnamespace = 'public'::regnamespace
  where c.oid is null
     or not exists (
          select 1
          from pg_trigger t
          where t.tgrelid = c.oid
            and not t.tgisinternal
            and t.tgfoid = 'public.force_created_by()'::regprocedure
            and (t.tgtype & 23) = 23
            and t.tgenabled in ('O', 'A')
        );

  if unguarded is not null then
    raise exception
      'created_by is still writable by hand on: %', unguarded
      using hint = 'Each of pet_events, pet_weights and pet_treatments needs an enabled BEFORE INSERT OR UPDATE FOR EACH ROW trigger running public.force_created_by(). Rerun this whole file; if a trigger is listed but disabled, alter table <name> enable trigger <trigger> first. Until then an insert on the table named above may declare any author and an update may rewrite one, which §8 of the sharing spec calls a security column now that 0009 has made access grantable.';
  end if;
end;
$$;
