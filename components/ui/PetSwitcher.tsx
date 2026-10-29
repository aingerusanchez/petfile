import { Check, ChevronDown, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View, type LayoutChangeEvent } from "react-native";
import {
  STRIP_FACE,
  STRIP_GAP,
  STRIP_TARGET,
  visibleFaceCount,
} from "../../lib/strip";
import { Avatar } from "./Avatar";
import { Sheet } from "./Sheet";
import { Text } from "./Text";
import { colors, TOUCH_TARGET } from "./tokens";

/**
 * One pet as the switcher needs it — a face, a name and an id.
 *
 * Deliberately not the `Pet` row: this component never reads the database and
 * never signs a URL. It is handed a list and gives back an id.
 */
export type PetChoice = {
  id: string;
  name: string;
  /** A signed URL from `lib/photos.ts`, or null while there is no photo. */
  photoUri: string | null;
};

type PetSwitcherProps = {
  /** Every pet this tutor can reach, in the order they should be offered. */
  pets: PetChoice[];
  /** Whichever of them the phone is looking at right now. */
  activeId: string;
  /** Called with the chosen id. When it came from the sheet, that is already closing. */
  onSelect: (id: string) => void;
};

/**
 * What a face's touch target adds around its portrait, on each side. The
 * target is `TOUCH_TARGET` and the portrait `STRIP_FACE`, so the difference is
 * split either way round — which is also why the gap between two targets is
 * the strip's gap less both of those halves, keeping the pitch at 52.
 */
const FACE_PAD = (STRIP_TARGET - STRIP_FACE) / 2;

/** The ring on the active face, in dp. It sits inside the touch target. */
const RING = 2;

/** How many faces the stacked control overlaps before it says "+N". */
const STACK_FACES = 3;

/** How far each stacked face covers the one before it, in dp. */
const STACK_OVERLAP = 15;

/**
 * How many pets there have to be before there is anything to switch between.
 * Below it the component draws nothing — see the docblock below for why.
 *
 * A name rather than a `2` in the guard, because the number is a decision
 * about households and not an index. It is the component's alone: Perfil used
 * to hold the same threshold, to decide whether to reserve the gap under a
 * control that renders a fragment, and the header row the gear now fills has
 * taken that job away.
 */
const MIN_SWITCHABLE_PETS = 2;

/**
 * The household's faces, side by side — one tap to change whose file this is.
 *
 * **It was a row of avatar, name and chevron, and on Perfil that was the same
 * portrait twice.** The switcher's face at 40dp with the name, and twelve dp
 * below it the header's at 96dp with the same name. A strip of every face
 * says what the row alone could not — who else lives here — and makes the
 * switch one tap instead of two. The row is gone; the sheet is not.
 *
 * **When the faces do not fit, they stack.** `visibleFaceCount` answers
 * all-or-nothing: either every face sits loose or none does, because three of
 * six faces with no word about the other three reads as a household of three.
 * The stacked form is one control — overlapped faces, a `+N` for the ones
 * that do not show, a chevron — and it opens the sheet, which lists everyone
 * with names. That is the only job the sheet has left.
 *
 * **With one pet it draws nothing at all.** A household with a single dog has
 * no switching to do, and a face with nothing beside it would invite a tap
 * that has nothing to offer. So the whole thing is absent below two pets,
 * and a single-pet Perfil reads as it did before this existed — though the
 * screen itself no longer does: the header row the strip shares with the
 * gear is drawn whatever the household, so that profile carries 48dp and a
 * margin where it used to carry nothing. What is absent here is the
 * switching, not the row.
 *
 * **It measures itself, and draws no face until it has.** The width the faces
 * have is not known at render time, and a guess either flashes the stacked
 * form at everyone or overflows a narrow phone for a frame. The container
 * keeps one touch target of height meanwhile, so nothing below it jumps.
 * **The container has no width of its own** — it fills a column parent. Put
 * it beside something (the gear) and it must sit in a `flex-1` wrapper, or it
 * shrinks to its content and measures about zero. **It does not stack when
 * that happens**: a zero is refused as a measure just below, so the width is
 * never learnt, no face is ever drawn, and the strip stays blank — the
 * household simply is not on the screen, with nothing thrown and nothing to
 * see.
 *
 * **It knows nothing about storage.** `useActivePet` lives in `lib/pet.tsx`
 * and this component never touches it: the list, the active id and what to do
 * about a tap all arrive as props. That is what lets Perfil and the header
 * share one switcher without agreeing on where the choice is kept.
 *
 * **The faces and the sheet are an exclusive single-select, so they speak the
 * dialect the chips already speak** — a `radiogroup` of `radio`s, with the
 * state on both `accessibilityState` and `aria-checked` because
 * react-native-web renders the role and drops the state (see `Checkbox`). The
 * active face carries a ring in the accent and the rest are dimmed: the
 * ring says "this one", and a tinted fill is not available in this palette —
 * Elevated Frost on Fjord Slate measures 1.16:1, the same imperceptible step
 * that forced the chips' selected state to carry a weight change. In the
 * sheet the chosen one carries a `Check` and a heavier name instead.
 *
 * **The stacked control has no ring.** It does not pick anyone: it opens a
 * list. Its label says who is on screen, because nothing drawn does.
 */
export function PetSwitcher({ pets, activeId, onSelect }: PetSwitcherProps) {
  // **The hooks come first and the invisibility guard comes second.** An early
  // `return` above `useState` is a `rules-of-hooks` error in this repo, not a
  // warning — the same trap that hoisted two `useCallback`s over the early
  // returns in `app/(tabs)/index.tsx`.
  const [open, setOpen] = useState(false);
  // `null` until the first layout pass: an unmeasured container is not a
  // narrow one, and `visibleFaceCount(0, n)` would call it one. A width of 0
  // is not a measure either — the web target hides an unfocused tab's screen
  // and a hidden screen reports 0 — so `onLayout` below keeps the last real
  // width instead of stacking on the way back from hidden.
  const [width, setWidth] = useState<number | null>(null);

  if (pets.length < MIN_SWITCHABLE_PETS) return null;

  // An `activeId` naming no pet is a caller's bug — a pet deleted on another
  // phone, say. The strip falls back to the first of the list rather than
  // rendering a control with no name on it.
  const active = pets.find((pet) => pet.id === activeId) ?? pets[0];

  const loose = width === null ? 0 : visibleFaceCount(width, pets.length);
  const stacked = width !== null && loose === 0;
  const shown = pets.slice(0, STACK_FACES);
  const hidden = pets.length - shown.length;

  return (
    <>
      <View
        testID="pet-switcher"
        onLayout={(event: LayoutChangeEvent) => {
          const measured = event.nativeEvent.layout.width;
          if (measured > 0) setWidth(measured);
        }}
        style={{ minHeight: TOUCH_TARGET }}
      >
        {loose > 0 ? (
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Mascotas"
            style={{ flexDirection: "row", gap: STRIP_GAP - 2 * FACE_PAD }}
          >
            {pets.map((pet) => {
              const selected = pet.id === activeId;

              return (
                <Pressable
                  key={pet.id}
                  testID={`pet-face-${pet.id}`}
                  onPress={() => onSelect(pet.id)}
                  accessibilityRole="radio"
                  accessibilityLabel={
                    selected
                      ? `${pet.name}, mascota activa`
                      : `Cambiar a ${pet.name}`
                  }
                  accessibilityState={{ selected, checked: selected }}
                  // See Checkbox: the web renders the role and drops the
                  // state.
                  aria-checked={selected}
                  // A plain object, never a callback: given both a
                  // `className` and a callback `style`, native drops the
                  // callback entirely and the control silently loses its
                  // touch floor.
                  style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
                  className="items-center justify-center active:opacity-70"
                >
                  {/* The ring is always drawn and only coloured when
                      active, so choosing a face moves no pixel. The dimming
                      is on this wrapper rather than on the `Pressable`,
                      whose opacity belongs to its pressed state. */}
                  <View
                    style={{
                      width: STRIP_FACE + 2 * RING,
                      height: STRIP_FACE + 2 * RING,
                      borderRadius: (STRIP_FACE + 2 * RING) / 2,
                      borderWidth: RING,
                      borderColor: selected ? colors.accent : "transparent",
                      opacity: selected ? 1 : 0.6,
                    }}
                  >
                    <Avatar
                      uri={pet.photoUri}
                      name={pet.name}
                      size={STRIP_FACE}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {stacked ? (
          <Pressable
            testID="pet-strip-stack"
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Cambiar de mascota. ${pets.length} en casa, ahora ${active.name}`}
            style={{ minHeight: TOUCH_TARGET }}
            // `self-start` so the control hugs its faces: stretched across a
            // header it would turn the empty space beside the chevron into a
            // tap that opens the sheet.
            className="flex-row items-center self-start active:opacity-70"
          >
            {shown.map((pet, index) => (
              <View
                key={pet.id}
                style={{ marginLeft: index === 0 ? 0 : -STACK_OVERLAP }}
              >
                <Avatar uri={pet.photoUri} name={pet.name} size={STRIP_FACE} />
              </View>
            ))}
            {hidden > 0 ? (
              <View
                style={{
                  height: STRIP_FACE,
                  minWidth: STRIP_FACE,
                  borderRadius: STRIP_FACE / 2,
                  marginLeft: -STACK_OVERLAP,
                  // Clears the face it overlaps before the text is centred.
                  paddingLeft: STACK_OVERLAP + 2,
                  paddingRight: 12,
                }}
                className="items-center justify-center border border-border-default bg-surface"
              >
                <Text className="font-semibold text-text-secondary">
                  +{hidden}
                </Text>
              </View>
            ) : null}
            <View className="pl-2">
              <ChevronDown
                size={20}
                strokeWidth={2}
                color={colors.textTertiary}
              />
            </View>
          </Pressable>
        ) : null}
      </View>

      {open ? (
        <Sheet onClose={() => setOpen(false)} testID="pet-switcher-sheet">
          <>
            {/* The four ways out this app's sheets all keep: the scrim,
                Android's Back, the X, and picking one of the options. */}
            <View className="mb-2 flex-row items-center justify-between">
              <Text
                accessibilityRole="header"
                className="font-bold text-xl text-text-primary"
              >
                Cambiar de mascota
              </Text>
              <Pressable
                testID="pet-switcher-close"
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                // A literal square, not `h-12 w-12`: those are 3rem, which
                // native resolves to 42dp.
                style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
                // **No negative margin here.** `-mr-3` is the optical
                // alignment the rest of the app's sheet headers use, and on
                // the device it costs the touch target: the 10.5dp it pushes
                // the square past the `ScrollView`'s content box get clipped,
                // and a clipped pixel takes no touch. Measured at 37.5×48dp
                // with it, 48×48 without.
                className="items-center justify-center rounded-xl active:opacity-70"
              >
                <X size={20} color={colors.textTertiary} />
              </Pressable>
            </View>

            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Mascotas"
              className="mb-2"
            >
              {pets.map((pet) => {
                const selected = pet.id === activeId;

                return (
                  <Pressable
                    key={pet.id}
                    testID={`pet-choice-${pet.id}`}
                    onPress={() => {
                      setOpen(false);
                      onSelect(pet.id);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={pet.name}
                    accessibilityState={{ selected, checked: selected }}
                    // See Checkbox: the web renders the role and drops the
                    // state.
                    aria-checked={selected}
                    style={{ minHeight: TOUCH_TARGET }}
                    className="flex-row items-center gap-3 py-2 active:opacity-70"
                  >
                    <Avatar
                      uri={pet.photoUri}
                      name={pet.name}
                      size={STRIP_FACE}
                    />
                    {/* The separator lives in the literal, outside the
                        quotes: `prettier-plugin-tailwindcss` trims what is
                        inside them and would glue the two classes together.
                        `flex-1` pushes the check to the far edge and keeps a
                        long name off it. */}
                    <Text
                      numberOfLines={1}
                      className={`flex-1 text-text-primary ${selected ? "font-bold" : ""}`}
                    >
                      {pet.name}
                    </Text>
                    {selected ? (
                      <Check
                        size={20}
                        strokeWidth={2.5}
                        color={colors.accent}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </>
        </Sheet>
      ) : null}
    </>
  );
}
