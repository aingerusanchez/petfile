import { useState } from "react";
import { View } from "react-native";
import { formatSpokenDate } from "../../lib/dates";
import {
  courseLine,
  doseLabel,
  endingWords,
  endMedicine,
  isCourseOver,
  type Medicine,
} from "../../lib/doses";
import {
  deleteIllness,
  draftFromIllness,
  ILLNESS_DESCRIPTION_LIMIT,
  ILLNESS_TITLE_LIMIT,
  saveIllness,
  validateIllness,
  type IllnessDraft,
  type PetIllnessRow,
} from "../../lib/illnesses";
import { useSettings } from "../../lib/settings";
import { dateKey } from "../../lib/treatments";
import { Button } from "./Button";
import { DateField } from "./DateField";
import { FieldLabel } from "./FieldLabel";
import { FormActions } from "./FormActions";
import { Markdown } from "./Markdown";
import { MarkdownHelp } from "./MarkdownHelp";
import { MedicineForm } from "./MedicineForm";
import { Sheet } from "./Sheet";
import { Text } from "./Text";
import { TextField } from "./TextField";

/**
 * One illness and its course: read, written and deleted in the same sheet.
 *
 * **It opens to read**, unlike the treatment's. At nine in the evening the
 * gesture is following the vet's schedule, and a form would show it as raw
 * Markdown; correcting it is what «Editar» is for. Only a new one starts on
 * the form, because there is nothing to read yet.
 */
export function IllnessSheet({
  petId,
  today,
  existing,
  medicines,
  canEdit,
  onClose,
  onChanged,
  onDeleted,
  onFailed,
}: {
  petId: string;
  today: Date;
  existing: PetIllnessRow | null;
  /**
   * Every course of the pet. Null while unread, `"failed"` when it could not
   * be: neither is «no medicines».
   */
  medicines: Medicine[] | "failed" | null;
  canEdit: boolean;
  onClose: () => void;
  /** Saved: the sheet stays open, showing what was written. */
  onChanged: (message: string) => void;
  onDeleted: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  // The sheet's own copy: after a new one is saved the parent still says
  // `null`, and after a correction its list is a read behind.
  const [shown, setShown] = useState(existing);
  const [draft, setDraft] = useState<IllnessDraft | null>(() =>
    existing ? null : draftFromIllness(null, today),
  );
  const [errors, setErrors] = useState<ReturnType<typeof validateIllness>>({});
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  /** The course's form, which takes the sheet over while it is open. */
  const [medicine, setMedicine] = useState<Medicine | "new" | null>(null);
  /** The course being asked about ending: one at a time. */
  const [ending, setEnding] = useState<string | null>(null);
  const { settings } = useSettings();

  const course = Array.isArray(medicines)
    ? medicines.filter((one) => one.illnessId === shown?.id)
    : null;

  if (shown && medicine) {
    return (
      <Sheet onClose={onClose} testID="illness-sheet">
        <MedicineForm
          petId={petId}
          illnessId={shown.id}
          startedOn={shown.started_on}
          existing={medicine === "new" ? null : medicine}
          onDone={(message) => {
            setMedicine(null);
            onChanged(message);
          }}
          onCancel={() => setMedicine(null)}
          onFailed={onFailed}
        />
      </Sheet>
    );
  }

  // No draft is the reading face, and only a stored row has one.
  if (shown && !draft) {
    return (
      <Sheet onClose={onClose} testID="illness-sheet">
        <Text
          accessibilityRole="header"
          className="mb-1 font-bold text-lg text-text-primary"
        >
          {shown.title}
        </Text>
        <Text className="mb-5 text-xs text-text-tertiary">
          Desde el {formatSpokenDate(shown.started_on)}
        </Text>
        {shown.description ? (
          <View className="mb-5">
            <Markdown text={shown.description} />
          </View>
        ) : null}

        {medicines === "failed" ? (
          <Text className="mb-5 text-xs text-text-tertiary">
            No se ha podido leer la pauta.
          </Text>
        ) : course && (course.length > 0 || canEdit) ? (
          <View className="mb-5">
            {course.length > 0 ? <FieldLabel>MEDICACIÓN</FieldLabel> : null}
            {course.map((one) => (
              <View key={one.id} testID={`illness-medicine-${one.id}`}>
                {/* The links drop to their own line where they do not fit: a
                    narrow phone at a large font. */}
                <View className="flex-row flex-wrap items-center justify-between gap-x-3">
                  <View className="min-w-0 shrink grow basis-[160px] py-2">
                    <Text className="font-semibold text-text-primary">
                      {doseLabel(one)}
                    </Text>
                    <Text className="text-xs text-text-tertiary">
                      {courseLine(one, dateKey(today), settings.timeFormat)}
                    </Text>
                    {one.note ? (
                      <Markdown
                        text={one.note}
                        className="text-xs text-text-tertiary"
                        compact
                      />
                    ) : null}
                  </View>
                  {canEdit ? (
                    <View className="flex-row items-center gap-5">
                      <Button
                        variant="link"
                        label="Editar"
                        accessibilityLabel={`Editar ${one.name}`}
                        onPress={() => {
                          setEnding(null);
                          setMedicine(one);
                        }}
                      />
                      {isCourseOver(one, dateKey(today)) ? null : (
                        <Button
                          testID={`medicine-end-${one.id}`}
                          variant="link"
                          tone="danger"
                          label="Terminar"
                          accessibilityLabel={`Terminar ${one.name}`}
                          onPress={() => setEnding(one.id)}
                        />
                      )}
                    </View>
                  ) : null}
                </View>
                {ending === one.id && !isCourseOver(one, dateKey(today)) ? (
                  <View className="mb-3">
                    <Text className="mb-2 text-xs text-text-secondary">
                      {endingWords(one, today, settings.timeFormat)}
                    </Text>
                    <View className="flex-row items-center justify-between">
                      <Text className="text-text-secondary">¿La termino?</Text>
                      <View className="flex-row items-center gap-5">
                        <Button
                          variant="link"
                          label="No"
                          accessibilityLabel="No terminarla"
                          onPress={() => setEnding(null)}
                        />
                        <Button
                          testID="medicine-end-confirm"
                          variant="link"
                          tone="danger"
                          label="Sí, termínala"
                          successLabel="Terminada"
                          errorLabel="No se ha podido terminar"
                          onPress={async () => {
                            const { error, deleted } = await endMedicine(
                              one,
                              petId,
                              today,
                            );
                            if (error) {
                              onFailed(error);
                              return false;
                            }
                            setEnding(null);
                            onChanged(
                              deleted
                                ? "Medicación borrada"
                                : "Medicación terminada",
                            );
                            return true;
                          }}
                        />
                      </View>
                    </View>
                  </View>
                ) : null}
              </View>
            ))}
            {canEdit ? (
              <View className="items-start">
                <Button
                  testID="illness-medicine-add"
                  variant="link"
                  label="Añadir medicación"
                  onPress={() => setMedicine("new")}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button testID="illness-close" label="Cerrar" onPress={onClose} />
          </View>
          {canEdit ? (
            <View className="flex-1">
              <Button
                testID="illness-edit"
                label="Editar"
                onPress={() => {
                  setErrors({});
                  setConfirmingDelete(false);
                  setEnding(null);
                  setDraft(draftFromIllness(shown, today));
                }}
              />
            </View>
          ) : null}
        </View>
      </Sheet>
    );
  }

  const stored = draftFromIllness(shown, today);
  const form = draft ?? stored;
  const changed =
    form.title.trim() !== stored.title ||
    form.startedOn !== stored.startedOn ||
    form.description.trim() !== stored.description;

  const change = (patch: Partial<IllnessDraft>) => {
    setDraft({ ...form, ...patch });
    setErrors({});
  };

  const save = async () => {
    const found = validateIllness(form, today);
    setErrors(found);
    if (found.title || found.startedOn) return false;

    const { illness, error } = await saveIllness(petId, form, today, shown?.id);
    if (!illness) {
      if (error) onFailed(error);
      return false;
    }
    setShown(illness);
    setDraft(null);
    onChanged(shown ? "Enfermedad actualizada" : "Enfermedad apuntada");
    return true;
  };

  return (
    <Sheet onClose={onClose} testID="illness-sheet">
      <Text
        accessibilityRole="header"
        className="mb-5 font-bold text-lg text-text-primary"
      >
        {shown ? "Editar enfermedad" : "Apuntar enfermedad"}
      </Text>

      <TextField
        testID="illness-title"
        label="QUÉ TIENE"
        value={form.title}
        onChangeText={(title) => change({ title })}
        placeholder="Vómitos y diarrea"
        maxLength={ILLNESS_TITLE_LIMIT}
        error={errors.title}
        required
      />
      <DateField
        testID="illness-on"
        title="¿Qué día empezó?"
        label="DESDE"
        value={form.startedOn}
        onChange={(startedOn) => change({ startedOn })}
        error={errors.startedOn}
        required
      />
      <TextField
        testID="illness-description"
        multiline
        label="QUÉ HA DICHO EL VETERINARIO"
        value={form.description}
        onChangeText={(description) => change({ description })}
        limit={ILLNESS_DESCRIPTION_LIMIT}
        corner={<MarkdownHelp testID="illness-description-help" />}
      />

      <FormActions
        saveTestID="illness-save"
        saveLabel="Guardar"
        errorLabel="No se ha podido guardar"
        disabled={!changed}
        onSave={save}
        // A new one has nothing to go back to.
        onCancel={shown ? () => setDraft(null) : onClose}
      />

      {shown ? (
        <View className="mt-6 border-t border-border-default pt-4">
          {/* Said unless the course is known to be empty. */}
          {confirmingDelete && course?.length !== 0 ? (
            <Text className="mb-2 text-xs text-text-secondary">
              Se borra también su pauta. Las tomas dadas se quedan en el diario.
            </Text>
          ) : null}
          {confirmingDelete ? (
            <View className="flex-row items-center justify-between">
              <Text className="text-text-secondary">¿La borro?</Text>
              <View className="flex-row items-center gap-5">
                <Button
                  variant="link"
                  label="No"
                  accessibilityLabel="No borrarla"
                  onPress={() => setConfirmingDelete(false)}
                />
                <Button
                  testID="illness-delete-confirm"
                  variant="link"
                  tone="danger"
                  label="Sí, bórrala"
                  successLabel="Borrada"
                  errorLabel="No se ha podido borrar"
                  onPress={async () => {
                    const { error } = await deleteIllness(shown.id);
                    if (error) {
                      onFailed(error);
                      return false;
                    }
                    onDeleted("Enfermedad borrada");
                    return true;
                  }}
                />
              </View>
            </View>
          ) : (
            <Button
              testID="illness-delete"
              variant="link"
              tone="danger"
              label="Borrar esta enfermedad"
              onPress={() => setConfirmingDelete(true)}
            />
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
