import { Redirect, Tabs } from "expo-router";
import { Footprints, HeartPulse, PawPrint } from "lucide-react-native";
import { View } from "react-native";
import { Avatar, LoadingScreen, colors } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useActivePet } from "../../lib/pet";

/** The photo's side, the same 24dp the other two tabs' glyphs are drawn at. */
const ICON = 24;
const RING = 2;

/**
 * The profile tab's icon: the active pet's face, ringed when it is the tab on
 * screen.
 *
 * **The navigator's `color` is ignored on purpose.** A photograph cannot be
 * tinted, so the active/inactive tints still reach the label but never this.
 * The state is carried instead by a 2dp ring in the accent when focused, and
 * by dimming the face when not — which is the objection the sharing spec
 * called blocking ("an icon that does not follow the tint"), answered by
 * giving it a state of its own rather than by pretending it has the tint's.
 *
 * **The ring is always there and only changes colour**, so the face does not
 * shift by 2dp each time the tab is pressed; the negative margin gives the
 * ring back, so the tab's footprint stays the 24dp its neighbours take.
 * `rounded-full` is a `calc()` the native compiler discards, hence the plain
 * numbers.
 */
function PetTabIcon({
  focused,
  uri,
  name,
}: {
  focused: boolean;
  uri: string | null;
  name: string;
}) {
  return (
    <View
      style={{
        width: ICON + RING * 2,
        height: ICON + RING * 2,
        margin: -RING,
        borderRadius: (ICON + RING * 2) / 2,
        borderWidth: RING,
        borderColor: focused ? colors.accent : "transparent",
        opacity: focused ? 1 : 0.7,
      }}
    >
      <Avatar uri={uri} name={name} size={ICON} />
    </View>
  );
}

export default function TabsLayout() {
  const { session, loading } = useAuth();
  // Before the early returns below: a hook cannot sit behind them. Null until
  // the provider has resolved, and when there is no pet at all — both draw the
  // paw and "Perfil", with nothing invented for the gap in between.
  const { activePet } = useActivePet();

  if (loading) return <LoadingScreen />;

  if (!session) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.nav,
          borderTopColor: colors.borderDefault,
        },
        // The navigator draws its own labels, outside the `Text` wrapper that
        // applies the typeface everywhere else — so without this the only
        // permanent text in the app renders in the platform's face while the
        // rest of the screen is in Outfit. One typeface is a design rule.
        tabBarLabelStyle: { fontFamily: "Outfit_500Medium" },
        tabBarActiveTintColor: colors.accent,
        // `textTertiary`, not `textMuted`: Slate Mist on Deep Ice measures
        // 3.83:1, which fails AA for a label this small — and a tab label is
        // the app's only permanent navigation, so it is the last text that
        // should be hard to read. This measures 7.12:1 and still sits far
        // below the active label's 14.42:1, so the distinction survives.
        tabBarInactiveTintColor: colors.textTertiary,
      }}
    >
      {/* Real icons, because the alternative is not "no icons": with no
          `tabBarIcon` the navigator renders its own placeholder, which on the
          web target came out as a "⏷" glyph — inside the accessible name too
          ("⏷ ⏷ Hoy"). A Unicode glyph standing in for an icon is the one thing
          The No-Glyph Rule bans, and Material's navigation bar expects icons
          anyway. Lucide at 24dp, tinted by the same active/inactive colours as
          the label. */}
      {/* "Diario", not "Hoy": the tab names the section and the screen names
          the day it is showing. Its icon is the same `Footprints` the walk
          action carries, which is the point rather than a clash — walks are
          most of what the diary holds, and a tutor who has learnt the glyph
          from the sheet reads it here for free. It survives next to the paw
          print two tabs along because the two are different drawings: a trail
          of prints going somewhere against one pad seen head-on. */}
      <Tabs.Screen
        name="index"
        options={{
          title: "Diario",
          tabBarIcon: ({ color }) => <Footprints size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="health"
        options={{
          title: "Salud",
          tabBarIcon: ({ color }) => <HeartPulse size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Perfil",
          // The tab is named for the dog whose file it opens, so the diary,
          // Salud and Perfil all say which one they are about without
          // spending any of their own space on it.
          tabBarLabel: activePet?.name ?? "Perfil",
          tabBarAccessibilityLabel: activePet
            ? `${activePet.name}, su ficha`
            : "Perfil",
          tabBarIcon: ({ focused, color }) =>
            activePet ? (
              <PetTabIcon
                focused={focused}
                uri={activePet.photoUri}
                name={activePet.name}
              />
            ) : (
              <PawPrint size={24} color={color} />
            ),
        }}
      />
    </Tabs>
  );
}
