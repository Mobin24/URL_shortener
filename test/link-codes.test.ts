import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { generateCode } from "../src/server/lib/codes.ts";
import { startTestApp } from "./support/app.ts";
import { signUp } from "./support/client.ts";

// Real collisions are far too rare to wait for, so choose the codes here.
vi.mock("../src/server/lib/codes.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/lib/codes.ts")>()),
  generateCode: vi.fn(),
}));

let context: Awaited<ReturnType<typeof startTestApp>>;
let user: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  context = await startTestApp();
  user = await signUp(context.app);
  await create({ alias: "Taken01" });
});

afterAll(() => context?.close());
beforeEach(() => vi.mocked(generateCode).mockReset());

const create = (body: object = {}) =>
  user("POST", "/api/links", { targetUrl: "https://example.com/", ...body });

test("a colliding code is replaced by a new one", async () => {
  vi.mocked(generateCode)
    .mockReturnValueOnce("Taken01")
    .mockReturnValueOnce("Taken01")
    .mockReturnValue("Fresh01");
  const response = await create();
  expect(response.statusCode).toBe(201);
  expect(response.json().code).toBe("Fresh01");
});

test("a sixth collision in a row gives up", async () => {
  vi.mocked(generateCode).mockReturnValue("Taken01");
  expect((await create()).statusCode).toBe(500);
  expect(generateCode).toHaveBeenCalledTimes(6);
});
