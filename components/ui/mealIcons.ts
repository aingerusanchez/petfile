import { Beef, Bone, Soup } from "lucide-react-native";

/**
 * A glyph per kind of diet, shared by every place that names one.
 *
 * In one module for the reason `treatmentIcons.ts` is: the profile's selector
 * and the diary's rows have to say «pienso» with the same mark, and the next
 * place that names a diet should find it rather than pick its own.
 *
 * A bone for kibble, which is the mark a sack of it carries; a cut of meat for
 * food that is cooked or raw; and a bowl for the two together, because the mix
 * is what ends up in one.
 */
export const MEAL_KIND_ICONS = {
  kibble: Bone,
  mixed: Soup,
  fresh: Beef,
} as const;
