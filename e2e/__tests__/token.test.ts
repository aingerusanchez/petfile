import { waitForToken } from "../token";

const refused = { status: 401, error: { message: "JWT issued at future" } };
const accepted = { status: 200, error: null };

/** A read that answers each of `answers` in turn, then repeats the last. */
function reads(...answers: (typeof refused | typeof accepted)[]) {
  return jest.fn(async () =>
    answers.length > 1 ? answers.shift()! : answers[0],
  );
}

const noWait = jest.fn(async () => {});

beforeEach(() => noWait.mockClear());

it("asks again until the server accepts the token", async () => {
  const read = reads(refused, refused, accepted);
  await waitForToken(read, noWait);
  expect(read).toHaveBeenCalledTimes(3);
  expect(noWait).toHaveBeenCalledTimes(2);
});

it("gives up after a few seconds and names the cause", async () => {
  await expect(waitForToken(reads(refused), noWait)).rejects.toThrow(
    "JWT issued at future",
  );
  const waited = noWait.mock.calls.reduce(
    (total, call) => total + (call as unknown as [number])[0],
    0,
  );
  expect(waited).toBeGreaterThanOrEqual(3_000);
  expect(waited).toBeLessThanOrEqual(10_000);
});

it.each([
  ["a missing table", 404, "Could not find the table 'public.pets'"],
  ["another refusal of the token", 401, "JWT expired"],
  ["a server error", 500, "boom"],
])("leaves %s to the call that meets it", async (_name, status, message) => {
  const read = jest.fn(async () => ({ status, error: { message } }));
  await expect(waitForToken(read, noWait)).resolves.toBeUndefined();
  expect(read).toHaveBeenCalledTimes(1);
  expect(noWait).not.toHaveBeenCalled();
});
