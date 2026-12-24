import { useLocalSearchParams, useRouter } from "expo-router";
import { Maximize2, Scale, ShieldPlus } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import {
  Button,
  colors,
  ErrorNote,
  Fab,
  Group,
  ILLNESS_ICON,
  IllnessSheet,
  LoadingScreen,
  Markdown,
  Screen,
  Skeleton,
  Text,
  TREATMENT_ICONS,
  TreatmentSheet,
  TreatmentSkeleton,
  useToast,
  VetCard,
  WeightSheet,
  WeightLine,
} from "../../components/ui";
import { formatSpokenDate } from "../../lib/dates";
import { medicinesFor, type Medicine } from "../../lib/doses";
import { illnessesFor, type PetIllnessRow } from "../../lib/illnesses";
import { useActivePet } from "../../lib/pet";
import { getMyPet, myPetRole, type PetRow } from "../../lib/pets";
import { readVet } from "../../lib/vets";
import {
  dueStatus,
  pending,
  treatmentLabel,
  treatmentsFor,
  type PetTreatmentRow,
  type TreatmentKind,
} from "../../lib/treatments";
import {
  formatChange,
  formatWeight,
  measuredKey,
  weightChange,
  weightsFor,
  type PetWeightRow,
} from "../../lib/weights";

/**
 * The file the app's name promises: what the animal weighs, what he is due and
 * what the vet said is wrong with him.
 *
 * **One scrolling screen with sections, not sub-navigation.** Two tutors and
 * one dog produce a handful of rows a year; splitting that into tabs would be
 * inventing a hierarchy to hide an emptiness. The order answers the question
 * the tab is opened with — *is there anything pending?* — before it answers
 * any other.
 *
 * **What happens to him is the diary's; what is decided about him is here.**
 * An incident is logged on the day it happened, on the day view, because that
 * is where the tutor already is. A weight, a treatment and an illness with its
 * diagnosis are written on this screen.
 */
/**
 * How many of the history the section shows before handing over to the screen.
 *
 * **Five, because the sixth is where a month of antiparasitics starts.** The
 * section's job is saying what has been happening lately; the moment it starts
 * being a list somebody scrolls, it has become the wrong place for it.
 */
const HISTORY_PREVIEW = 5;

export default function Health() {
  const router = useRouter();
  const toast = useToast();

  const { activePetId, loading: activePetLoading } = useActivePet();
  const [pet, setPet] = useState<PetRow | null>(null);
  const [petError, setPetError] = useState<string | null>(null);
  /**
   * The weights, the treatments, the illnesses and their courses and the
   * reader's role, **and the pet they are of**.
   *
   * **One state with its owner in it, because the pet and its rows arrive in
   * two reads.** `pet` lands first and the rows a request later, so for the
   * length of that request after a switch the header is the dog the tutor
   * chose and the rows are the one they left. That is not only ugly: the
   * sheets take their `petId` from `pet` and their `existing` row from here,
   * and `updateTreatment` writes `pet_id` along with the rest — saving a
   * dose of Luna's opened over Toby's header **moved it to Toby**, silently,
   * and the weight sheet's upsert and delete have the same shape. Found by
   * reading, not on a device: the window is one round trip, and the switch
   * happens a tab away, so it is only open on a slow or absent connection.
   *
   * Derived against `petId` below rather than cleared by an effect, so the
   * three names the rest of the screen reads stay what they were and are
   * `null` — the skeleton — until this pet's own rows are here. A reload
   * after a save is the same pet, so it keeps what it has and shows no
   * skeleton.
   */
  const [read, setRead] = useState<{
    petId: string;
    weights: PetWeightRow[];
    treatments: PetTreatmentRow[];
    /** `null` when the read failed: nothing is claimed about them. */
    illnesses: PetIllnessRow[] | null;
    /** `null` when the read failed, which is not «no medicines». */
    medicines: Medicine[] | null;
    role: string | null;
    error: string | null;
    /** The `attempt` these rows answered. */
    attempt: number;
  } | null>(null);
  const petId = pet?.id ?? null;
  /**
   * The read above **only if it is this pet's**, and the one place that is
   * decided.
   *
   * Written once rather than per field on purpose. The same check repeated
   * on four lines is four chances to forget it, and a fifth field added
   * tomorrow would compile, pass and quietly show one dog's row under the
   * other's name — the whole class of defect the `petId` above this exists
   * to close, walking back in through a line nobody reviewed. With the
   * ownership settled here there is nothing left for a new field to get
   * wrong: it reads from `current` or it reads from nothing.
   */
  const current = read && read.petId === petId ? read : null;
  const weights = current?.weights ?? null;
  const treatments = current?.treatments ?? null;
  const illnesses = current?.illnesses ?? null;
  // Only a role that is known to be refused hides anything: with it unread the
  // controls show, and the database decides.
  const canEdit = current?.role !== "sitter" && current?.role !== "relative";
  const dataError = current?.error ?? null;
  const [attempt, setAttempt] = useState(0);
  const [weighing, setWeighing] = useState<PetWeightRow | "new" | null>(null);
  const [treating, setTreating] = useState<PetTreatmentRow | "new" | null>(
    null,
  );
  const [ailing, setAiling] = useState<PetIllnessRow | "new" | null>(null);

  /**
   * The treatment another screen asked to see.
   *
   * **`?treatment=` exists so the diary can point at one.** A treatment
   * recorded here shows in its day's TRATAMIENTOS section there, and tapping
   * it has to land on *that* treatment's sheet — not on this tab, which would be a list
   * to hunt through for the thing just tapped. It is the diary's `?day=` run
   * the other way.
   *
   * **Applied when it changes, against a remembered value, during render** —
   * the same shape as `?day=`, for the same reason: this screen is a tab, so
   * it is already mounted when the diary pushes and a read at mount would
   * never run again. And only once the treatments have loaded, because the
   * sheet opens on the row itself, not on an id: until the rows are here
   * there is nothing to open, and the request is kept rather than dropped.
   *
   * **Then the parameter is cleared**, in the effect below — a navigation
   * call, which cannot happen during render. Left in place it would reopen
   * the sheet every time this tab was reached again, for as long as the
   * route kept it; and `handled` is forgotten as the parameter clears, so
   * asking for the same treatment twice in a row works both times.
   */
  const { treatment: askedFor } = useLocalSearchParams<{
    treatment?: string;
  }>();
  const [handled, setHandled] = useState<string | undefined>(undefined);

  if (!askedFor && handled !== undefined) {
    setHandled(undefined);
  } else if (askedFor && askedFor !== handled && treatments !== null) {
    setHandled(askedFor);
    // A row that is not there — deleted on the other phone since the diary
    // read it — opens nothing, and the parameter is still cleared below.
    const row = treatments.find((candidate) => candidate.id === askedFor);
    if (row) setTreating(row);
  }

  useEffect(() => {
    if (askedFor && askedFor === handled) {
      router.setParams({ treatment: undefined });
    }
  }, [askedFor, handled, router]);

  /**
   * Today, read once per mount.
   *
   * The day view re-reads it on every foreground because its whole header is
   * that value; here it only decides whether a due date has passed, and a
   * treatment that falls due while the phone is in a pocket can be one
   * reopening late.
   */
  const [today] = useState(() => new Date());

  const reload = useCallback(() => {
    setPetError(null);
    setAttempt((count) => count + 1);
  }, []);

  /**
   * `?illness=`, the same machine as `?treatment=` with its own memory, and
   * one difference: **an id that is not in the rows held is read for once
   * more.** The diary reads again on every focus and this tab does not, so an
   * illness written on the other phone shows there before it is here. Whatever
   * that one read says is the answer.
   */
  const { illness: askedIllness } = useLocalSearchParams<{
    illness?: string;
  }>();
  const [handledIllness, setHandledIllness] = useState<string | undefined>(
    undefined,
  );
  /** The id being read for again, and the `attempt` that answers it. */
  const [awaited, setAwaited] = useState<{
    id: string;
    attempt: number;
  } | null>(null);

  if (!askedIllness) {
    if (handledIllness !== undefined) setHandledIllness(undefined);
    if (awaited !== null) setAwaited(null);
  } else if (askedIllness !== handledIllness && current) {
    const row = current.illnesses?.find(
      (candidate) => candidate.id === askedIllness,
    );
    const asked = awaited?.id === askedIllness ? awaited.attempt : null;
    if (row || (asked !== null && current.attempt >= asked)) {
      setHandledIllness(askedIllness);
      setAwaited(null);
      if (row) setAiling(row);
    } else if (asked === null) {
      setAwaited({ id: askedIllness, attempt: attempt + 1 });
      reload();
    }
  }

  useEffect(() => {
    if (askedIllness && askedIllness === handledIllness) {
      router.setParams({ illness: undefined });
    }
  }, [askedIllness, handledIllness, router]);

  /**
   * **It waits while the stored choice is still being read.** `activePetId`
   * is `null` in two different ways (see `lib/pet.tsx`): while `loading` is
   * up it only means the disk has not answered, and resolving on it would
   * show the oldest pet and swap the tab for the tutor's own a moment later.
   * A non-null id is already a real choice — made this session, before the
   * read landed — and is safe to resolve on, which is why the guard tests
   * both. Either half alone is a different defect: `loading` alone would
   * hold a screen whose choice is known, and `activePetId === null` alone
   * would call a read still in flight "nobody chose".
   *
   * **`getMyPet(activePetId)` and not the list.** This tab draws no
   * switcher, so it has no use for the other sheets, and the failure keeps
   * saying «leer la ficha» — the sentence the list read would have changed.
   *
   * **`cancelled` is what keeps the answers in order.** With `activePetId` in
   * the dependencies a switch fires a second read while the first may still
   * be in flight, and the slower of the two would otherwise paint the pet
   * the tutor just left over the one they chose.
   */
  useEffect(() => {
    if (activePetLoading && activePetId === null) return;

    let cancelled = false;

    getMyPet(activePetId).then(({ pet: row, error: failure }) => {
      if (cancelled) return;
      if (failure) return setPetError(failure);
      if (!row) return setPetError("Todavía no hay ninguna mascota");
      // **Cleared here too, because a switch re-runs this without `reload`.**
      // The error used to be cleared only by the press that retried, which
      // was the one way this effect ran again; choosing another pet while the
      // error is up now runs it, and an answer that arrived would otherwise
      // sit behind the old sentence.
      setPetError(null);
      setPet(row);
    });

    return () => {
      cancelled = true;
    };
  }, [attempt, activePetId, activePetLoading]);

  useEffect(() => {
    if (!petId) return;
    let cancelled = false;

    Promise.all([
      weightsFor(petId),
      treatmentsFor(petId),
      illnessesFor(petId),
      medicinesFor(petId),
      myPetRole(petId),
    ]).then(([weighed, treated, ill, courses, membership]) => {
      if (cancelled) return;
      setRead({
        petId,
        weights: weighed.weights,
        treatments: treated.treatments,
        illnesses: ill.error ? null : ill.illnesses,
        medicines: courses.error ? null : courses.medicines,
        role: membership.role,
        // One message for all: a tutor who cannot reach the server cannot
        // reach it twice, and two identical lines read as two faults.
        error:
          weighed.error ??
          treated.error ??
          ill.error ??
          courses.error ??
          membership.error,
        attempt,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [petId, attempt]);

  // **The courses count doses, which are given on the diary, and this tab does
  // not read again on focus.** So opening an illness reads them once more, or
  // «van 3» and the question «Terminar» asks would be as old as the tab.
  const ailingId = ailing && ailing !== "new" ? ailing.id : null;
  useEffect(() => {
    if (!petId || !ailingId) return;
    let cancelled = false;
    void medicinesFor(petId).then(({ medicines, error }) => {
      if (cancelled || error) return;
      setRead((held) =>
        held?.petId === petId && held.attempt === attempt
          ? { ...held, medicines }
          : held,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [petId, ailingId, attempt]);

  if (petError) {
    return (
      <Screen center edges={["top"]}>
        <ErrorNote message={petError} />
        <Button
          testID="health-retry"
          label="Reintentar"
          loadingLabel="Reconectando…"
          onPress={reload}
        />
      </Screen>
    );
  }

  if (!pet) return <LoadingScreen />;

  const loading = weights === null || treatments === null;
  const due = pending(treatments ?? []);
  const latest = weights?.[0] ?? null;
  const change = weightChange(weights ?? []);
  const todayKey = measuredKey(today);
  const todayRow = weights?.find((row) => row.measured_on === todayKey) ?? null;

  return (
    <Screen
      scroll
      edges={["top"]}
      // **Adding moved out of the sections and under the thumb.** Each section
      // had its own button, which put the one thing a tutor comes here to do
      // at the bottom of a block they had to scroll to — and, worse, made the
      // sections look like forms. The diary settled this shape already: the
      // sections read, the floating action writes.
      overlay={(position) => (
        <Fab
          testID="health-add"
          position={position}
          label="Apuntar en salud"
          actions={[
            {
              key: "weight",
              testID: "health-add-weight",
              label: "Peso",
              icon: Scale,
              onPress: () => setWeighing(todayRow ?? "new"),
            },
            {
              key: "treatment",
              testID: "health-add-treatment",
              label: "Tratamiento",
              icon: ShieldPlus,
              onPress: () => setTreating("new"),
            },
            ...(canEdit
              ? [
                  {
                    key: "illness",
                    testID: "health-add-illness",
                    label: "Enfermedad",
                    icon: ILLNESS_ICON.icon,
                    onPress: () => setAiling("new"),
                  },
                ]
              : []),
          ]}
        />
      )}
    >
      <Text
        testID="health-title"
        accessibilityRole="header"
        className="mb-6 font-bold text-2xl text-text-primary"
      >
        Salud
      </Text>

      {dataError ? (
        <ErrorNote testID="health-error" message={dataError} />
      ) : null}

      {/* **What is pending comes first, and most of the year it is nothing.**
          The tab is opened to find out whether something is owed; making that
          answer the first thing on the screen is the whole reason the section
          exists, and an empty one is good news that has to be said out loud
          rather than a gap. */}
      <Group title="PRÓXIMOS TRATAMIENTOS" testID="health-due" className="mb-6">
        {loading ? (
          <TreatmentSkeleton rows={2} />
        ) : due.length === 0 ? (
          <Text className="text-balance text-text-tertiary">
            Nada pendiente. Al apuntar una vacuna o una desparasitación, su
            próxima fecha aparece aquí.
          </Text>
        ) : (
          due.map((row) => <DueRow key={row.id} row={row} today={today} />)
        )}
      </Group>

      {/* **Second, and whole.** It is the schedule somebody is following
          tonight, and a household writes a handful of these in a dog's life.
          A relative is shown none by the database, so the empty sentence
          would be lying to them. */}
      {illnesses && current?.role !== "relative" ? (
        <Group title="ENFERMEDADES" testID="health-illnesses" className="mb-6">
          {illnesses.length === 0 ? (
            <Text className="mb-4 text-balance text-text-tertiary">
              Aquí va lo que diga el veterinario: qué tiene y la pauta a seguir.
            </Text>
          ) : (
            illnesses.map((row) => (
              <Pressable
                key={row.id}
                testID={`health-illness-${row.id}`}
                onPress={() => setAiling(row)}
                accessibilityRole="button"
                accessibilityLabel={`${row.title}, desde el ${formatSpokenDate(
                  row.started_on,
                )}. Leerla`}
                className="flex-row items-start justify-between gap-3 py-3 active:opacity-70"
              >
                <View className="min-w-0 flex-1">
                  <Text className="font-semibold text-text-primary">
                    {row.title}
                  </Text>
                  {row.description ? (
                    <View className="mt-0.5">
                      <Markdown
                        text={row.description}
                        className="text-xs text-text-tertiary"
                        compact
                        // The whole schedule is one tap away, in its sheet.
                        lines={3}
                      />
                    </View>
                  ) : null}
                </View>
                <Text className="shrink-0 text-xs text-text-tertiary">
                  {formatSpokenDate(row.started_on)}
                </Text>
              </Pressable>
            ))
          )}
        </Group>
      ) : null}

      <Group title="PESO" testID="health-weight" className="mb-6">
        {loading ? (
          <View className="gap-3 pb-4">
            <Skeleton width="46%" height={26} />
            <Skeleton width="30%" height={11} />
            <Skeleton width="100%" height={72} />
          </View>
        ) : latest === null ? (
          // **Una pregunta, no el informe de un hueco.** «Todavía no le has
          // pesado» dice lo que no has hecho; esta dice lo que la app quiere
          // saber, que es además la única pregunta que hay aquí y tiene un
          // solo número por respuesta, con la acción flotante a mano para
          // darla. La segunda frase se queda porque es la que explica por
          // qué molestarse.
          <Text className="mb-4 text-balance text-text-tertiary">
            {`¿Cuánto pesa ${pet.name}? El primer peso es el que da sentido a todos los demás.`}
          </Text>
        ) : (
          <Pressable
            testID="health-weight-latest"
            onPress={() => setWeighing(latest)}
            accessibilityRole="button"
            accessibilityLabel={`${formatWeight(latest.grams)} el ${formatSpokenDate(
              latest.measured_on,
            )}. Corregirlo`}
            className="mb-4 active:opacity-70"
          >
            <View className="flex-row items-baseline gap-3">
              <Text className="font-bold text-2xl text-text-primary">
                {formatWeight(latest.grams)}
              </Text>
              {change ? (
                <Text className="text-text-tertiary">
                  {formatChange(change.grams)} desde el{" "}
                  {formatSpokenDate(change.since)}
                </Text>
              ) : null}
            </View>
            <Text className="mt-1 text-xs text-text-muted">
              {formatSpokenDate(latest.measured_on)}
            </Text>
            {/* A field somebody can write into and never read back is a trap.
                The note belongs to the weight, so it appears with it. */}
            {latest.note ? (
              <View className="mt-1">
                <Markdown
                  text={latest.note}
                  className="text-xs text-text-tertiary"
                  compact
                />
              </View>
            ) : null}
          </Pressable>
        )}

        {/* **The chart is its own control, and a sibling of the number above
            it.** Two intentions — correct this weighing, open every weighing
            — and they were one Pressable inside another for as long as it
            took a test to click the first and land on the second. A button
            inside a button is also the nesting the sheets were just cured of;
            on the web it is invalid markup, and on the device it is a tap
            that goes somewhere nobody aimed. */}
        {!loading && weights && weights.length > 1 ? (
          <Pressable
            testID="health-weight-chart"
            onPress={() => router.push("/weights")}
            accessibilityRole="button"
            accessibilityLabel={`Ver los ${weights.length} pesajes`}
            className="mb-4 active:opacity-70"
          >
            {/* 16 for the mark and 6 either side of it: the month label
                stops where the mark starts rather than under it. */}
            <WeightLine weights={weights} endInset={28} />
            {/* The mark that says the line is a door. Bottom right, where a
                chart's own furniture ends. */}
            <View
              style={{ position: "absolute", right: 0, bottom: 0 }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              aria-hidden
            >
              <Maximize2 size={16} color={colors.textMuted} />
            </View>
          </Pressable>
        ) : null}
      </Group>

      <Group
        title="HISTORIAL DE TRATAMIENTOS"
        testID="health-treatments"
        className="mb-6"
      >
        {loading ? (
          <TreatmentSkeleton rows={3} />
        ) : treatments && treatments.length > 0 ? (
          <View className="mb-4">
            {treatments.slice(0, HISTORY_PREVIEW).map((row) => (
              <Pressable
                key={row.id}
                testID={`health-treatment-${row.id}`}
                onPress={() => setTreating(row)}
                accessibilityRole="button"
                accessibilityLabel={`${treatmentLabel(
                  row.kind as TreatmentKind,
                )}${row.name ? `, ${row.name}` : ""}, el ${formatSpokenDate(
                  row.administered_on,
                )}. Editarlo`}
                className="flex-row items-start justify-between gap-3 py-3 active:opacity-70"
              >
                {/* **The glyph leads the row, not just the chip.** A year of
                    monthly antiparasitics is fifteen rows that all start with
                    the same three words; the icon is what lets an eye find
                    the vaccine among them without reading. Decoration to a
                    reader — the row's name already says the kind. */}
                <View
                  className="shrink-0 pt-0.5"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  aria-hidden
                >
                  {(() => {
                    const Glyph = TREATMENT_ICONS[row.kind as TreatmentKind];
                    return <Glyph size={16} color={colors.textTertiary} />;
                  })()}
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="font-semibold text-text-primary">
                    {treatmentLabel(row.kind as TreatmentKind)}
                    {row.name ? ` · ${row.name}` : ""}
                  </Text>
                  {row.note ? (
                    <View className="mt-0.5">
                      <Markdown
                        text={row.note}
                        className="text-xs text-text-tertiary"
                        compact
                      />
                    </View>
                  ) : null}
                </View>
                <Text className="shrink-0 text-xs text-text-tertiary">
                  {formatSpokenDate(row.administered_on)}
                </Text>
              </Pressable>
            ))}

            {/* **The way through, and it says how far there is to go.** Eleven
                monthly antiparasitics behind a section is not a list, it is a
                wall; the count is what turns "there is more" into a reason to
                tap. */}
            {treatments.length > HISTORY_PREVIEW ? (
              <View className="mt-2 items-start">
                <Button
                  testID="health-treatments-all"
                  label={`Ver más`}
                  variant="link"
                  onPress={() => router.push("/treatments")}
                />
              </View>
            ) : null}
          </View>
        ) : (
          <Text className="mb-4 text-balance text-text-tertiary">
            Aquí van las vacunas, las desparasitaciones y los antiparasitarios.
          </Text>
        )}
      </Group>

      {/* **Both clinics in one card, behind a selector.** They are a
          property of the animal rather than a record that accumulates, so
          they are not behind the floating action — and they are the same
          question asked twice, so they are one card rather than two blocks
          at the foot of a long screen. */}
      <VetCard
        petId={pet.id}
        petName={pet.name}
        vets={{
          primary: readVet(pet.vet_primary),
          emergency: readVet(pet.vet_emergency),
        }}
        onSaved={(message) => {
          toast.show({ variant: "success", message });
          reload();
        }}
        onFailed={(message) => toast.show({ variant: "error", message })}
      />

      {weighing ? (
        <WeightSheet
          petId={pet.id}
          today={today}
          existing={weighing === "new" ? null : weighing}
          onClose={() => setWeighing(null)}
          onSaved={(message) => {
            setWeighing(null);
            toast.show({ variant: "success", message });
            reload();
          }}
          onFailed={(message) => toast.show({ variant: "error", message })}
        />
      ) : null}

      {treating ? (
        <TreatmentSheet
          petId={pet.id}
          today={today}
          existing={treating === "new" ? null : treating}
          history={treatments ?? []}
          onClose={() => setTreating(null)}
          onSaved={(message) => {
            setTreating(null);
            toast.show({ variant: "success", message });
            reload();
          }}
          onFailed={(message) => toast.show({ variant: "error", message })}
        />
      ) : null}

      {ailing ? (
        <IllnessSheet
          key={ailing === "new" ? "new" : ailing.id}
          petId={pet.id}
          today={today}
          existing={ailing === "new" ? null : ailing}
          // Unread while a save's reread is out: old hours would be saved back.
          medicines={
            current?.attempt === attempt
              ? (current.medicines ?? "failed")
              : null
          }
          canEdit={canEdit}
          onClose={() => setAiling(null)}
          onChanged={(message) => {
            toast.show({ variant: "success", message });
            reload();
          }}
          onDeleted={(message) => {
            setAiling(null);
            toast.show({ variant: "success", message });
            reload();
          }}
          onFailed={(message) => toast.show({ variant: "error", message })}
        />
      ) : null}
    </Screen>
  );
}

/**
 * One pending treatment, and how late it is.
 *
 * **Red only when the date has passed.** Overdue is the app's one meaning for
 * Error Red — something is wrong with the animal's care — and "in nine days"
 * is not wrong, it is a reminder. Soon carries the amber the calendar already
 * uses for medication, which is the same idea: a day that needs attention.
 */
function DueRow({ row, today }: { row: PetTreatmentRow; today: Date }) {
  const status = row.next_due_on ? dueStatus(row.next_due_on, today) : null;
  const tone =
    status === "overdue"
      ? "text-error"
      : status === "soon"
        ? "text-warning"
        : "text-text-tertiary";

  return (
    <View
      testID={`health-due-${row.id}`}
      className="flex-row items-baseline justify-between gap-4 py-2"
    >
      <Text className="min-w-0 flex-1 text-text-primary">
        {treatmentLabel(row.kind as TreatmentKind)}
        {row.name ? ` · ${row.name}` : ""}
      </Text>
      <Text className={`shrink-0 text-xs ${tone}`}>
        {status === "overdue" ? "Venció el " : ""}
        {formatSpokenDate(row.next_due_on ?? "")}
      </Text>
    </View>
  );
}
