import { Pencil } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { formatClock, parseClock } from "../../lib/clock";
import { dayKey } from "../../lib/events";
import {
  clearMealPlan,
  describePlan,
  draftFromPlan,
  FOOD_NAME_LIMIT,
  MAX_SLOTS,
  MEAL_KIND_LABELS,
  mealPlansFor,
  planOn,
  saveMealPlan,
  SLOT_NAME_LIMIT,
  validateMealPlan,
  withSlotCount,
  type MealKind,
  type MealPlan,
  type MealPlanDraft,
} from "../../lib/meals";
import { useSettings } from "../../lib/settings";
import { Button } from "./Button";
import { ErrorNote } from "./ErrorNote";
import { FieldLabel } from "./FieldLabel";
import { Group } from "./Group";
import { Segmented } from "./Segmented";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { TimePicker } from "./TimePicker";
import { useToast } from "./ToastProvider";

const KINDS: MealKind[] = ["kibble", "mixed", "fresh"];
const COUNTS = Array.from({ length: MAX_SLOTS }, (_, index) =>
  String(index + 1),
);

/** The profile's own row: a label and what it says, read as one item. */
function Row({
  label,
  value,
  muted = false,
  testID,
}: {
  label: string;
  value: string;
  muted?: boolean;
  testID?: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      className="mb-4 flex-row items-baseline justify-between gap-4"
    >
      <Text className="font-semibold text-xs tracking-[0.05em] text-text-tertiary uppercase">
        {label}
      </Text>
      <Text
        testID={testID}
        className={`flex-1 text-right ${muted ? "text-text-tertiary" : "text-text-primary"}`}
      >
        {value}
      </Text>
    </View>
  );
}

/**
 * The meal plan, on the pet's profile: what it eats, how much, and when.
 *
 * **Presented, with the form behind a door**, like the two blocks above it on
 * that screen — the profile is a record a tutor reads, not eight inputs.
 *
 * **It reads and writes on its own.** The plan is not a column of the pet's
 * row, so it shares nothing with the profile's draft: its own read, its own
 * save, its own «nothing to save». The diary reads the plan again whenever
 * its tab comes back into focus, which is how a change made here reaches it.
 *
 * **There is no date in the form.** A plan starts the day it is saved and
 * never earlier, so the days already lived keep expecting what they expected.
 * Saving twice in a day corrects; saving another day starts a new plan there.
 */
export function MealPlanSection({ petId }: { petId: string }) {
  const { settings } = useSettings();
  const toast = useToast();
  const [read, setRead] = useState<{
    /** The pet these plans are, so another dog's never show under this one. */
    petId: string;
    plans: MealPlan[];
    error: string | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The form, or null while the plan is only being read. */
  const [draft, setDraft] = useState<MealPlanDraft | null>(null);
  /** Errors speak only once a save has been asked for. */
  const [submitted, setSubmitted] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void mealPlansFor(petId).then(({ plans, error }) => {
      if (!cancelled) setRead({ petId, plans, error });
    });
    return () => {
      cancelled = true;
    };
  }, [petId, attempt]);

  const mine = read?.petId === petId ? read : null;
  const current = mine ? planOn(mine.plans, dayKey(new Date())) : null;
  const errors = draft && submitted ? validateMealPlan(draft) : {};
  const dirty =
    !!draft && JSON.stringify(draft) !== JSON.stringify(draftFromPlan(current));

  const open = useCallback(() => {
    setDraft(draftFromPlan(current));
    setSubmitted(false);
    setConfirmingClear(false);
  }, [current]);

  const close = useCallback(() => {
    setDraft(null);
    setSubmitted(false);
    setConfirmingClear(false);
  }, []);

  const edit = useCallback(
    (change: Partial<MealPlanDraft>) =>
      setDraft((held) => held && { ...held, ...change }),
    [],
  );

  const editSlot = useCallback(
    (position: number, change: { name?: string; at?: string }) =>
      setDraft(
        (held) =>
          held && {
            ...held,
            slots: held.slots.map((slot) =>
              slot.position === position ? { ...slot, ...change } : slot,
            ),
          },
      ),
    [],
  );

  const landed = useCallback(
    (message: string) => {
      close();
      setAttempt((n) => n + 1);
      toast.show({ variant: "success", message });
    },
    [close, toast],
  );

  const save = useCallback(async () => {
    if (!draft) return false;
    if (Object.keys(validateMealPlan(draft)).length > 0) {
      setSubmitted(true);
      return false;
    }
    const { error } = await saveMealPlan(petId, draft, new Date());
    if (error) {
      toast.show({ variant: "error", message: error });
      return false;
    }
    landed("Guardado. La pauta empieza hoy.");
    return true;
  }, [draft, petId, toast, landed]);

  const clear = useCallback(async () => {
    if (!current) return false;
    const { error } = await clearMealPlan(petId, current, new Date());
    if (error) {
      toast.show({ variant: "error", message: error });
      return false;
    }
    landed("Hecho. Desde hoy no hay pauta.");
    return true;
  }, [current, petId, toast, landed]);

  if (draft) {
    const kibble = draft.kind !== "fresh";
    const fresh = draft.kind !== "kibble";

    return (
      <Group testID="profile-group-meals" title="Alimentación">
        <FieldLabel>Qué come</FieldLabel>
        <Segmented
          label="Qué come"
          value={draft.kind}
          onChange={(kind) => edit({ kind })}
          options={KINDS.map((kind) => ({
            value: kind,
            label: MEAL_KIND_LABELS[kind],
            testID: `meal-kind-${kind}`,
          }))}
        />

        {kibble ? (
          <View className="flex-row gap-3">
            <View className="min-w-0 flex-1">
              <TextField
                testID="meal-kibble-name"
                label="Pienso"
                value={draft.kibbleName}
                onChangeText={(kibbleName) => edit({ kibbleName })}
                placeholder="SP salmón"
                maxLength={FOOD_NAME_LIMIT}
              />
            </View>
            <View style={{ width: 132 }}>
              <TextField
                testID="meal-kibble-grams"
                label="Al día"
                value={draft.kibbleGrams}
                onChangeText={(kibbleGrams) => edit({ kibbleGrams })}
                placeholder="140"
                keyboardType="number-pad"
                maxLength={4}
                suffix="g"
                suffixLabel="gramos de pienso al día"
                error={errors.kibbleGrams}
              />
            </View>
          </View>
        ) : null}

        {fresh ? (
          <View className="flex-row gap-3">
            <View className="min-w-0 flex-1">
              <TextField
                testID="meal-fresh-name"
                label="Comida"
                value={draft.freshName}
                onChangeText={(freshName) => edit({ freshName })}
                placeholder="FfJ pollo"
                maxLength={FOOD_NAME_LIMIT}
              />
            </View>
            <View style={{ width: 132 }}>
              <TextField
                testID="meal-fresh-grams"
                label="Al día"
                value={draft.freshGrams}
                onChangeText={(freshGrams) => edit({ freshGrams })}
                placeholder="400"
                keyboardType="number-pad"
                maxLength={4}
                suffix="g"
                suffixLabel="gramos de comida al día"
                error={errors.freshGrams}
              />
            </View>
          </View>
        ) : null}

        <FieldLabel>Tomas al día</FieldLabel>
        <Segmented
          label="Tomas al día"
          value={String(draft.slots.length)}
          onChange={(count) =>
            edit({ slots: withSlotCount(draft.slots, Number(count)) })
          }
          options={COUNTS.map((count) => ({
            value: count,
            label: count,
            testID: `meal-count-${count}`,
          }))}
        />

        {draft.slots.map((slot) => (
          <View key={slot.position} className="flex-row gap-3">
            <View className="min-w-0 flex-1">
              <TextField
                testID={`meal-slot-${slot.position}-name`}
                label={`Toma ${slot.position}`}
                value={slot.name}
                onChangeText={(name) => editSlot(slot.position, { name })}
                maxLength={SLOT_NAME_LIMIT}
                error={errors[`slot-${slot.position}-name`]}
              />
            </View>
            <View style={{ width: 132 }}>
              <TextField
                testID={`meal-slot-${slot.position}-at`}
                trailing={
                  <TimePicker
                    testID={`meal-slot-${slot.position}-picker`}
                    label={`Hora de ${slot.name || `la toma ${slot.position}`}`}
                    value={slot.at}
                    onChange={(at) => editSlot(slot.position, { at })}
                  />
                }
                label="Hacia las"
                value={slot.at}
                onChangeText={(at) => editSlot(slot.position, { at })}
                // Normalised on blur and never while typing: a focused field
                // on Android ignores a value rewritten under it.
                onBlur={() => {
                  const clock = parseClock(slot.at);
                  if (clock) {
                    editSlot(slot.position, { at: formatClock(clock) });
                  }
                }}
                placeholder="09:15"
                keyboardType="number-pad"
                maxLength={5}
                error={errors[`slot-${slot.position}-at`]}
              />
            </View>
          </View>
        ))}

        <Text className="-mt-1 mb-5 text-xs text-text-tertiary">
          La hora solo ordena la toma en el diario. La pauta empieza hoy: los
          días anteriores no cambian.
        </Text>

        <View className="mt-1 flex-row items-center gap-4">
          <View className="flex-1">
            <Button
              testID="meal-plan-save"
              variant="primary"
              label="Guardar la pauta"
              disabled={!dirty}
              successLabel="Guardado"
              errorLabel="No se ha podido guardar"
              onPress={save}
            />
          </View>
          <Button
            testID="meal-plan-cancel"
            variant="link"
            label="Cancelar"
            onPress={close}
          />
        </View>

        {current ? (
          <View className="mt-6 border-t border-border-default pt-4">
            {confirmingClear ? (
              <View className="flex-row items-center justify-between">
                <Text className="text-text-secondary">
                  ¿La quito desde hoy?
                </Text>
                <View className="flex-row items-center gap-5">
                  <Button
                    testID="meal-plan-clear-cancel"
                    variant="link"
                    label="No"
                    accessibilityLabel="No quitarla"
                    onPress={() => setConfirmingClear(false)}
                  />
                  <Button
                    testID="meal-plan-clear-confirm"
                    variant="link"
                    tone="danger"
                    label="Sí, quítala"
                    successLabel="Quitada"
                    errorLabel="No se ha podido quitar"
                    onPress={clear}
                  />
                </View>
              </View>
            ) : (
              <Button
                testID="meal-plan-clear"
                variant="link"
                tone="danger"
                label="Quitar la pauta"
                onPress={() => setConfirmingClear(true)}
              />
            )}
          </View>
        ) : null}
        <View className="mb-4" />
      </Group>
    );
  }

  const described = current ? describePlan(current, settings.timeFormat) : null;

  return (
    <Group testID="profile-group-meals" title="Alimentación">
      {mine?.error && !current ? (
        <>
          <ErrorNote testID="profile-meals-error" message={mine.error} />
          <View className="mb-5">
            <Button
              testID="profile-meals-retry"
              variant="outlined"
              label="Reintentar"
              onPress={() => setAttempt((n) => n + 1)}
            />
          </View>
        </>
      ) : (
        <>
          {described ? (
            <>
              <Row
                label="Qué come"
                testID="profile-meals-kind"
                value={described.kind}
              />
              {described.kibble ? (
                <Row
                  label="Pienso"
                  testID="profile-meals-kibble"
                  value={described.kibble}
                />
              ) : null}
              {described.fresh ? (
                <Row
                  label="Comida"
                  testID="profile-meals-fresh"
                  value={described.fresh}
                />
              ) : null}
              <Row
                label="Tomas"
                testID="profile-meals-slots"
                value={described.slots}
              />
            </>
          ) : (
            <>
              <Row
                label="Pauta de comidas"
                testID="profile-meals-none"
                muted
                value={mine ? "Sin pauta" : "…"}
              />
              <Text className="-mt-1 mb-5 text-xs text-text-tertiary">
                Con una pauta, el diario pregunta por cada toma del día.
              </Text>
            </>
          )}
          <View className="mb-5">
            <Button
              testID="profile-edit-meals"
              variant="outlined"
              icon={Pencil}
              label={
                current
                  ? "Editar la pauta de comidas"
                  : "Definir la pauta de comidas"
              }
              disabled={!mine}
              onPress={open}
            />
          </View>
        </>
      )}
    </Group>
  );
}
