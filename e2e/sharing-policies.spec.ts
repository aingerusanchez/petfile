import { expect, test } from "@playwright/test";

import { e2eOwner, eventsTableExists, resetE2EPets, seedE2EPet } from "./auth";
import {
  grantPetAccess,
  guestConfigured,
  guestSkipReason,
  revokePetAccess,
  sharingReady,
  signInGuest,
} from "./sharing";

/**
 * **The permissions matrix, from both sides, and no page is ever opened.**
 *
 * Playwright is the runner here and nothing else: it owns the per-worker
 * accounts and the `.env` loading, which is the whole reason these live under
 * `e2e/`. The tests themselves talk to the API with two clients. Driving this
 * through the interface would assert that a button is absent, which is a
 * different claim about a different layer — and the phase that builds those
 * screens is not this one.
 *
 * **A permission that is calculated wrong does not throw.** It shows somebody
 * something they should not see, so every rule here is asserted from both
 * ends: that the account who may, can, and that the account who may not,
 * **cannot** — and in the negative cases the load-bearing assertion is that
 * the *data did not change*, not that an error came back. An error is the
 * polite half; a row that stayed put is the half that matters.
 *
 * **Nothing here needs a clock time**, so the rule at the top of
 * `e2e/home-helpers.ts` — never type a fixed morning hour onto today — does
 * not bite. The one timestamp these tests write is an expiry, derived from a
 * "now" the test owns.
 *
 * **They skip rather than fail on a database without the sharing
 * migrations.** There is no local database — each migration is pasted into
 * the Supabase SQL editor by hand — and `0008` deliberately grants its two
 * functions to nobody until `0009` arrives, so "not runnable yet" is a state
 * this branch ships in rather than an accident. `sharingReady()` tells the
 * two apart and names which file is missing; see its comment for why it
 * throws on anything it does not recognise instead of skipping.
 */

/**
 * **A refusal is asserted by its SQLSTATE, not by "something went wrong".**
 *
 * The first draft of this file checked only that an error came back, and two
 * of its four tests then passed against a database where the functions did
 * not exist at all — `PGRST202` is an error like any other. A green test that
 * is green because the thing it tests is missing is worse than no test. The
 * two codes are Postgres's own, raised deliberately by
 * `0008_sharing_grants.sql`:
 *
 *   * `42501` — insufficient_privilege. You are not allowed to do this. It is
 *     also what the table itself answers when somebody tries the `UPDATE`
 *     that has no grant, which is why the two halves of the same hole assert
 *     the same code.
 *   * `22023` — invalid_parameter_value. The call is yours to make and the
 *     value is not one this function accepts.
 *   * `P0002` — no_data_found, raised by `revoke_pet_access` alone when there
 *     was no access to withdraw. **It is a 404, and so is `PGRST202`**, which
 *     is what the whole file gets while the migration is unapplied: reading
 *     the status instead of the code cannot tell "that account never had
 *     access" from "the function does not exist".
 */
const REFUSED = "42501";
const NOT_A_VALUE = "22023";
const NOTHING_THERE = "P0002";

test.describe("compartir la ficha — quién reparte", () => {
  // Two signed-in people or nothing. A checkout without guests skips here and
  // says which pair of variables is missing, rather than failing in a helper.
  test.skip(!guestConfigured(), guestSkipReason());

  /** The §9 case writes an entry, so it needs `0006`. */
  let ready = false;

  /** Whether both RPCs exist and are callable; `0008` plus `0009`. */
  let sharing = { ready: false, why: "probe did not run" };

  test.beforeAll(async () => {
    ready = await eventsTableExists();
    sharing = await sharingReady();
  });

  // **The skip lives here and not in five test bodies**, so a database
  // without the migrations does not pay for a `resetE2EPets` per test to
  // reach a line that skips. `beforeAll` has already run by this point.
  test.beforeEach(async () => {
    test.skip(!sharing.ready, sharing.why);
    await resetE2EPets();
  });

  test.afterAll(async () => {
    await resetE2EPets();
  });

  test("solo quien abrió la ficha reparte", async () => {
    // **The `0006` gate guards the §9 tail and not the whole test.** It used
    // to skip the file's only successful grant, which is the single
    // assertion pinning that `grant_pet_access` refuses *some* callers rather
    // than every caller — so a project without that migration asserted the
    // rules below vacuously. The matrix needs no `pet_events`; only the entry
    // that has to survive a revoke does.
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // Before anything is handed out. An assertion that the guest *sees* the
    // pet later proves nothing unless it could not see it before.
    const before = await guest.client.from("pets").select("id").eq("id", petId);
    expect(before.error).toBeNull();
    expect(before.data).toEqual([]);

    // The pet's opener hands out a sitter's access.
    const granted = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
    });
    expect(granted.error).toBeNull();

    // And now the guest sees the dog.
    const seen = await guest.client
      .from("pets")
      .select("id, name")
      .eq("id", petId);
    expect(seen.error).toBeNull();
    expect(seen.data).toHaveLength(1);

    // Knowing is not a privilege, handing out is (§3): everyone with access
    // sees who else has access, which is what the widened `pet_owners` read
    // policy is for and what the accesses list of phase 3 has to draw.
    const household = await guest.client
      .from("pet_owners")
      .select("user_id, role")
      .eq("pet_id", petId);
    expect(household.error).toBeNull();
    expect(household.data).toHaveLength(2);
    expect(
      (household.data ?? []).find((row) => row.user_id === owner.userId)?.role,
    ).toBe("owner");

    // **The hole, in one call.** A sitter who can call the granting function
    // on their own membership is a sitter who is a tutor whenever they feel
    // like it.
    const selfGrant = await grantPetAccess(guest.client, {
      petId,
      userId: guest.userId,
      role: "tutor",
    });
    expect(selfGrant.error?.code).toBe(REFUSED);

    // **The same hole through the table.** The function is only a boundary if
    // the table is not a second way in, so there is no `update` grant and no
    // `UPDATE` policy on `pet_owners` — and there never will be.
    const selfUpdate = await guest.client
      .from("pet_owners")
      .update({ role: "tutor" })
      .eq("pet_id", petId)
      .eq("user_id", guest.userId);
    expect(selfUpdate.error?.code).toBe(REFUSED);

    // Neither attempt moved anything. This is the assertion the two above are
    // only the polite version of.
    const afterAttempts = await owner.client
      .from("pet_owners")
      .select("role")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId)
      .single();
    expect(afterAttempts.error).toBeNull();
    expect(afterAttempts.data?.role).toBe("sitter");

    // The guest writes something down while the access lasts.
    let entryId: string | undefined;
    if (ready) {
      const entry = await guest.client
        .from("pet_events")
        .insert({
          pet_id: petId,
          kind: "walk",
          occurred_at: new Date().toISOString(),
          duration_minutes: 20,
          note: "Vuelta a la manzana",
        })
        .select("id")
        .single();
      expect(entry.error).toBeNull();
      entryId = (entry.data as { id: string } | null)?.id;
      expect(entryId).toBeTruthy();
    }

    // The access is withdrawn.
    const revoked = await revokePetAccess(owner.client, {
      petId,
      userId: guest.userId,
    });
    expect(revoked.error).toBeNull();

    // And the dog is gone from the guest's world — the row, and the entry it
    // wrote, and the household it could read a moment ago.
    const afterRevoke = await guest.client
      .from("pets")
      .select("id")
      .eq("id", petId);
    expect(afterRevoke.error).toBeNull();
    expect(afterRevoke.data).toEqual([]);

    if (!ready) {
      test.info().annotations.push({
        type: "partial",
        description:
          "§9 not asserted: needs 0006_events_weights_treatments.sql.",
      });
      return;
    }

    const theirEntry = await guest.client
      .from("pet_events")
      .select("id")
      .eq("id", entryId ?? "");
    expect(theirEntry.error).toBeNull();
    expect(theirEntry.data).toEqual([]);

    // **§9: the entry stays.** It is what happened to the dog, not property
    // of whoever typed it, and it still says who typed it. This holds today
    // by accident — `created_by` references `auth.users`, not `pet_owners` —
    // so this assertion is what would notice the day a migration adds a
    // cascade from the membership.
    const survivor = await owner.client
      .from("pet_events")
      .select("id, note, created_by")
      .eq("id", entryId ?? "")
      .single();
    expect(survivor.error).toBeNull();
    expect(survivor.data?.note).toBe("Vuelta a la manzana");
    expect(survivor.data?.created_by).toBe(guest.userId);
  });

  test("nadie se cambia ni se retira a sí mismo", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // **A grant that works, first, and it is not scene-setting.** Both
    // assertions below pin `42501`, which is also what guard 2 raises when
    // the caller is not this pet's owner — so a build where
    // `grant_pet_access` refused *everybody* would pass this test unchanged.
    // One successful call to a third party is what makes the two refusals
    // mean "not you, for this reason" instead of "not anyone".
    const toSomebodyElse = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "relative",
    });
    expect(toSomebodyElse.error).toBeNull();

    // One rule covering two failures: a sitter raising their own level, and
    // the pet's opener withdrawing themselves and leaving the household with
    // nobody who can hand anything out. The second is the one a single
    // account can prove.
    const selfGrant = await grantPetAccess(owner.client, {
      petId,
      userId: owner.userId,
      role: "tutor",
    });
    expect(selfGrant.error?.code).toBe(REFUSED);

    const selfRevoke = await revokePetAccess(owner.client, {
      petId,
      userId: owner.userId,
    });
    expect(selfRevoke.error?.code).toBe(REFUSED);

    // Still the opener, and still there.
    const mine = await owner.client
      .from("pet_owners")
      .select("role, expires_at")
      .eq("pet_id", petId)
      .eq("user_id", owner.userId)
      .single();
    expect(mine.error).toBeNull();
    expect(mine.data?.role).toBe("owner");
    expect(mine.data?.expires_at).toBeNull();
  });

  test("no se retira un acceso que no existe", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // Nothing has been granted. A revoke that answered "fine" here would be
    // indistinguishable from one that worked, and the two things it could
    // mean — "they no longer have access" and "you are looking at the wrong
    // row" — are not the same answer. The code is asserted rather than the
    // status, because PostgREST turns both this and a missing function into
    // a 404.
    const nobody = await revokePetAccess(owner.client, {
      petId,
      userId: guest.userId,
    });
    expect(nobody.error?.code).toBe(NOTHING_THERE);

    // And an id that names no account at all is refused by the grant as an
    // argument, rather than by the foreign key as `23503`.
    const nonexistent = await grantPetAccess(owner.client, {
      petId,
      userId: "00000000-0000-4000-8000-000000000000",
      role: "sitter",
    });
    expect(nonexistent.error?.code).toBe(NOT_A_VALUE);
  });

  test("owner no se reparte", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // Handing this one over is transferring the dog, which is a non-objective
    // of the spec. Three values are grantable and this is not one of them.
    const handover = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "owner",
    });
    expect(handover.error?.code).toBe(NOT_A_VALUE);

    const rows = await owner.client
      .from("pet_owners")
      .select("user_id")
      .eq("pet_id", petId);
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
  });

  test("una caducidad ya pasada no es un acceso", async () => {
    const owner = await e2eOwner();
    const guest = await signInGuest();
    const petId = await seedE2EPet({ name: "Loki" });

    // An end that has already been reached produces a row `pet_role` reads as
    // `relative` the instant it is written — an access that is dead on
    // arrival, granted without a word. The timestamps come from a "now" the
    // test owns rather than from a fixed clock.
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const stillborn = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
      expiresAt: past,
    });
    expect(stillborn.error?.code).toBe(NOT_A_VALUE);

    const nothing = await owner.client
      .from("pet_owners")
      .select("user_id")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId);
    expect(nothing.error).toBeNull();
    expect(nothing.data).toEqual([]);

    // A weekend sitter, which is the case the column exists for, is accepted
    // and stored — and extending it is the same call again.
    const future = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const weekend = await grantPetAccess(owner.client, {
      petId,
      userId: guest.userId,
      role: "sitter",
      expiresAt: future,
    });
    expect(weekend.error).toBeNull();

    const stored = await owner.client
      .from("pet_owners")
      .select("role, expires_at")
      .eq("pet_id", petId)
      .eq("user_id", guest.userId)
      .single();
    expect(stored.error).toBeNull();
    expect(stored.data?.role).toBe("sitter");
    expect(new Date(stored.data?.expires_at as string).toISOString()).toBe(
      future,
    );
  });
});
