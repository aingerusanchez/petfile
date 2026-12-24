import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { formatSpokenDate } from "../../lib/dates";
import { NOTE_LIMIT } from "../../lib/limit";
import { fromDateKey } from "../../lib/treatments";
import {
  deleteWeight,
  formatWeight,
  measuredKey,
  parseWeight,
  saveWeight,
  weightInput,
  type PetWeightRow,
} from "../../lib/weights";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { DateField } from "./DateField";
import { MarkdownHelp } from "./MarkdownHelp";
import { Sheet } from "./Sheet";
import { Text } from "./Text";
import { TextField } from "./TextField";

/**
 * Apuntar o corregir una pesada.
 *
 * **Vive aquí y no dentro de una pantalla** porque la abren dos: la tarjeta
 * de Salud, que apunta la de hoy, y el historial completo, que corrige
 * cualquiera. Mientras solo la abría una estuvo bien donde estaba; en cuanto
 * la abren dos, la regla de la casa es que la UI compartida está en
 * `components/ui/`.
 */
export function WeightSheet({
  petId,
  today,
  existing,
  onClose,
  onSaved,
  onFailed,
}: {
  petId: string;
  today: Date;
  existing: PetWeightRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [on, setOn] = useState<string | null>(
    existing?.measured_on ?? measuredKey(today),
  );
  const [value, setValue] = useState(
    existing ? weightInput(existing.grams) : "",
  );
  const [note, setNote] = useState(existing?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const grams = parseWeight(value);
  // Nothing to save until there is a weight — and on an existing one, until it
  // differs from what is stored, which is the profile's own rule.
  const changed = existing
    ? grams !== existing.grams ||
      on !== existing.measured_on ||
      note.trim() !== (existing.note ?? "")
    : grams !== null;

  const save = async () => {
    const day = on ? fromDateKey(on) : null;
    if (grams === null || !day) {
      setError("¿Cuánto pesa?");
      return false;
    }

    const { error: failure } = await saveWeight(petId, {
      measuredOn: day,
      grams,
      note,
    });
    if (failure) {
      onFailed(failure);
      return false;
    }

    // **Corregir el día deja la pesada original donde estaba, si nadie la
    // quita.** `saveWeight` escribe con `upsert` sobre `(pet_id,
    // measured_on)`, que es lo correcto para que reescribir el peso de un día
    // no sea un error de restricción — pero significa que mover una pesada de
    // día la *copia*: el día nuevo gana una y el viejo conserva la suya. El
    // historial enseñaba entonces dos pesadas iguales y un cambio inventado
    // entre ellas. Se borra la de origen, y solo después de que la nueva haya
    // entrado, para que un fallo a medias no se lleve el dato.
    if (existing && existing.measured_on !== measuredKey(day)) {
      const { error: leftover } = await deleteWeight(existing.id);
      if (leftover) {
        onFailed(leftover);
        return false;
      }
    }

    onSaved("Peso apuntado");
    return true;
  };

  return (
    <Sheet onClose={onClose} testID="weight-sheet">
      <Text
        accessibilityRole="header"
        className="mb-5 font-bold text-lg text-text-primary"
      >
        {existing ? "Corregir el peso" : "Anotar peso"}
      </Text>

      <View className="mb-5">
        <DateField
          testID="weight-day"
          title="¿Qué día le pesasteis?"
          label="DÍA"
          value={on}
          onChange={setOn}
        />
      </View>

      <View className="mb-5">
        <TextField
          testID="weight-value"
          label="PESO"
          suffix="kg"
          suffixLabel="kilos"
          value={value}
          onChangeText={(text) => {
            setValue(text);
            setError(null);
          }}
          keyboardType="decimal-pad"
          placeholder="12,4"
          error={error}
          required
        />
      </View>

      <TextField
        testID="weight-note"
        multiline
        label="NOTA"
        value={note}
        onChangeText={setNote}
        placeholder="¿Algo que contar?"
        limit={NOTE_LIMIT}
        corner={<MarkdownHelp testID="weight-note-help" />}
      />

      {existing ? (
        // Above the footer and to the left, away from Guardar.
        <View className="mb-[16px] flex-row flex-wrap items-center gap-5">
          <Button
            testID="weight-delete"
            variant="link"
            tone="danger"
            icon={Trash2}
            label="Borrar"
            accessibilityLabel="Borrar este peso"
            onPress={() => setConfirmingDelete(true)}
          />
        </View>
      ) : null}

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button label="Cancelar" variant="secondary" onPress={onClose} />
        </View>
        <View className="flex-1">
          <Button
            testID="weight-save"
            variant="primary"
            label="Guardar"
            successLabel="Apuntado"
            errorLabel="No se ha podido guardar"
            disabled={!changed}
            onPress={save}
          />
        </View>
      </View>

      {existing && confirmingDelete ? (
        <ConfirmDialog
          testID="weight-delete"
          tone="danger"
          title="¿Borrar este peso?"
          body={`${formatWeight(existing.grams)}, el ${formatSpokenDate(existing.measured_on)}. Desaparece también de la gráfica.`}
          confirmLabel="Borrar"
          successLabel="Borrado"
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={async () => {
            const { error: failure } = await deleteWeight(existing.id);
            if (failure) return failure;
            onSaved("Peso borrado");
            return null;
          }}
        />
      ) : null}
    </Sheet>
  );
}
