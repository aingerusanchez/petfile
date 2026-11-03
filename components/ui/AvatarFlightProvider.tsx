import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { AvatarFlight, flightLayer, type FlightRect } from "./AvatarFlight";

type Flight = {
  from: FlightRect;
  to: FlightRect;
  uri: string | null;
  name: string;
};

type AvatarFlightApi = {
  /**
   * Send a portrait from one place on screen to another.
   *
   * Returns whether it will actually run, so the caller can decide what to
   * do with the thing it was going to hide: a screen that blanks its own
   * portrait for a flight that was declined blanks it forever.
   */
  fly: (flight: Flight) => boolean;
  /** Whether one is in the air, for whoever has to stay out of its way. */
  flying: boolean;
};

const AvatarFlightContext = createContext<AvatarFlightApi | null>(null);

/**
 * Hosts the travelling portrait above the navigator.
 *
 * **Above it rather than inside the screen**, for the same reason the toast
 * and the celebration are: the flight crosses from a strip near the top of
 * the page to a portrait below it, and a copy drawn inside either one would
 * be clipped by whatever rounds or scrolls its parent.
 *
 * **A second call while one is in the air is ignored.** Two portraits
 * crossing at once is two answers to a question with one, and the dog that
 * lands is decided by the state underneath either way.
 *
 * **`useReducedMotion` turns it off entirely**, and `fly` says so by
 * returning false. The switch still happens; it simply happens the way it
 * did before this existed, which is the honest reading of the preference —
 * not a shorter flight, no flight.
 */
export function AvatarFlightProvider({ children }: { children: ReactNode }) {
  const [flight, setFlight] = useState<Flight | null>(null);
  const reduceMotion = useReducedMotion();

  // **The guard reads `flight` from this render, not from an updater.**
  // React does not run a `setState` updater synchronously, so asking it
  // whether one was already in the air and reporting the answer back to the
  // caller would always report "no". The handler is created fresh each
  // render, so the closure's value is the current one.
  const fly = useCallback(
    (next: Flight) => {
      if (reduceMotion || flight !== null) return false;
      setFlight(next);
      return true;
    },
    [reduceMotion, flight],
  );

  const api = useMemo<AvatarFlightApi>(
    () => ({ fly, flying: flight !== null }),
    [fly, flight],
  );

  return (
    <AvatarFlightContext.Provider value={api}>
      {children}
      {flight !== null ? (
        <View style={flightLayer}>
          <AvatarFlight
            from={flight.from}
            to={flight.to}
            uri={flight.uri}
            name={flight.name}
            onDone={() => setFlight(null)}
          />
        </View>
      ) : null}
    </AvatarFlightContext.Provider>
  );
}

export function useAvatarFlight(): AvatarFlightApi {
  const api = useContext(AvatarFlightContext);
  if (!api)
    throw new Error("useAvatarFlight must be used inside AvatarFlightProvider");
  return api;
}
