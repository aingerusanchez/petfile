import { CalendarDays, Pill, Trash2, X } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { formatClock, parseClock } from "../../lib/clock";
import { formatTimeOfDay } from "../../lib/events";
import {
  addTime,
  deleteMedicine,
  draftFromMedicine,
  MAX_DOSES,
  MEDICINE_AMOUNT_LIMIT,
  MEDICINE_NAME_LIMIT,
  MEDICINE_NOTE_LIMIT,
  removeTime,
  saveMedicine,
  validateMedicine,
  type Medicine,
  type MedicineDraft,
} from "../../lib/doses";
import { useSettings } from "../../lib/settings";
import { Button } from "./Button";
import { Chip, ChipGroup } from "./Chip";
import { ConfirmDialog } from "./ConfirmDialog";
import { DateField } from "./DateField";
import { FormActions } from "./FormActions";
import { IconAction } from "./IconAction";
import { MarkdownHelp } from "./MarkdownHelp";
import { Segmented } from "./Segmented";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { TimePicker } from "./TimePicker";
import { colors } from "./tokens";

/**
 * One medicine of an illness's course: written and corrected.
 *
 * **Contents only**: it goes inside the illness's own sheet, which changes
 * what it shows instead of stacking a second one.
 */
export function MedicineForm({
  petId,
  illnessId,
  startedOn,
  existing,
  onDone,
  onCancel,
  onFailed,
}: {
  petId: string;
  illnessId: string;
  /** The illness's day, where a new course starts. */
  startedOn: string;
  existing: Medicine | null;
  onDone: (message: string) => void;
  onCancel: () => void;
  onFailed: (message: string) => void;
}) {
  const [stored] = useState(() => draftFromMedicine(existing, startedOn));
  const [draft, setDraft] = useState(stored);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { settings } = useSettings();

  const hours = draft.times.filter((time) => time !== null).length;
  /** The hours that read as one, in the order of the day. */
  const starts = draft.times
    .flatMap((time, index) => {
      const clock = time === null ? null : parseClock(time);
      return clock
        ? [{ slot: index + 1, at: clock.hour * 60 + clock.minute }]
        : [];
    })
    .sort((a, b) => a.at - b.at)
    .filter((one, index, all) => one.at !== all[index - 1]?.at);
  // Nothing chosen, and a choice whose hour is gone, are the earliest.
  const firstSlot = starts.some((one) => one.slot === draft.firstSlot)
    ? draft.firstSlot
    : starts[0]?.slot;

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

    const { error } = await saveMedicine(
      petId,
      illnessId,
      draft,
      existing ?? undefined,
    );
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
                <IconAction
                  testID={`medicine-time-remove-${index}`}
                  icon={X}
                  color={colors.textTertiary}
                  label={`Quitar la toma ${number}`}
                  onPress={() =>
                    change({
                      times: removeTime(draft.times, index),
                      // Its place may be taken by another hour later.
                      firstSlot:
                        draft.firstSlot === index + 1 ? null : draft.firstSlot,
                    })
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
      {starts.length > 1 ? (
        <ChipGroup label="EL PRIMER DÍA EMPIEZA CON LA TOMA DE LAS">
          {starts.map(({ slot, at }, index) => (
            <Chip
              key={slot}
              testID={`medicine-first-${slot}`}
              label={formatTimeOfDay(
                new Date(2000, 0, 1, 0, at),
                settings.timeFormat,
              )}
              selected={slot === firstSlot}
              onPress={() => change({ firstSlot: index === 0 ? null : slot })}
            />
          ))}
        </ChipGroup>
      ) : null}
      <Segmented
        label="Cómo acaba"
        options={[
          {
            value: "days",
            label: "Días",
            icon: CalendarDays,
            testID: "medicine-span-days",
          },
          {
            value: "doses",
            label: "Tomas",
            icon: Pill,
            testID: "medicine-span-doses",
          },
        ]}
        value={draft.span}
        // Seven days are not seven doses, so the number does not travel.
        onChange={(span) => {
          if (span !== draft.span) change({ span, count: "" });
        }}
        className="mb-3"
      />
      <TextField
        testID="medicine-count"
        label={draft.span === "days" ? "CUÁNTOS DÍAS" : "CUÁNTAS TOMAS"}
        value={draft.count}
        onChangeText={(count) => change({ count })}
        placeholder="vacío: hasta que la termines"
        keyboardType="number-pad"
        maxLength={3}
        error={errors.count}
      />
      <TextField
        testID="medicine-note"
        multiline
        label="NOTA"
        value={draft.note}
        onChangeText={(note) => change({ note })}
        placeholder="Con la comida, 4 h después de la pastilla"
        limit={MEDICINE_NOTE_LIMIT}
        corner={<MarkdownHelp testID="medicine-note-help" />}
      />

      {existing ? (
        // Above the footer and to the left, away from Guardar.
        <View className="mb-[16px] flex-row flex-wrap items-center gap-5">
          <Button
            testID="medicine-delete"
            variant="link"
            tone="danger"
            icon={Trash2}
            label="Borrar"
            accessibilityLabel="Borrar esta medicación"
            onPress={() => setConfirmingDelete(true)}
          />
        </View>
      ) : null}

      <FormActions
        saveTestID="medicine-save"
        saveLabel="Guardar"
        errorLabel="No se ha podido guardar"
        disabled={JSON.stringify(draft) === JSON.stringify(stored)}
        onSave={save}
        onCancel={onCancel}
      />

      {existing && confirmingDelete ? (
        <ConfirmDialog
          testID="medicine-delete"
          tone="danger"
          title={`¿Borrar ${existing.name}?`}
          body={
            existing.given.length > 0
              ? "El diario deja de pedirla. Las tomas dadas se quedan."
              : "El diario deja de pedirla."
          }
          confirmLabel="Borrar"
          successLabel="Borrada"
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={async () => {
            const { error } = await deleteMedicine(existing.id, petId);
            if (error) return error;
            onDone("Medicación borrada");
            return null;
          }}
        />
      ) : null}
    </>
  );
}
