import { splitByMatches, type Range } from "../../lib/text";
import { Text } from "./Text";

/**
 * The text with the ranges a search matched marked, by a background: titles
 * are already `font-semibold`, so a heavier weight would not show there.
 */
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
          <Text key={i} className="bg-highlight">
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}
