import {
  OctagonMinus,
  Pencil,
  Trash2,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { formatSpokenDate } from "../../lib/dates";
import {
  courseEnding,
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
import { ConfirmDialog } from "./ConfirmDialog";
import { DateField } from "./DateField";
import { FieldLabel } from "./FieldLabel";
import { FormActions } from "./FormActions";
import { Markdown } from "./Markdown";
import { MarkdownHelp } from "./MarkdownHelp";
import { MedicineForm } from "./MedicineForm";
import { Sheet } from "./Sheet";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { colors, TOUCH_TARGET } from "./tokens";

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
  const asked = course?.find(
    (one) => one.id === ending && !isCourseOver(one, dateKey(today)),
  );
  const deletes = asked ? courseEnding(asked, today).kind === "delete" : false;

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
          <Text className="mb-5 text-xs text-balance text-text-tertiary">
            No se ha podido leer la pauta.
          </Text>
        ) : course && (course.length > 0 || canEdit) ? (
          <View className="mb-5">
            {course.length > 0 ? <FieldLabel>MEDICACIÓN</FieldLabel> : null}
            {course.map((one) => {
              const over = isCourseOver(one, dateKey(today));
              return (
                <View key={one.id} testID={`illness-medicine-${one.id}`}>
                  <View className="flex-row items-center gap-3">
                    <View className="min-w-0 flex-1 py-2">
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
                      <View className="flex-row items-center">
                        {over ? null : (
                          <RowAction
                            testID={`medicine-end-${one.id}`}
                            icon={OctagonMinus}
                            color={colors.warning}
                            label={`Terminar ${one.name}`}
                            onPress={() => setEnding(one.id)}
                          />
                        )}
                        <RowAction
                          testID={`medicine-edit-${one.id}`}
                          icon={Pencil}
                          label={`Editar ${one.name}`}
                          onPress={() => {
                            setEnding(null);
                            setMedicine(one);
                          }}
                        />
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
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

        {asked ? (
          <ConfirmDialog
            testID="medicine-end"
            tone={deletes ? "danger" : "warning"}
            title={`¿${deletes ? "Borrar" : "Terminar"} ${asked.name}?`}
            body={endingWords(asked, today, settings.timeFormat)}
            confirmLabel={deletes ? "Borrar" : "Terminar"}
            successLabel={deletes ? "Borrada" : "Terminada"}
            onCancel={() => setEnding(null)}
            onConfirm={async () => {
              const { error, deleted } = await endMedicine(asked, petId, today);
              if (error) return error;
              setEnding(null);
              onChanged(
                deleted ? "Medicación borrada" : "Medicación terminada",
              );
              return null;
            }}
          />
        ) : null}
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

      {shown ? (
        // Above the footer and to the left, away from Guardar.
        <View className="mb-[16px] flex-row flex-wrap items-center gap-5">
          <Button
            testID="illness-delete"
            variant="link"
            tone="danger"
            icon={Trash2}
            label="Borrar"
            accessibilityLabel="Borrar esta enfermedad"
            onPress={() => setConfirmingDelete(true)}
          />
        </View>
      ) : null}

      <FormActions
        saveTestID="illness-save"
        saveLabel="Guardar"
        errorLabel="No se ha podido guardar"
        disabled={!changed}
        onSave={save}
        // A new one has nothing to go back to.
        onCancel={shown ? () => setDraft(null) : onClose}
      />

      {shown && confirmingDelete ? (
        <ConfirmDialog
          testID="illness-delete"
          tone="danger"
          title="¿Borrar esta enfermedad?"
          // Said unless the course is known to be empty.
          body={
            course?.length === 0
              ? "No se puede deshacer."
              : "Se borra también su pauta. Las tomas dadas se quedan en el diario. No se puede deshacer."
          }
          confirmLabel="Borrar"
          successLabel="Borrada"
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={async () => {
            const { error } = await deleteIllness(shown.id);
            if (error) return error;
            onDeleted("Enfermedad borrada");
            return null;
          }}
        />
      ) : null}
    </Sheet>
  );
}

/** A course's action, icon alone: the name is spoken. */
function RowAction({
  testID,
  icon: Icon,
  label,
  color = colors.accent,
  onPress,
}: {
  testID: string;
  icon: LucideIcon;
  color?: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
      className="items-center justify-center active:opacity-70"
    >
      <Icon size={20} color={color} />
    </Pressable>
  );
}
