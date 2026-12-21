import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import { describeFailure, withTimeout } from "./failures";
import { forgetSearchSession } from "./searchCache";
import { supabase } from "./supabase";

/**
 * Turns an OAuth callback URL into a session.
 *
 * Two things can deliver that URL on Android and both are legitimate:
 * `WebBrowser.openAuthSessionAsync` resolves with it, *and* the OS may also
 * hand `petfile://auth/callback` to the app as a deep link because the scheme
 * is registered in the manifest. Whichever arrives first wins; the second is a
 * no-op because the session is already set.
 *
 * Tokens come back in the URL fragment (#access_token=...), which only happens
 * for the implicit flow — supabase-js's current default. If `lib/supabase.ts`
 * ever sets `flowType: "pkce"` (Supabase's own recommendation for native), the
 * callback carries `?code=...` in the query string instead and this must
 * change with it.
 */
async function sessionFromCallbackUrl(
  url: string,
): Promise<{ error: string | null }> {
  const fragment = url.split("#")[1] ?? "";
  const params = new URLSearchParams(fragment);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");

  if (!accessToken || !refreshToken) {
    return {
      error: params.get("error_description") ?? "No se recibió la sesión",
    };
  }

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  return { error: error?.message ?? null };
}

/** Whose account this is, as Google described it. Every field may be absent. */
export type Account = {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
};

/** A string with something in it; blank is as good as absent. */
const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;

/**
 * Lee el `user_metadata` de Google sin `any` y sin creerse lo que no es.
 *
 * `user_metadata` is whatever the identity provider put there, so the type
 * system knows nothing about it and a cast would only move the surprise to
 * render time. Each field is checked for being a string, and a metadata that
 * is not even an object yields nulls rather than a crash. Google sends the
 * name as `full_name` and `name` depending on the path; either is the name.
 * Nothing is read from the database: `profiles` is readable by its owner only
 * and the session already carries everything the screen needs.
 */
export function accountFromSession(session: Session | null): Account {
  const meta: unknown = session?.user.user_metadata;
  const fields: Record<string, unknown> =
    typeof meta === "object" && meta !== null
      ? (meta as Record<string, unknown>)
      : {};
  return {
    name: asString(fields.full_name) ?? asString(fields.name),
    email: asString(session?.user.email),
    avatarUrl: asString(fields.avatar_url),
  };
}

/**
 * Ends the session and, once it has ended, forgets what the search screen
 * read and typed — so another account on the same phone never sees either.
 * A refused sign-out keeps them: the account is still the one signed in.
 */
export async function signOut(): Promise<boolean> {
  const { error } = await supabase.auth.signOut();
  if (error) return false;
  forgetSearchSession();
  return true;
}

/**
 * The same forgetting for a session that ended or changed hands without
 * `signOut`: expired, revoked or signed out elsewhere (`SIGNED_OUT`), or a
 * sign-in as another account with no sign-out in between (a different user
 * id). Returns the account to compare the next change against.
 */
export function forgetOnAccountChange(
  event: AuthChangeEvent,
  session: Session | null,
  previousUserId: string | null,
): string | null {
  const userId = session?.user.id ?? null;
  if (event === "SIGNED_OUT" || userId !== previousUserId) {
    forgetSearchSession();
  }
  return userId;
}

type AuthValue = {
  session: Session | null;
  loading: boolean;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  /** Resolves true when the session was cleared, false when Supabase refused. */
  signOut: () => Promise<boolean>;
  /**
   * Consume an OAuth callback URL that reached the app as a deep link rather
   * than through the auth session. Safe to call with an already-used URL.
   */
  completeSignIn: (url: string) => Promise<{ error: string | null }>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // Whose session the search's memory belongs to; see `forgetOnAccountChange`.
  const userId = useRef<string | null>(null);

  useEffect(() => {
    // Bounded: `getSession` reads the stored session and, when it has expired,
    // refreshes it over the network — and `supabase-js` sets no timeout, so a
    // phone that has dropped off the network leaves this pending and the app
    // on its loading screen indefinitely. Measured on device: minutes of
    // spinner with AuthRetryableFetchError in the log and nothing on screen.
    // Timing out here lands on the signed-out screen, which is the honest
    // answer when we cannot tell whether there is a session.
    withTimeout(supabase.auth.getSession(), "getSession")
      .then(({ data }) => {
        setSession(data.session);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        describeFailure(cause, "getSession");
        setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        userId.current = forgetOnAccountChange(
          event,
          nextSession,
          userId.current,
        );
        setSession(nextSession);
      },
    );

    return () => subscription.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      loading,
      signInWithGoogle: async () => {
        const redirectTo =
          Platform.OS === "web"
            ? window.location.origin
            : Linking.createURL("auth/callback");

        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo, skipBrowserRedirect: Platform.OS !== "web" },
        });

        if (error) return { error: error.message };
        if (Platform.OS === "web") return { error: null }; // the page is redirecting

        const result = await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectTo,
        );
        if (result.type !== "success") return { error: null }; // user dismissed it

        return sessionFromCallbackUrl(result.url);
      },
      completeSignIn: sessionFromCallbackUrl,
      signOut,
    }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
