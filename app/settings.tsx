import { Redirect, useRouter } from "expo-router";
import { Info, Power, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import {
  APP_CHANGELOG,
  Avatar,
  Button,
  Changelog,
  Chip,
  ChipGroup,
  colors,
  Group,
  LoadingScreen,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
  TOUCH_TARGET,
  Version,
} from "../components/ui";
import { accountFromSession, useAuth } from "../lib/auth";
import { formatDuration } from "../lib/duration";
import { formatTimeOfDay } from "../lib/events";
import {
  useSettings,
  type DurationFormat,
  type TimeFormat,
} from "../lib/settings";

/** A fixed instant, so both previews read the same time whatever the clock says. */
const SAMPLE = new Date(2026, 8, 10, 15, 30);
const SAMPLE_MINUTES = 90;

/**
 * How this tutor wants the app to read.
 *
 * **A stack route, not a fourth tab.** The tab bar names the three things the
 * app is *for* — the diary, the health record, the animal — and settings are
 * none of them; they are where you go once and come back from. It opens from
 * the profile, which is the screen already about the person's own setup.
 *
 * **Every option shows its own answer.** A radio pair labelled "24h / 12h"
 * asks the tutor to imagine the result; the same pair with "15:30" and
 * "3:30 p.m." on the chips *is* the result. That is also what makes the
 * duration option legible at all — "hours" and "minutes" name nothing on
 * their own.
 *
 * **The preference changes how the app writes, never what it stores.** Times
 * are still instants and durations are still minutes. The moment a setting
 * would change the data it belongs in the schema, not here.
 *
 * **It guards the session itself, because it is a Stack route.** The way out
 * of the account lives here now (§7 of the Perfil spec moved it off Perfil),
 * and the redirect that used to follow it is in `app/(tabs)/_layout.tsx`,
 * which this screen is outside of — so `signOut()` cleared the session and
 * left the tutor looking at an empty "Tu cuenta". A guard rather than a
 * `router.replace` after the call: the same line also covers a session that
 * expires while Ajustes is open, which a navigation bolted onto one button
 * never would.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const { settings, update } = useSettings();
  const { session, loading: authLoading, signOut } = useAuth();

  const [showChangelog, setShowChangelog] = useState(false);

  // **After every hook and not one line earlier** — the trap
  // `app/(tabs)/_layout.tsx` documents, where an early return above a hook is
  // a `rules-of-hooks` error in this repo rather than a warning. `loading`
  // comes first for the same reason it does there: while the stored session
  // is still being read there is no session *yet*, and sending a reload of
  // /settings to the login screen would be an answer given before the
  // question was asked.
  if (authLoading) return <LoadingScreen />;
  if (!session) return <Redirect href="/login" />;

  const account = accountFromSession(session);

  const times: { value: TimeFormat; label: string }[] = [
    { value: "24h", label: formatTimeOfDay(SAMPLE, "24h") },
    { value: "12h", label: formatTimeOfDay(SAMPLE, "12h") },
  ];

  const durations: { value: DurationFormat; label: string }[] = [
    { value: "hours", label: formatDuration(SAMPLE_MINUTES, "hours") },
    { value: "minutes", label: formatDuration(SAMPLE_MINUTES, "minutes") },
  ];

  return (
    <Screen
      scroll
      footer={
        <Version
          testID="settings-version"
          // Only here: the login screen's copy stays inert text, because
          // nobody signed out is asking what changed.
          onReveal={APP_CHANGELOG ? () => setShowChangelog(true) : undefined}
        />
      }
    >
      {/* This route has no tab bar and the Stack draws no header, so the way
          back is the screen's own business — but not the screen's own
          invention: see `ScreenHeader`, which the treatment history shares. */}
      <ScreenHeader
        testID="settings-title"
        backTestID="settings-back"
        title="Ajustes"
        backTo="Perfil"
        onBack={() => router.back()}
        className="mb-1"
      />
      {/* Two things live here, and both are about the person holding the
          phone rather than about the dog: how the app reads, and whose account
          it is. The per-device caveat moved down into Formatos, next to the
          options it is about. */}
      <Text className="mb-8 text-balance text-text-tertiary">
        Cómo se lee la app en este teléfono, y la cuenta con la que has entrado.
      </Text>

      <Group testID="settings-formats" title="Formatos">
        <Text className="mb-5 text-balance text-text-tertiary">
          Estos ajustes se aplican a este dispositivo, no a tu cuenta.
        </Text>
        <ChipGroup label="Hora">
          {times.map(({ value, label }) => (
            <Chip
              key={value}
              testID={`settings-time-${value}`}
              label={label}
              accessibilityLabel={
                value === "24h" ? "Formato 24 horas" : "Formato 12 horas"
              }
              selected={settings.timeFormat === value}
              onPress={() => update({ timeFormat: value })}
            />
          ))}
        </ChipGroup>
        {/* The one caveat that survives, because it is the one thing the
            chips cannot show: this changes reading, not writing. Cut to the
            fact — the reason (a number pad has no meridiem) belongs in the
            code, not on the screen. */}
        <Text className="-mt-3 mb-2 text-xs text-balance text-text-tertiary">
          Solo para leer: al escribir una hora se sigue usando 24h.
        </Text>
        {/* **The shorthand the fields have always accepted, said once where
            somebody is already thinking about time.** `parseTimeOfDay` treats
            the separator as optional, so "915" is 9:15 — a real saving on a
            number pad and completely invisible until now. The placeholders
            show it in passing; this says it in words, and the two agree.

            An icon rather than a fourth grey line: the caveat above is a
            limit and this is a gift, and at this size the only thing that
            tells them apart at a glance is a mark. It is decoration — the
            sentence carries the meaning — so it is hidden from a reader. */}
        <View className="mb-5 flex-row items-start gap-2">
          <View
            className="pt-[2px]"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            <Info size={14} color={colors.textTertiary} />
          </View>
          <Text
            testID="settings-time-tip"
            className="flex-1 text-xs text-balance text-text-tertiary"
          >
            Los dos puntos son opcionales: 915 y 0915 se guardan como 09:15.
          </Text>
        </View>

        <ChipGroup label="Duración">
          {durations.map(({ value, label }) => (
            <Chip
              key={value}
              testID={`settings-duration-${value}`}
              label={label}
              accessibilityLabel={
                value === "hours" ? "En horas y minutos" : "Solo en minutos"
              }
              selected={settings.durationFormat === value}
              onPress={() => update({ durationFormat: value })}
            />
          ))}
        </ChipGroup>
      </Group>

      {/* Named, not hidden: these are the next ones and this is where they go.
          Saying so is cheaper than a tutor wondering whether the screen is
          finished. */}
      <Group testID="settings-soon" title="Más adelante">
        <Text className="mb-5 text-balance text-text-tertiary">
          Silenciar avisos, idioma, y voltear la app para zurdos — que llevaría
          el botón de añadir al pulgar hábil.
        </Text>
      </Group>

      {/* **Whose account this is.** The app is built entirely around the active
          pet and nowhere said who was signed in — which matters the moment a
          phone is shared or a second Google account exists. Ajustes is the one
          screen about the person, so it is the one place that answer can live;
          signing out sits under it because that is the account's own action,
          and it left Perfil for that reason.

          Read from the session, not the database: `profiles` is readable by
          its owner only and Google already put the name and picture in
          `user_metadata`. Either may be missing, so each line appears only
          when there is something to say. */}
      <Group testID="settings-account" title="Tu cuenta">
        <View className="mb-5 flex-row items-center gap-3">
          <Avatar
            testID="settings-account-avatar"
            uri={account.avatarUrl}
            name={account.name ?? account.email ?? ""}
            size={36}
          />
          <View className="min-w-0 flex-1">
            {account.name ? (
              <Text
                testID="settings-account-name"
                numberOfLines={1}
                className="text-text-primary"
              >
                {account.name}
              </Text>
            ) : null}
            {account.email ? (
              <Text
                testID="settings-account-email"
                numberOfLines={1}
                className="text-text-tertiary"
              >
                {account.email}
              </Text>
            ) : null}
          </View>
        </View>
        <View className="mb-5">
          <Button
            testID="profile-signout"
            icon={Power}
            label="Cerrar sesión"
            onPress={signOut}
          />
        </View>
      </Group>

      {/* Five taps on the version. The sheet is the ordinary one, with the
          ordinary four ways out — the gesture is the only unusual thing, and
          what it opens should not be. */}
      {showChangelog ? (
        <Sheet
          onClose={() => setShowChangelog(false)}
          testID="settings-changelog"
          scrimTestID="settings-changelog-scrim"
        >
          <>
            <View className="mb-2 flex-row items-center justify-between">
              <Text
                accessibilityRole="header"
                className="font-bold text-xl text-text-primary"
              >
                Qué ha ido cambiando
              </Text>
              <Pressable
                testID="settings-changelog-close"
                onPress={() => setShowChangelog(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
                className="items-center justify-center rounded-xl active:opacity-70"
              >
                <X size={20} color={colors.textTertiary} />
              </Pressable>
            </View>
            <Changelog testID="settings-changelog-body" />
          </>
        </Sheet>
      ) : null}
    </Screen>
  );
}
