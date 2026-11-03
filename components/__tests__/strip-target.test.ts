import { STRIP_TARGET } from "../../lib/strip";
import { TOUCH_TARGET } from "../ui/tokens";

/**
 * `lib/strip.ts` cannot import `components/ui/tokens`, so it keeps its own
 * copy of the touch target to work out how far each end face's target
 * overhangs. If the two drift, an exact fit is decided on the wrong width and
 * nothing throws — the strip just overflows or stacks a dp early.
 */
it("the strip's touch target is the app's touch target", () => {
  expect(STRIP_TARGET).toBe(TOUCH_TARGET);
});
