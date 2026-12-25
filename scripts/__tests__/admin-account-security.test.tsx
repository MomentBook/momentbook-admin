import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountSecurityState } from "@/features/account-security/actions";
import { readFetchCall } from "./helpers/fetch-call";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  ENV: { API_BASE_URL: "https://api.test", ADMIN_SESSION_SECRET: "test-session-secret" },
}));

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ refresh: vi.fn() }),
}));

const COOKIE = "momentbook_admin_session";
const CODES = Array.from({ length: 10 }, (_, i) => `ABCD-EFGH-JKLM-NPQ${"234567ABCD"[i]}`);
const START = {
  secret: "SECRETSECRET2345",
  otpauthUri: "otpauth://totp/MomentBook:admin?secret=SECRETSECRET2345",
  challengeExpiresAt: "2026-12-25T10:10:00.000Z",
};

const fetchMock = vi.fn();
let jar: Map<string, string>;

function jwt(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part(claims)}.sig`;
}

const inAnHour = () => Math.floor(Date.now() / 1000) + 3_600;
const tokens = (n: number) => ({
  accessToken: jwt({ role: "admin", exp: inAnHour(), email: "admin@example.com", n }),
  refreshToken: jwt({ exp: inAnHour(), n }),
});

function answer(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
  );
}

const refuse = (status: number, errorCode: string | null) =>
  answer(status, { statusCode: status, errorCode, message: "refused" });

async function act(
  fields: Record<string, string>,
  state: AccountSecurityState = { refusal: null },
): Promise<AccountSecurityState> {
  const { changeAccountSecurityAction } = await import("@/features/account-security/actions");
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return changeAccountSecurityAction(state, formData);
}

beforeEach(async () => {
  jar = new Map();
  const store = {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
  };
  mocks.cookies.mockResolvedValue(store);
  vi.stubGlobal("fetch", fetchMock);

  const { createAdminSession } = await import("@/lib/auth/session");
  const { buildAdminSession } = await import("@/lib/auth/session-schema");
  await createAdminSession(
    store as never,
    buildAdminSession(tokens(1), { userId: "user-1", email: "admin@example.com", name: null }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  mocks.redirect.mockClear();
  vi.resetModules();
});

describe("loadAccountSecurity", () => {
  const load = async () =>
    (await import("@/features/account-security/loader")).loadAccountSecurity("token");

  it("reads when the app was set up and how many codes are left", async () => {
    answer(200, { enrolledAt: "2026-12-25T10:00:00.000Z", recoveryCodesLeft: 9 });

    await expect(load()).resolves.toEqual({
      status: "on",
      enrolledAt: "2026-12-25T10:00:00.000Z",
      recoveryCodesLeft: 9,
    });
  });

  it("reads a 409 as off, and a 404 as a server without it", async () => {
    refuse(409, "TWO_FACTOR_NOT_ENROLLED");
    await expect(load()).resolves.toEqual({ status: "off" });
    refuse(404, null);
    await expect(load()).resolves.toEqual({ status: "unsupported" });
  });

  it("leaves any other refusal to the page", async () => {
    refuse(503, null);
    await expect(load()).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe("the first enrolment", () => {
  it("sends the sign-in email of the form, which the session may not know", async () => {
    answer(200, { challengeToken: "challenge", challengeExpiresAt: START.challengeExpiresAt });
    answer(200, START);

    const state = await act({ intent: "enroll", password: "pw", email: "sign-in@example.com" });

    expect(JSON.parse((await readFetchCall(fetchMock)).body ?? "")).toEqual({
      email: "sign-in@example.com",
      password: "pw",
    });
    expect(state).toMatchObject({
      step: "enroll",
      setup: { challengeToken: "challenge", secret: START.secret },
    });
    expect(JSON.stringify(state)).not.toContain('"pw"');
  });

  it.each([
    [401, null, "field", "Wrong email or password."],
    [429, null, "form", "Too many attempts. Wait 15 minutes, then try again."],
    [404, null, "form", "This server does not have two-factor sign-in yet."],
  ])("answers a %i at the password", async (status, errorCode, place, message) => {
    refuse(status, errorCode);

    await expect(act({ intent: "enroll", email: "admin@example.com", password: "pw" })).resolves.toEqual({
      refusal: { place, message },
    });
    expect(jar.has(COOKIE)).toBe(true);
  });

  it("says when the server has no key to set it up with", async () => {
    answer(200, { challengeToken: "challenge", challengeExpiresAt: START.challengeExpiresAt });
    refuse(503, "TWO_FACTOR_UNAVAILABLE");

    await expect(act({ intent: "enroll", email: "admin@example.com", password: "pw" })).resolves.toEqual({
      refusal: {
        place: "form",
        message:
          "Two-factor sign-in cannot be set up on this server yet. Signing in works as before.",
      },
    });
  });

  it("loads the page again when another window turned it on", async () => {
    refuse(409, "TWO_FACTOR_ALREADY_ENROLLED");

    await expect(act({ intent: "enroll", email: "admin@example.com", password: "pw" })).rejects.toThrow(
      "REDIRECT:/account-security?error=two_factor_changed",
    );
  });

  it("ends with the codes, and takes the new session", async () => {
    const before = jar.get(COOKIE);
    answer(200, { recoveryCodes: CODES, session: { ...tokens(2), user: { id: "user-1" } } });

    await expect(
      act(
        { code: "123 456" },
        {
          step: "enroll",
          setup: { challengeToken: "challenge", secret: "S", qr: { size: 1, path: "" } },
          refusal: null,
        },
      ),
    ).resolves.toEqual({ step: "recovery-codes", codes: CODES });
    expect(jar.get(COOKIE)).toBeTruthy();
    expect(jar.get(COOKIE)).not.toBe(before);
  });
});

describe("a change to an enrolled account", () => {
  const change = (intent: string) => act({ intent, code: "123456", codeKind: "app" });

  it("sends the code with every change", async () => {
    answer(200, { recoveryCodes: CODES });
    await expect(change("renew-codes")).resolves.toEqual({ step: "recovery-codes", codes: CODES });

    answer(200, { challengeToken: "challenge", challengeExpiresAt: START.challengeExpiresAt });
    answer(200, START);
    await expect(change("replace-app")).resolves.toMatchObject({ step: "enroll" });

    answer(204, null);
    await expect(change("turn-off")).rejects.toThrow(
      "REDIRECT:/account-security?mutation=two_factor_disabled",
    );

    const calls = await Promise.all([0, 1, 3].map((index) => readFetchCall(fetchMock, index)));
    expect(calls.map(({ url }) => url.replace("https://api.test/auth/two-factor/", ""))).toEqual([
      "recovery-codes",
      "replacement",
      "disable",
    ]);
    for (const call of calls) {
      expect(JSON.parse(call.body ?? "")).toEqual({ code: "123456" });
      expect(call.headers.Authorization).toMatch(/^Bearer /);
    }
  });

  it("asks for the code before it asks the API", async () => {
    await expect(act({ intent: "turn-off", code: "", codeKind: "app" })).resolves.toMatchObject({
      refusal: { place: "field" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [422, "TWO_FACTOR_CODE_INVALID", "field", /Wait for the next code/],
    [429, null, "form", /Too many wrong codes/],
    [503, "TWO_FACTOR_UNAVAILABLE", "form", /Use a recovery code/],
  ])("stays signed in after a %i %s", async (status, errorCode, place, message) => {
    refuse(status, errorCode);

    await expect(change("turn-off")).resolves.toEqual({
      refusal: { place, message: expect.stringMatching(message) },
    });
    expect(jar.has(COOKIE)).toBe(true);
  });

  it("loads the page again when another window turned it off", async () => {
    refuse(409, "TWO_FACTOR_NOT_ENROLLED");

    await expect(change("renew-codes")).rejects.toThrow(
      "REDIRECT:/account-security?error=two_factor_changed",
    );
  });

  it.each([
    [401, null, "session_expired"],
    [403, "TWO_FACTOR_REQUIRED", "two_factor_required"],
  ])("signs out after a %i %s", async (status, errorCode, error) => {
    refuse(status, errorCode);

    await expect(change("renew-codes")).rejects.toThrow(
      `REDIRECT:/login?next=%2Faccount-security&error=${error}`,
    );
    expect(jar.has(COOKIE)).toBe(false);
  });
});

describe("what the card shows", () => {
  let Card: typeof import("@/features/account-security/components/two-factor-card").TwoFactorCard;

  // Once, and with time to spare: it brings the icons and the whole UI kit.
  beforeAll(async () => {
    ({ TwoFactorCard: Card } = await import(
      "@/features/account-security/components/two-factor-card"
    ));
  }, 30_000);

  const render = (security: ComponentProps<typeof Card>["security"]) =>
    renderToStaticMarkup(<Card security={security} email="admin@example.com" />);

  const on = (recoveryCodesLeft: number) =>
    ({ status: "on", enrolledAt: "2026-12-25T10:00:00.000Z", recoveryCodesLeft }) as const;

  it("asks for new codes below three", () => {
    expect(render(on(3))).not.toContain("Make new codes.");
    expect(render(on(2))).toContain("Only 2 recovery codes are left. Make new codes.");
    expect(render(on(1))).toContain("Only 1 recovery code is left. Make new codes.");
    expect(render(on(0))).toContain("No recovery codes are left. Make new codes.");
  });

  it("offers nothing on a server without it", () => {
    const html = render({ status: "unsupported" });

    expect(html).toContain("This server does not have two-factor sign-in yet.");
    expect(html).not.toContain("<button");
  });

  it("asks for the password when it is off", () => {
    expect(render({ status: "off" })).toContain('autoComplete="current-password"');
  });
});

describe("buildQrCode", () => {
  it("leaves the quiet zone empty and draws the finder pattern after it", async () => {
    const { buildQrCode } = await import("@/entities/two-factor/qr-code");
    const { size, path } = buildQrCode(START.otpauthUri);
    const dark = [...path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(([, x, y]) => [Number(x), Number(y)]);

    expect(dark).toContainEqual([4, 4]);
    expect(dark).toContainEqual([10, 4]);
    expect(dark.every(([x, y]) => Math.min(x, y) >= 4 && Math.max(x, y) < size - 4)).toBe(true);
    expect((size - 8 - 17) % 4).toBe(0);
  });
});
