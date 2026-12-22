import {
  Footprints,
  Pill,
  Thermometer,
  TriangleAlert,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import type { EventKind } from "../../lib/events";
import { colors } from "./tokens";

/**
 * A glyph and, for the two kinds that stand out, a tone per kind of entry.
 *
 * The diary and the search read the same table, so an incident is the same red
 * triangle in both. `tone` is absent for the everyday kinds, which stay in
 * their column's own colour.
 */
export const EVENT_ICONS: Record<
  EventKind,
  { icon: LucideIcon; tone?: string }
> = {
  walk: { icon: Footprints },
  meal: { icon: UtensilsCrossed },
  medication: { icon: Pill, tone: colors.warning },
  incident: { icon: TriangleAlert, tone: colors.error },
};

/** An illness, red like the incident: both are out of the ordinary. */
export const ILLNESS_ICON = { icon: Thermometer, tone: colors.error };
