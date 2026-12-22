import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./auth";
import { fold } from "./text";

/**
 * The searches this account uses most, kept on the device.
 *
 * **Per account, not per pet and not per phone-wide:** another account signing
 * in on the same phone must not see the previous one's searches. A search
 * counts when one of its results is opened — the sign that it worked — so
 * half-typed fragments never land here.
 */

export type FrequentSearch = { text: string; count: number; lastUsed: number };

const NONE: FrequentSearch[] = [];
const MAX_SAVED = 20;
const MIN_LENGTH = 2;

export function frequentKey(userId: string): string {
  return `petfile.searches.v1.${userId}`;
}

function isFrequent(value: unknown): value is FrequentSearch {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.text === "string" &&
    typeof v.count === "number" &&
    typeof v.lastUsed === "number"
  );
}

export async function loadFrequent(userId: string): Promise<FrequentSearch[]> {
  try {
    const raw = await AsyncStorage.getItem(frequentKey(userId));
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isFrequent) : [];
  } catch (error) {
    console.warn("No se pudieron leer las búsquedas frecuentes", error);
    return [];
  }
}

export async function saveFrequent(
  userId: string,
  list: FrequentSearch[],
): Promise<void> {
  try {
    await AsyncStorage.setItem(frequentKey(userId), JSON.stringify(list));
  } catch (error) {
    console.warn("No se pudieron guardar las búsquedas frecuentes", error);
  }
}

/** Adds one use of `text`; same search whatever its accents or case. */
export function recordSearch(
  list: FrequentSearch[],
  text: string,
  now: number,
): FrequentSearch[] {
  const trimmed = text.trim();
  if (trimmed.length < MIN_LENGTH) return list;
  const key = fold(trimmed);
  const found = list.find((item) => fold(item.text) === key);
  const kept = found
    ? list.map((item) =>
        item === found
          ? { text: trimmed, count: item.count + 1, lastUsed: now }
          : item,
      )
    : list;
  const current = found
    ? kept.find((item) => fold(item.text) === key)!
    : { text: trimmed, count: 1, lastUsed: now };
  if (found && kept.length <= MAX_SAVED) return kept;
  // The search just recorded always stays; the cap drops from the others:
  // least used first, and among equals the oldest.
  const others = kept
    .filter((item) => fold(item.text) !== key)
    .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed)
    .slice(0, MAX_SAVED - 1);
  return [...others, current].sort(
    (a, b) => b.count - a.count || b.lastUsed - a.lastUsed,
  );
}

/**
 * Empty field: the most used. Typing: what starts with it, never itself.
 * Three, because each takes a line and the keyboard is open under them.
 */
export function suggest(
  list: FrequentSearch[],
  typed: string,
  limit = 3,
): string[] {
  const key = fold(typed.trim());
  return list
    .filter((item) => {
      const folded = fold(item.text);
      return key === "" || (folded.startsWith(key) && folded !== key);
    })
    .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed)
    .slice(0, limit)
    .map((item) => item.text);
}

export function useFrequentSearches(): {
  suggestions: (typed: string) => string[];
  record: (text: string) => void;
} {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // Tagged with its owner so a list read for a previous account is never shown.
  const [loaded, setLoaded] = useState<{
    userId: string;
    list: FrequentSearch[];
  } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void loadFrequent(userId).then((list) => {
      if (!cancelled) setLoaded({ userId, list });
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const list = loaded && loaded.userId === userId ? loaded.list : NONE;
  const ready = userId !== null && loaded?.userId === userId;

  const suggestions = useCallback(
    (typed: string) => suggest(list, typed),
    [list],
  );

  const record = useCallback(
    (text: string) => {
      // Before the stored list has arrived a write would overwrite it.
      if (!userId || !ready) return;
      const next = recordSearch(list, text, Date.now());
      if (next === list) return;
      setLoaded({ userId, list: next });
      void saveFrequent(userId, next);
    },
    [userId, ready, list],
  );

  return { suggestions, record };
}
