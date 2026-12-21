import { View } from "react-native";
import { Button } from "./Button";

/**
 * The foot of a form: Cancelar on the left, the save on the right.
 *
 * **One order for the whole app.** The sheets always had this pair in halves,
 * cancel first; the profile's blocks had it the other way round, a wide save
 * on the left and Cancelar as a link in the bottom right corner — which is
 * where the thumb rests, on the one control of the two whose mis-tap costs
 * something. A save is disabled until the form differs, validates before it
 * sends and can be edited again; a cancel throws the form away.
 *
 * **Halves, and both of them buttons.** A link beside a filled button reads as
 * an afterthought and is a smaller target; two boxes of one size say «one of
 * these two», and the fill says which is the one that keeps the work.
 */
export function FormActions({
  saveLabel,
  successLabel = "Guardado",
  errorLabel,
  disabled,
  onSave,
  onCancel,
  saveTestID,
  cancelTestID,
}: {
  saveLabel: string;
  successLabel?: string;
  /** Names the failure: a rejected field reads differently from a lost request. */
  errorLabel: string;
  /** Nothing to save yet: the form is as the stored row left it. */
  disabled: boolean;
  onSave: () => Promise<boolean>;
  onCancel: () => void;
  saveTestID?: string;
  cancelTestID?: string;
}) {
  return (
    <View className="mt-1 flex-row gap-3">
      <View className="flex-1">
        <Button
          testID={cancelTestID}
          variant="secondary"
          label="Cancelar"
          onPress={onCancel}
        />
      </View>
      <View className="flex-1">
        <Button
          testID={saveTestID}
          variant="primary"
          label={saveLabel}
          disabled={disabled}
          successLabel={successLabel}
          errorLabel={errorLabel}
          onPress={onSave}
        />
      </View>
    </View>
  );
}
