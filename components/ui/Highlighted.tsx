import { splitByMatches, type Range } from "../../lib/text";
import { Text } from "./Text";

/**
 * How a match is marked. Both styles work; the choice is this one constant.
 * Titles are already `font-semibold`, so `"weight"` is invisible there and
 * `"background"` needs the `highlight` token.
 */
export const HIGHLIGHT: "weight" | "background" = "background";

/** The text with the ranges a search matched marked. */
export function Highlighted({
  text,
  matches,
  className,
  numberOfLines,
}: {
  text: string;
  matches: Range[];
  className?: string;
  numberOfLines?: number;
}) {
  return (
    <Text className={className} numberOfLines={numberOfLines}>
      {splitByMatches(text, matches).map((part, i) =>
        part.match ? (
          <Text
            key={i}
            className={
              HIGHLIGHT === "weight"
                ? "font-semibold text-text-primary"
                : "bg-highlight"
            }
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}
