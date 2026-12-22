import { useState } from "react";
import { View } from "react-native";
import { formatClock, parseClock } from "../../lib/clock";
import {
  addTime,
  draftFromMedicine,
  endMedicine,
  MAX_DOSES,
  MEDICINE_AMOUNT_LIMIT,
  MEDICINE_NAME_LIMIT,
  removeTime,
  saveMedicine,
  validateMedicine,
  type Medicine,
  type MedicineDraft,
} from "../../lib/doses";
import { dateKey } from "../../lib/treatments";
import { Button } from "./Button";
import { DateField } from "./DateField";
import { FormActions } from "./FormActions";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { TimePicker } from "./TimePicker";

/**
 * One medicine of an illness's course: written, corrected and ended.
 *
 * **Contents only**: it goes inside the illness's own sheet, which changes
 * what it shows instead of stacking a second one.
 */
export function MedicineForm({
  petId,
  illnessId,
  today,
  existing,
  onDone,
  onCancel,
  onFailed,
}: {
  petId: string;
  illnessId: string;
  today: Date;
  existing: Medicine | null;
  onDone: (message: string) => void;
  onCancel: () => void;
  onFailed: (message: string) => void;
}) {
  const [stored] = useState(() => draftFromMedicine(existing, today));
  const [draft, setDraft] = useState(stored);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmingEnd, setConfirmingEnd] = useState(false);

  const todayKey = dateKey(today);
  const hours = draft.times.filter((time) => time !== null).length;
  // One that is already over has nothing left to end.
  const running =
    existing && (!existing.endsOn || existing.endsOn >= todayKey)
      ? existing
      : null;
  const begun = !!running && running.startsOn < todayKey;

  const change = (patch: Partial<MedicineDraft>) => {
    setDraft((held) => ({ ...held, ...patch }));
    setErrors({});
  };
  // By position, which is what a given dose points at.
  const changeTime = (index: number, value: string) =>
    change({
      times: draft.times.map((time, at) => (at === index ? value : time)),
    });

  const save = async () => {
    const found = validateMedicine(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return false;

    const { error } = await saveMedicine(petId, illnessId, draft, existing?.id);
    if (error) {
      onFailed(error);
      return false;
    }
    onDone(existing ? "Medicación actualizada" : "Medicación apuntada");
    return true;
  };

  return (
    <>
      <Text
        accessibilityRole="header"
        className="mb-5 font-bold text-lg text-text-primary"
      >
        {existing ? "Editar medicación" : "Añadir medicación"}
      </Text>

      <TextField
        testID="medicine-name"
        label="MEDICACIÓN"
        value={draft.name}
        onChangeText={(name) => change({ name })}
        placeholder="Flora"
        maxLength={MEDICINE_NAME_LIMIT}
        error={errors.name}
        required
      />
      <TextField
        testID="medicine-amount"
        label="CANTIDAD"
        value={draft.amount}
        onChangeText={(amount) => change({ amount })}
        placeholder="1 sobre"
        maxLength={MEDICINE_AMOUNT_LIMIT}
      />

      {draft.times.map((time, index) => {
        if (time === null) return null;
        // What the reader counts, which skips the gaps.
        const number =
          draft.times.slice(0, index).filter((one) => one !== null).length + 1;
        return (
          <View key={index} className="flex-row items-end gap-3">
            <View className="min-w-0 flex-1">
              <TextField
                testID={`medicine-time-${index}`}
                label={hours > 1 ? `HORA ${number}` : "HORA"}
                value={time}
                onChangeText={(value) => changeTime(index, value)}
                // Normalised on blur and never while typing: a focused field
                // on Android ignores a value rewritten under it.
                onBlur={() => {
                  const clock = parseClock(time);
                  if (clock) changeTime(index, formatClock(clock));
                }}
                trailing={
                  <TimePicker
                    testID={`medicine-time-${index}-picker`}
                    label={`Hora de la toma ${number}`}
                    value={time}
                    onChange={(value) => changeTime(index, value)}
                  />
                }
                placeholder="09:15"
                keyboardType="number-pad"
                maxLength={5}
                error={errors[`time-${index}`]}
                required
              />
            </View>
            {hours > 1 ? (
              <View className="mb-5">
                <Button
                  testID={`medicine-time-remove-${index}`}
                  variant="link"
                  tone="danger"
                  label="Quitar"
                  accessibilityLabel={`Quitar la toma ${number}`}
                  onPress={() =>
                    change({ times: removeTime(draft.times, index) })
                  }
                />
              </View>
            ) : null}
          </View>
        );
      })}
      {hours < MAX_DOSES ? (
        <View className="-mt-2 mb-3 items-start">
          <Button
            testID="medicine-time-add"
            variant="link"
            label="Añadir otra hora"
            onPress={() => change({ times: addTime(draft.times, "") })}
          />
        </View>
      ) : null}

      <DateField
        testID="medicine-starts"
        title="¿Desde qué día?"
        label="DESDE"
        value={draft.startsOn}
        onChange={(startsOn) => change({ startsOn })}
        reach="any"
        error={errors.startsOn}
        required
      />
      <TextField
        testID="medicine-days"
        label="CUÁNTOS DÍAS"
        value={draft.days}
        onChangeText={(days) => change({ days })}
        placeholder="vacío: hasta que la termines"
        keyboardType="number-pad"
        maxLength={3}
        error={errors.days}
      />

      <FormActions
        saveTestID="medicine-save"
        saveLabel="Guardar"
        errorLabel="No se ha podido guardar"
        disabled={JSON.stringify(draft) === JSON.stringify(stored)}
        onSave={save}
        onCancel={onCancel}
      />

      {running ? (
        <View className="mt-6 border-t border-border-default pt-4">
          {confirmingEnd ? (
            <>
              <Text className="mb-2 text-xs text-text-secondary">
                {begun
                  ? "Su último día habrá sido ayer."
                  : "No llega a tener ningún día anterior, así que se borra."}{" "}
                Las tomas dadas se quedan en el diario.
              </Text>
              <View className="flex-row items-center justify-between">
                <Text className="text-text-secondary">¿La termino?</Text>
                <View className="flex-row items-center gap-5">
                  <Button
                    variant="link"
                    label="No"
                    accessibilityLabel="No terminarla"
                    onPress={() => setConfirmingEnd(false)}
                  />
                  <Button
                    testID="medicine-end-confirm"
                    variant="link"
                    tone="danger"
                    label="Sí, termínala"
                    successLabel="Terminada"
                    errorLabel="No se ha podido terminar"
                    onPress={async () => {
                      const { error } = await endMedicine(
                        running,
                        petId,
                        today,
                      );
                      if (error) {
                        onFailed(error);
                        return false;
                      }
                      onDone(
                        begun ? "Medicación terminada" : "Medicación borrada",
                      );
                      return true;
                    }}
                  />
                </View>
              </View>
            </>
          ) : (
            <Button
              testID="medicine-end"
              variant="link"
              tone="danger"
              label="Terminar"
              onPress={() => setConfirmingEnd(true)}
            />
          )}
        </View>
      ) : null}
    </>
  );
}
