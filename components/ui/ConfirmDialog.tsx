import { Trash2, TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Button } from "./Button";
import { ErrorNote } from "./ErrorNote";
import { Text } from "./Text";
import { colors } from "./tokens";

/**
 * A question asked over whatever raised it, on a plane of its own.
 *
 * «Cancelar» on the left, the action on the right. A `warning` can be undone
 * and its action is the filled one; a `danger` cannot, so its action is only
 * outlined in red and nothing is filled.
 *
 * **A failure is said here and the dialog stays**: the toast lives under a
 * `Modal` and would not be seen.
 */
export function ConfirmDialog({
  testID,
  tone,
  title,
  body,
  confirmLabel,
  successLabel,
  onCancel,
  onConfirm,
}: {
  testID: string;
  tone: "warning" | "danger";
  title: string;
  /** What confirming does: what is lost, what stays, what stops. */
  body: string;
  confirmLabel: string;
  successLabel: string;
  onCancel: () => void;
  /** Resolves to the failure's sentence, or null. On null the caller closes. */
  onConfirm: () => Promise<string | null>;
}) {
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const danger = tone === "danger";
  const Icon = danger ? Trash2 : TriangleAlert;
  // No way out while the write is on its way: it would land unannounced.
  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={cancel}>
      <View className="flex-1 items-center justify-center">
        {/* A sibling of the panel, as in `Sheet`. */}
        <Pressable
          testID={`${testID}-scrim`}
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          onPress={cancel}
          style={StyleSheet.absoluteFill}
          className="bg-base/80"
        />
        <View
          // Not `testID` alone: a flow's trigger may already carry that.
          testID={`${testID}-dialog`}
          style={{ width: Math.min(width - 40, 400) }}
          className={`rounded-xl border bg-surface p-5 ${
            danger ? "border-error" : "border-warning"
          }`}
        >
          <View className="mb-2 flex-row items-start gap-3">
            <Icon size={24} color={danger ? colors.error : colors.warning} />
            <Text
              accessibilityRole="header"
              className="flex-1 font-bold text-lg text-balance text-text-primary"
            >
              {title}
            </Text>
          </View>
          <Text className="mb-5 text-balance text-text-secondary">{body}</Text>
          {failure ? (
            <ErrorNote testID={`${testID}-failure`} message={failure} />
          ) : null}
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button
                testID={`${testID}-cancel`}
                variant="outlined"
                label="Cancelar"
                disabled={busy}
                onPress={cancel}
              />
            </View>
            <View className="flex-1">
              <Button
                testID={`${testID}-confirm`}
                variant={danger ? "outlined" : "primary"}
                tone={danger ? "danger" : "default"}
                label={confirmLabel}
                successLabel={successLabel}
                // Half a phone wide: the sentence above says what failed.
                errorLabel="Ha fallado"
                onPress={async () => {
                  setBusy(true);
                  setFailure(null);
                  try {
                    const said = await onConfirm();
                    setFailure(said);
                    return said === null;
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
