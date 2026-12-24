import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { colors } from "./tokens";

/**
 * The header arrows of both calendars, through the library's `components`: its
 * own are tinted from the phone's colour scheme, and this app is always dark.
 */
export const CALENDAR_ARROWS = {
  IconPrev: <ChevronLeft size={20} color={colors.textPrimary} />,
  IconNext: <ChevronRight size={20} color={colors.textPrimary} />,
};
