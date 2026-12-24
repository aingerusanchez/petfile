import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { NOTE_LIMIT } from "../../lib/limit";
import {
  deleteMealMark,
  markMeal,
  markState,
  MEAL_KIND_LABELS,
  MEAL_STATUS_LABELS,
  MEAL_STATUS_SHORT,
  mealMarksFor,
  parseServed,
  rationOf,
  readFoods,
  readRation,
  SKIPPED_NEEDS_NOTE,
  updateMealMark,
  type Food,
  type MealMarkRow,
  type MealStatus,
  type Toma,
} from "../../lib/meals";
import { Button } from "./Button";
import { ErrorNote } from "./ErrorNote";
import { FieldLabel } from "./FieldLabel";
import { MarkdownHelp } from "./MarkdownHelp";
import { Segmented } from "./Segmented";
import { Sheet } from "./Sheet";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { TOUCH_TARGET } from "./tokens";

const STATUSES: MealStatus[] = ["eaten", "partial", "skipped"];

/**
 * The sheet behind a meal's row: how much it ate, and a note.
 *
 * **A sheet and not a swipe or a long press**, because «no ha comido» is used
 * so rarely that nobody would remember a hidden gesture for it.
 *
 * **Three answers and no fourth action.** There is no «quitar la marca»:
 * pressing the chosen answer releases it, and saving with none takes the mark
 * away. Opened from a meal nobody has answered for, it proposes nothing — the
 * «sí» already has its own tap in the list, so whoever opens this came to say
 * something else.
 *
 * **«No ha comido» always says why.** That is the difference between this and
 * an empty row: somebody stated it, and the note is the statement.
 *
 * **Its grams, a field for each food of the diet**, already filled in with the
 * plan's so the usual day has nothing to type. They are for the day it left
 * some, the week the amounts change, or the one there was no food and it had
 * kibble alone: that is a zero, not another question. **The app proposes no
 * other amount**: what makes up for a missing food depends on its energy,
 * which it does not know.
 *
 * **Another phone may have answered while this was open.** The table keeps
 * the first answer and refuses the second, and here the second has a note
 * somebody typed: so the sheet stays, shows what was already said, and its
 * save becomes a correction of that mark instead of a lost one.
 */
export function MealSheet({
  toma,
  petId,
  day,
  dayLabel,
  onClose,
  onSaved,
  onFailed,
}: {
  toma: Toma;
  petId: string;
  /** The local day, `YYYY-MM-DD`. */
  day: string;
  /** Said under the title on any day but today, like the entry's sheet. */
  dayLabel: string | null;
  onClose: () => void;
  onSaved: () => void;
  onFailed: (message: string) => void;
}) {
  /**
   * The mark this sheet would correct. It starts as the row's own and becomes
   * the other phone's when a save finds one already there.
   */
  const [mark, setMark] = useState<MealMarkRow | null>(toma.mark);
  const [status, setStatus] = useState<MealStatus | null>(
    (toma.mark?.status ?? null) as MealStatus | null,
  );
  const [note, setNote] = useState(toma.mark?.note ?? "");
  const [asked, setAsked] = useState(false);
  const [found, setFound] = useState<MealMarkRow | null>(null);

  /** What the mark says it ate, or the plan's while there is no mark. */
  const held = mark ? readFoods(mark.ration, toma.foods) : toma.foods;
  const [grams, setGrams] = useState<Partial<Record<Food["kind"], string>>>(
    () => Object.fromEntries(held.map((one) => [one.kind, String(one.grams)])),
  );

  const asksGrams = held.length > 0 && status !== null && status !== "skipped";
  const served = held.map((one) => parseServed(grams[one.kind] ?? ""));
  const gramsMissing = asksGrams && served.includes(null);
  const nothingServed = asksGrams && served.every((amount) => amount === 0);
  /** The ration to write; undefined when the mark's, or the plan's, stands. */
  let ration: string | null | undefined;
  if (asksGrams && !gramsMissing) {
    if (held.some((one, index) => one.grams !== served[index])) {
      ration = rationOf(
        held.map((one, index) => ({ ...one, grams: served[index] ?? 0 })),
      );
    }
  } else if (status === "skipped" && readRation(mark?.ration ?? null).only) {
    // «No ha comido» is about the whole meal: «solo pienso» goes with the «sí».
    ration = rationOf(toma.foods) ?? undefined;
  }

  const typed = note.trim();
  const dirty =
    ration !== undefined ||
    gramsMissing ||
    status !== ((mark?.status ?? null) as MealStatus | null) ||
    typed !== (mark?.note ?? "").trim();

  const gramsError = !asked
    ? null
    : gramsMissing
      ? "¿Cuántos gramos? Pon 0 si no hubo."
      : nothingServed
        ? "Si no ha comido nada, marca «No»."
        : null;
  const statusError = asked && !mark && status === null ? "¿Ha comido?" : null;
  const noteError =
    asked && status === "skipped" && !typed ? SKIPPED_NEEDS_NOTE : null;

  const foundState = found ? markState(found) : null;
  const theirState = foundState
    ? foundState[0].toUpperCase() + foundState.slice(1)
    : MEAL_STATUS_LABELS.eaten;

  const save = useCallback(async () => {
    if (
      (!mark && status === null) ||
      (status === "skipped" && !typed) ||
      gramsMissing ||
      nothingServed
    ) {
      setAsked(true);
      return false;
    }

    if (mark) {
      const { error } =
        status === null
          ? await deleteMealMark(mark.id, petId)
          : await updateMealMark(mark.id, petId, status, typed, ration);
      if (error) {
        onFailed(error);
        return false;
      }
      onSaved();
      return true;
    }

    // `status` is not null here: the first guard returned otherwise.
    const answer = status as MealStatus;
    const { error, conflict } = await markMeal(
      petId,
      day,
      ration === undefined ? toma : { ...toma, ration },
      answer,
      typed,
    );
    if (error) {
      onFailed(error);
      return false;
    }
    if (!conflict) {
      onSaved();
      return true;
    }

    const { marks, error: readError } = await mealMarksFor(petId, day);
    const theirs = marks.find((row) => row.slot === toma.slot) ?? null;
    if (readError || !theirs) {
      onFailed(
        readError ??
          "Otra persona acaba de marcar esta toma. Vuelve a abrirla para verla.",
      );
      return false;
    }
    // What was typed stays in the fields; from here a save corrects theirs.
    setMark(theirs);
    setFound(theirs);
    return false;
  }, [
    mark,
    status,
    typed,
    ration,
    gramsMissing,
    nothingServed,
    petId,
    day,
    toma,
    onFailed,
    onSaved,
  ]);

  return (
    <Sheet onClose={onClose} testID="toma-sheet" scrimTestID="toma-scrim">
      <>
        <Text
          testID="toma-title"
          accessibilityRole="header"
          className="mb-5 font-bold text-xl text-text-primary"
        >
          {toma.name}
        </Text>
        {dayLabel ? (
          <Text testID="toma-day" className="-mt-3 mb-5 text-text-tertiary">
            {dayLabel}
          </Text>
        ) : null}

        {found ? (
          <ErrorNote
            testID="toma-conflict"
            message={`Ya estaba marcada: ${theirState}${
              found.note?.trim() ? ` · ${found.note.trim()}` : ""
            }. Si guardas, la corriges con lo de aquí.`}
          />
        ) : null}

        <FieldLabel>¿Ha comido?</FieldLabel>
        <Segmented
          label="¿Ha comido?"
          value={status}
          // Pressing the chosen one releases it: with a mark, saving that is
          // how the mark is taken away.
          onChange={(next) =>
            setStatus((held) => (held === next ? null : next))
          }
          className={statusError ? "mb-2" : "mb-5"}
          options={STATUSES.map((value) => ({
            value,
            label: MEAL_STATUS_SHORT[value],
            testID: `toma-status-${value}`,
          }))}
        />
        {statusError ? (
          <Text
            testID="toma-status-error"
            accessibilityLiveRegion="polite"
            className="mb-5 text-sm text-balance text-error"
          >
            {statusError}
          </Text>
        ) : null}

        {asksGrams ? (
          <View className="mb-5">
            <View className="flex-row gap-3">
              {held.map(({ kind }) => (
                <View key={kind} className="min-w-0 flex-1">
                  <TextField
                    testID={`toma-grams-${kind}`}
                    label={MEAL_KIND_LABELS[kind]}
                    value={grams[kind] ?? ""}
                    onChangeText={(text) =>
                      setGrams((typedSoFar) => ({
                        ...typedSoFar,
                        [kind]: text,
                      }))
                    }
                    keyboardType="number-pad"
                    maxLength={4}
                    suffix="g"
                    suffixLabel="gramos"
                    className=""
                  />
                </View>
              ))}
              {/* A single food keeps the half it has beside another. */}
              {held.length === 1 ? <View className="flex-1" /> : null}
            </View>
            {gramsError ? (
              <Text
                testID="toma-grams-error"
                accessibilityLiveRegion="polite"
                className="mt-2 text-sm text-balance text-error"
              >
                {gramsError}
              </Text>
            ) : null}
          </View>
        ) : null}

        <TextField
          testID="toma-note"
          multiline
          label="Nota"
          value={note}
          onChangeText={setNote}
          placeholder="Hoy tocaba pollo 🍗"
          limit={NOTE_LIMIT}
          error={noteError}
          corner={<MarkdownHelp testID="toma-note-help" />}
        />

        <View className="mt-2 flex-row gap-3">
          <Pressable
            testID="toma-cancel"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cancelar"
            style={{ minHeight: TOUCH_TARGET }}
            className="flex-1 items-center justify-center rounded-xl border border-border-strong py-4 active:opacity-70"
          >
            <Text className="text-text-secondary">Cancelar</Text>
          </Pressable>
          <View className="flex-1">
            <Button
              testID="toma-save"
              variant="primary"
              label={mark ? "Guardar cambios" : "Guardar"}
              successLabel="Apuntado"
              // Short: this button is half a row, and the longer one spilled.
              errorLabel="Sin guardar"
              disabled={!dirty}
              onPress={save}
            />
          </View>
        </View>
      </>
    </Sheet>
  );
}
