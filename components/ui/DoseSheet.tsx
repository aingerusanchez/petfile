import { useState } from "react";
import { View } from "react-native";
import { formatClock, parseClock } from "../../lib/clock";
import { doseInstant, doseLabel, type Dose } from "../../lib/doses";
import { formatTimeOfDay, validateEvent } from "../../lib/events";
import { NOTE_LIMIT } from "../../lib/limit";
import { fromDateKey } from "../../lib/treatments";
import { FormActions } from "./FormActions";
import { Markdown } from "./Markdown";
import { MarkdownHelp } from "./MarkdownHelp";
import { Sheet } from "./Sheet";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { TimePicker } from "./TimePicker";

/** The planned hour, or the current one while the planned has not come. */
function proposedTime(dose: Dose): string {
  const day = fromDateKey(dose.day) as Date;
  const planned = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    0,
    dose.at,
  );
  const now = new Date();
  // Always 24 h: a number pad cannot type a meridiem.
  return formatTimeOfDay(planned > now ? now : planned);
}

/**
 * The sheet behind a dose still to be given: at what hour, and a note.
 *
 * **It asks for the hour** because marking late must not file the dose at the
 * hour of marking. A typed hour is read on the course's day or the next, and
 * the sheet says which when it is the next: see `doseInstant`.
 */
export function DoseSheet({
  dose,
  dayLabel,
  onClose,
  onSave,
}: {
  dose: Dose;
  /** Said under the title on any day but today, like the entry's sheet. */
  dayLabel: string | null;
  onClose: () => void;
  onSave: (at: Date, note: string) => Promise<boolean>;
}) {
  const [time, setTime] = useState(() => proposedTime(dose));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const read = doseInstant(time, dose, new Date());

  const save = async () => {
    // Read again at the press: the sheet may have been open a while.
    const instant = doseInstant(time, dose, new Date());
    if (!instant) {
      setError("Escríbela como 09:15");
      return false;
    }
    const refused = validateEvent({
      kind: "medication",
      occurredAt: instant.at,
    }).occurredAt;
    setError(refused ?? null);
    return refused ? false : onSave(instant.at, note);
  };

  return (
    <Sheet onClose={onClose} testID="dose-sheet" scrimTestID="dose-scrim">
      <>
        <Text
          testID="dose-title"
          accessibilityRole="header"
          className="mb-5 font-bold text-xl text-text-primary"
        >
          {doseLabel(dose)}
        </Text>
        {dayLabel ? (
          <Text testID="dose-day" className="-mt-3 mb-5 text-text-tertiary">
            {dayLabel}
          </Text>
        ) : null}

        {dose.medicineNote && !dose.given ? (
          <View testID="dose-medicine-note" className="mb-5">
            <Markdown
              text={dose.medicineNote}
              className="text-xs text-text-tertiary"
              compact
            />
          </View>
        ) : null}

        <TextField
          testID="dose-time"
          trailing={
            <TimePicker
              testID="dose-time-picker"
              label="Hora"
              value={time}
              onChange={setTime}
            />
          }
          label="Hora"
          value={time}
          onChangeText={setTime}
          onBlur={() => {
            const clock = parseClock(time);
            if (clock) setTime(formatClock(clock));
          }}
          placeholder="09:15 o 915"
          error={error}
          keyboardType="number-pad"
          maxLength={5}
          className={read?.nextDay ? "mb-2" : undefined}
        />
        {read?.nextDay ? (
          <Text
            testID="dose-next-day"
            accessibilityLiveRegion="polite"
            className="mb-5 text-text-secondary"
          >
            Del día siguiente
          </Text>
        ) : null}

        <TextField
          testID="dose-note"
          multiline
          label="Nota"
          value={note}
          onChangeText={setNote}
          placeholder="¿Algo que contar?"
          limit={NOTE_LIMIT}
          corner={<MarkdownHelp testID="dose-note-help" />}
        />

        <FormActions
          saveLabel="Apuntar"
          successLabel="Apuntado"
          // Short: this button is half a row.
          errorLabel="Sin guardar"
          disabled={false}
          onSave={save}
          onCancel={onClose}
          saveTestID="dose-save"
          cancelTestID="dose-cancel"
        />
      </>
    </Sheet>
  );
}
