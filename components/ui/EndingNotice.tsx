import { Trash2, TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import type { CourseEnding } from "../../lib/doses";
import { Button } from "./Button";
import { Text } from "./Text";
import { colors } from "./tokens";

/**
 * What ending a course will do, and the question, read before answering.
 *
 * **Red only where the course is deleted**, which is the one case with no way
 * back: an ended course reopens from «Editar». The focus follows the same
 * line — on the answer that changes something, unless that cannot be undone.
 *
 * The answers are links, and wrap under the question when the line is short.
 */
export function EndingNotice({
  kind,
  words,
  onCancel,
  onConfirm,
}: {
  /** `courseEnding`'s, so there is no second rule about what gets deleted. */
  kind: CourseEnding["kind"];
  words: string;
  onCancel: () => void;
  /** Resolves false when it failed, for the button to say so. */
  onConfirm: () => Promise<boolean>;
}) {
  const deletes = kind === "delete";
  const Icon = deletes ? Trash2 : TriangleAlert;

  return (
    <View
      testID="medicine-end-notice"
      className={`mb-3 flex-row gap-3 rounded-xl border p-3 ${
        deletes ? "border-error" : "border-warning"
      }`}
    >
      <Icon size={20} color={deletes ? colors.error : colors.warning} />
      <View className="min-w-0 flex-1">
        <Text
          accessibilityLiveRegion="polite"
          className="mb-1 text-text-primary"
        >
          {words}
        </Text>
        <View className="flex-row flex-wrap items-center justify-between gap-x-3">
          <Text className="text-text-secondary">
            {deletes ? "¿La borro?" : "¿La termino?"}
          </Text>
          <View className="flex-row items-center gap-5">
            <Button
              testID="medicine-end-cancel"
              variant="link"
              quiet={!deletes}
              label="No"
              accessibilityLabel={deletes ? "No borrarla" : "No terminarla"}
              onPress={onCancel}
            />
            <Button
              testID="medicine-end-confirm"
              variant="link"
              tone={deletes ? "danger" : "default"}
              quiet={deletes}
              label={deletes ? "Sí, bórrala" : "Sí, termínala"}
              successLabel={deletes ? "Borrada" : "Terminada"}
              errorLabel={
                deletes ? "No se ha podido borrar" : "No se ha podido terminar"
              }
              onPress={onConfirm}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
