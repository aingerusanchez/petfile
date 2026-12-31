# Supabase and Google OAuth setup

Performed once, by a human. No value below is ever committed or shared with an agent.

> This repo also has a pre-commit guard against committing secrets
> (`.githooks/pre-commit`). Running `pnpm install` wires it up automatically via the
> `prepare` script; if it ever doesn't fire, run `git config core.hooksPath .githooks`
> yourself to re-enable it.

## 1. Supabase project

1. Create a project at https://supabase.com (free tier is enough for v0).
2. Project Settings → API: copy the **Project URL** and the **Publishable key**
   (`sb_publishable_...`). Older projects show this as the **`anon` public** key
   (a JWT starting `eyJ...`) instead — either works the same way.
3. `cp .env.example .env` and fill both values.

> The publishable/anon key is not a secret — it ships inside the app bundle by design.
> Your data is protected by the RLS policies in `supabase/migrations/`, not by hiding
> this key. The **Secret key** (`sb_secret_...`, or **`service_role`** on older
> projects) on that same page _is_ secret: it bypasses RLS. Never put it in `.env`, in
> the repo, or in a chat with an agent.

## 2. Google Cloud OAuth credentials

1. Go to https://console.cloud.google.com → create a project (e.g. "Petfile").
2. APIs & Services → OAuth consent screen: External, app name "Petfile", add your own
   email as a test user.
3. APIs & Services → Credentials → Create credentials → OAuth client ID. Create a
   **Web application** client:
   - Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Copy the **Client ID** and **Client secret**.

   That one **Web** client is the only one the app needs, native builds included:
   `lib/auth.tsx` opens a browser and returns through the `petfile://auth/callback`
   scheme, with Supabase doing the token exchange, so no iOS or Android client exists
   to create (they would be bound to a native Google Sign-In the app never calls).

## 3. Connect Google to Supabase

1. Supabase → Authentication → Providers → Google → enable.
2. Paste the **Web** client ID and client secret from step 2.3.
   The client secret lives here and nowhere else — Supabase performs the token exchange
   server-side, so the secret never reaches the app or the repo.
3. Authentication → URL Configuration → Redirect URLs, add:
   - `petfile://auth/callback` (native)
   - `http://localhost:8081` (web dev)

## 4. Apply the database migrations

Paste each file in `supabase/migrations/` into the SQL Editor in order, oldest first
(or run `pnpm dlx supabase db push` with the CLI linked to the project).

If your project was set up before `0002_harden_update_policies.sql` existed, apply
that file too — it adds the missing `WITH CHECK` clauses to the two UPDATE policies
and is safe to run against a database that already has `0001` applied.

`0005_pet_photos_bucket.sql` is the first of the five migrations that touch Storage
(`0005`, `0009`, `0011`, `0012` and `0013`).
(It is not the first to leave the `public` schema: `0001` puts a trigger on
`auth.users` and `0008` reads that table. Storage is the part that has a dashboard
somebody might expect to configure.) It creates a **private** `pet-photos` bucket
and four policies on `storage.objects`. Nothing else has to be configured in the Storage dashboard —
the SQL is the whole setup — and the bucket staying private is load-bearing:
`pets.photo_url` holds an object path, and the app signs a short-lived URL to read
it. If you would rather check it landed, Storage → Buckets should list
`pet-photos` with "Public" off. The next is `0009` below, which rewrites those
same four policies; it needs nothing from that dashboard either.

### `0007`–`0010`: sharing, and why the order is not a formality

The four sharing migrations are written to be applied **one at a time against a
live project**, and each one's header says what it is allowed to change. The
property they are built around is that **at no point between them does anybody
gain a permission over the dog's data that they did not already have**, so a
half-applied set is safe. There is exactly one loosening in the four, and it is
declared rather than discovered: `0008` widens the `pet_owners` read policy from
"your own row" to "every row of a pet you can reach", so a member can list who
else the ficha is shared with. Knowing who shares the dog is not a privilege;
handing the dog out is, and that stays with the account that opened it.

- `0007_sharing_roles.sql` — the four roles (`owner`, `tutor`, `sitter`,
  `relative`), `expires_at`, and `pet_role()`. It rewrites the existing `member`
  rows to `tutor`. Nothing reads the new column yet.
- `0008_sharing_grants.sql` — `grant_pet_access` and `revoke_pet_access`. It
  creates both and then **grants them to nobody**, on purpose: the policies still
  only ask whether a membership row exists, so a `relative` granted here would be
  a full tutor until `0009` lands.
- `0009_role_aware_policies.sql` — the nineteen policies start asking which role,
  and this is also the file that issues the two `grant execute` lines `0008`
  withheld. Applying `0008` without `0009` leaves the feature switched off, which
  is the intended resting place; applying `0009` is what switches it on.
- `0010_authorship.sql` — three triggers pinning `created_by`, so the author of a
  diary entry cannot be declared or moved once sharing can hand out write access.
  **If you ever paste it again, paste `0020_closed_account_authors.sql` and then
  `0022_past_walkers.sql` after it**: both replace the function, and `0022` has to
  be the last one standing. Without it, whoever may edit a walk can erase the name
  of a closed account from it. The same goes for pasting `0015` or `0020` again.

Three of the four (`0007`, `0009`, `0010`) carry a `do $$ … $$` block that reads
the catalog back and raises if what it finds is not what the file wrote, so a
paste that did not do what it says tells you rather than looking fine. All four
are written to be rerun — the headers say where that cost something — and the SQL
editor sends each paste as one implicit transaction, so there is no half-applied
file to reason about: a statement that raises takes the ones above it back with
it. The evidence is the editor's own refusal of `CREATE INDEX CONCURRENTLY`,
which Postgres cannot run inside a transaction block. This is the project's
settled position, and the migration headers that used to hedge about it now say
so too.

### `0011`–`0012`: the photo of a ficha that was deleted

- `0011_orphaned_photos.sql` — the same branch on the `pet-photos` SELECT and
  DELETE policies, so that an object whose first path segment is no pet's id
  can be found and removed, plus the `security definer` function that answers
  that question from outside RLS. **Both policies are needed**: the Storage API
  has to find an object before it can delete it, so with the branch on DELETE
  alone the removal comes back empty and no error is raised anywhere.
- `0012_private_orphan_check.sql` — the same function, moved to a `private`
  schema PostgREST does not serve, and both policies pointed at it there. In
  `public` and granted to `authenticated` it was published as an RPC, so any
  signed-in account could ask it about a pet id and read `false` as «that
  ficha exists». Revoking the grant is not the fix — a policy expression runs
  as the querying user, so without `execute` every read of every pet photo
  fails rather than denies. It also adds `orphaned_photos_installed()`, which
  takes no argument and exists so the e2e suite can tell a missing migration
  from a broken one without reopening the oracle it replaced.

**Order matters between these two, and only in one direction.** `0012` needs
nothing from `0011`: on a database that went straight from `0009` to it, the
policies get the branch and its `drop` is a no-op. What is not safe is pasting
`0011` _after_ `0012` — it recreates the function in `public`, grants it, and
points both policies back at it. `0011` carries a notice at the top saying so.
If both are ever pasted, `0012` goes last.

**And one thing neither file can check.** Dashboard → API Settings → Exposed
schemas must not list `private`. It does not by default and nothing here adds
it, but a `private` added there republishes the moved function and undoes
`0012` without changing a single object in the catalog — so no `do $$` block
can see it. `e2e/sharing-policies.spec.ts`'s «la función que decide no está
publicada en la API» is the check, and it runs from outside against the real
API.

It is a consequence of `0009` rather than a fifth part of sharing. Deleting the
ficha and deleting its photo stopped being the same permission, so the screen
does the row first and the photo after — and `pet_owners` cascades with the
row, which left nobody able to remove the object at all. Read the file's header
before changing any of it; in particular, the inline `not exists` it looks like
it should have been is a privilege escalation, and the `after delete` trigger on
`storage.objects` that suggests itself is rejected by Supabase by default and
would make `delete from pets` fail outright.

**Counting what the gap left behind.** Between the day the order was inverted
and the day `0011` is applied, every deleted ficha left its photo in the bucket.
This lists them — it reads only, and the SQL editor bypasses RLS so the answer
is the whole truth:

```sql
select o.name, o.created_at, (o.metadata ->> 'size')::bigint as bytes
from storage.objects o
where o.bucket_id = 'pet-photos'
  and not exists (
    select 1 from public.pets p
    where p.id::text = (storage.foldername(o.name))[1]
  )
order by o.created_at;
```

**Do not delete them with SQL.** `delete from storage.objects` removes the row
and leaves the bytes in S3, which is the documented way to turn a findable
orphan into an unfindable one, and Supabase rejects it by default anyway. With
`0011` applied those paths are removable through the Storage API by any
signed-in account, so a short script using `supabase.storage.from('pet-photos')
.remove([...])` with the names above is the way to collect them.

**Run that query and collect what it finds _before_ applying
`0013_photo_collectors.sql`, because afterwards nobody can.** That file
narrows the branch from «any signed-in account» to «whoever was in the
household when the ficha was deleted», and it learns who that was from a
trigger that only fires from then on. An orphan that predates it has no
claim recorded and cannot get one — the membership that would have filled it
cascaded away when the ficha was deleted and nothing anywhere kept it — so
from that point it is reachable by `service_role` alone. The count was zero
when `0013` was written; if it is not zero on your project, sweep first.

## 5. Create the end-to-end test accounts

Playwright cannot drive Google's consent screen, so the test suite signs in with
dedicated password accounts that exist only for testing.

1. Supabase → Authentication → Users → Add user → Create new user, twice.
   - `loki@e2e.com` and `thor@e2e.com`, any strong password each, "Auto Confirm
     User" checked on both.
2. Add to `.env`:

   ```
   E2E_EMAIL=loki@e2e.com
   E2E_PASSWORD=<the password you chose>
   E2E_EMAIL_2=thor@e2e.com
   E2E_PASSWORD_2=<the other password>
   E2E_GUEST_EMAIL=odin@e2e.com
   E2E_GUEST_PASSWORD=<a third password>
   E2E_GUEST_EMAIL_2=freya@e2e.com
   E2E_GUEST_PASSWORD_2=<a fourth password>
   ```

These accounts are separate from your real Google-backed account, so nothing you record
in normal use is tied to them.

### Why there are two, and then two more

The second pair are **guests**: the account a sharing test invites, one per
worker. Everything `compartir la ficha` describes happens between two people,
so proving that a sitter _cannot_ write the health history needs a second
signed-in user. A guest is never a worker's own account — that worker's reset
would delete the seed out from under the test — and the role is chosen per
test by `grant_pet_access` rather than fixed to the account, so one guest
covers all four roles and can change role mid-test. Leave them empty and the
whole suite runs except the sharing specs, which skip and say why.

The suite deletes every pet its account owns between tests, and `onboarding.spec.ts`
needs its account to have no pets at all — both server-side, so no browser-context
isolation reaches them. Running workers in parallel therefore needs one account each,
and the worker count is capped at the accounts `.env` carries.

**The default is the lowest of three ceilings**: one worker per account, one worker
per two logical processors, and a fixed cap — the highest count the suite is known to
survive. Every run prints one line naming the number and both ceilings. Only the first
account filled in is fine: the run drops to one worker and says so in that same line.
What is refused outright is an explicit `E2E_WORKERS` higher than the number of
accounts — two workers sharing one account would race the delete in silence. The cap,
the timings and the flakes measured at each worker count are in
[`e2e/AGENTS.md`](../e2e/AGENTS.md), which is kept current; they are deliberately not
copied here.

The addresses are an exact allow-list in `e2e/accounts.ts`: a third account has to be
named there too, deliberately, because that list is the only thing between a mistyped
`.env` and a real user's records.

### In CI

Two things that are easy to get wrong in a pipeline, neither of them caused by the
worker count but both made sharper by it:

- **Runs must not overlap.** Two pipelines running the suite at once share these same
  accounts, and each one's `resetE2EPets()` deletes the other's seeds mid-test. Serialize
  the e2e job — on GitHub Actions, a `concurrency` group that does not cancel in-progress
  runs — or give each pipeline its own pair of accounts. This is true at one worker too.
- **The dev server asks for an 8 GB heap** (`playwright.config.ts`). A runner with less
  physical RAM than that does not get a tidy V8 error; the kernel kills the process and
  the suite reports a server that would not start. Check the runner's memory before
  trusting a green first run.
