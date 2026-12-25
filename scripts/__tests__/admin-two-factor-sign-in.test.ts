import { readdirSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginState } from "@/features/auth/actions";
import { readFetchCall } from "./helpers/fetch-call";

// The API decides every step (momentbook-api ADR-0126). These go through the
// real client, so a refusal is read the way it arrives.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  ENV: { API_BASE_URL: "https://api.test", ADMIN_SESSION_SECRET: "test-session-secret" },
}));

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  headers: vi.fn(),
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies, headers: mocks.headers }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, notFound: vi.fn() }));

const COOKIE = "momentbook_admin_session";
const CHALLENGE = "challenge-token-that-stays-in-memory";
const EXPIRES = "2026-12-25T10:10:00.000Z";
const RECOVERY_CODES = Array.from({ length: 10 }, (_, i) => `ABCD-EFGH-JKLM-NPQ${"234567ABCD"[i]}`);

const fetchMock = vi.fn();
let jar: Map<string, string>;

function jwt(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part(claims)}.sig`;
}

function answer(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

const refuse = (status: number, errorCode: string | null, more: object = {}) =>
  answer(status, { statusCode: status, errorCode, message: "refused", ...more });

const challenge = { challengeToken: CHALLENGE, challengeExpiresAt: EXPIRES };
const inAnHour = () => Math.floor(Date.now() / 1000) + 3_600;
const session = (role = "admin") => ({
  accessToken: jwt({ role, exp: inAnHour(), email: "admin@example.com" }),
  refreshToken: jwt({ exp: inAnHour() }),
  user: { id: "user-1", email: "admin@example.com", name: "Admin" },
});

function form(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return formData;
}

async function act(state: LoginState, fields: Record<string, string>): Promise<LoginState> {
  const { loginAdminAction } = await import("@/features/auth/actions");
  return loginAdminAction(state, form(fields));
}

const PASSWORD = { email: "admin@example.com", password: "correct horse", next: "/reviews?page=2" };
const signIn = () => act({ error: null }, PASSWORD);
const atCode: LoginState = { step: "code", challengeToken: CHALLENGE, refusal: null };
const atEnroll: LoginState = {
  step: "enroll",
  setup: { challengeToken: CHALLENGE, secret: "SECRETSECRET2345", qr: { size: 1, path: "" } },
  refusal: null,
};

beforeEach(() => {
  jar = new Map();
  mocks.cookies.mockResolvedValue({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
  });
  mocks.headers.mockResolvedValue(new Headers());
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  mocks.redirect.mockImplementation((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  });
  vi.resetModules();
});

describe("a right password on an enrolled account", () => {
  it("asks for a code and stores no session", async () => {
    refuse(403, "TWO_FACTOR_REQUIRED", challenge);

    const state = await signIn();

    expect(state).toEqual(atCode);
    expect(JSON.stringify(state)).not.toContain(PASSWORD.password);
    expect(jar.size).toBe(0);
  });

  it("opens no workspace page", async () => {
    refuse(403, "TWO_FACTOR_REQUIRED", challenge);
    await signIn();
    fetchMock.mockClear();

    const root = join(process.cwd(), "src/app/(workspace)");
    const pages = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith("page.tsx"))
      .map((file) => file.replace(/\.tsx$/, ""));
    expect(pages).toContain("account-security/page");
    expect(pages.length).toBeGreaterThanOrEqual(15);

    const loaded = await Promise.all(
      pages.map(async (page) => ({ page, Page: (await import(join(root, `${page}.tsx`))).default })),
    );

    for (const { page, Page } of loaded) {
      const id = "0199a1b2-7d8e-7f01-9a2b-3c4d5e6f7a8b";

      await expect(
        Page({
          params: Promise.resolve({ userId: id, reportId: id, publicId: "V1StGXR8_Z5j", articleId: id }),
          searchParams: Promise.resolve({}),
        }),
        page,
      ).rejects.toThrow(/^REDIRECT:\/login\?/);
    }

    expect(fetchMock).not.toHaveBeenCalled();
    // Loading every page takes a while on a busy machine.
  }, 30_000);

  it("keeps the challenge out of anything that prints the error", async () => {
    refuse(403, "TWO_FACTOR_REQUIRED", challenge);
    const { loginWithEmail } = await import("@/lib/api/auth");

    const error = await loginWithEmail(PASSWORD).catch((thrown: unknown) => thrown);

    expect(error).toMatchObject({ statusCode: 403, errorCode: "TWO_FACTOR_REQUIRED" });
    expect(
      [inspect(error, { showHidden: true, depth: 5 }), JSON.stringify(error), String(error)].join(),
    ).not.toContain(CHALLENGE);
  });
});

describe("the code step", () => {
  it.each([
    ["app", "123456", "123456"],
    ["app", " 123 456 ", "123456"],
    ["app", "１２３４５６", "123456"],
    ["recovery", "abcd-efgh-jklm-npq2", "ABCDEFGHJKLMNPQ2"],
    ["recovery", "ABCD EFGH JKLM NPQ2", "ABCDEFGHJKLMNPQ2"],
  ])("sends the %s code %j and goes to the page asked for", async (codeKind, typed, sent) => {
    answer(200, session());

    await expect(
      act(atCode, { code: typed, codeKind, next: "/reviews?page=2" }),
    ).rejects.toThrow("REDIRECT:/reviews?page=2");

    const call = await readFetchCall(fetchMock);
    expect(call.url).toBe("https://api.test/auth/two-factor/verify");
    expect(JSON.parse(call.body ?? "")).toEqual({ challengeToken: CHALLENGE, code: sent });
    expect(jar.has(COOKIE)).toBe(true);
  });

  it("does not follow a next outside the admin", async () => {
    answer(200, session());

    await expect(
      act(atCode, { code: "123456", codeKind: "app", next: "https://evil.test/" }),
    ).rejects.toThrow(/^REDIRECT:\/$/);
  });

  it.each([
    ["app", "12345", "Enter the 6 digits from your authenticator app."],
    ["app", "ABCD-EFGH-JKLM-NPQ2", "Enter the 6 digits from your authenticator app."],
    ["recovery", "123456", "Enter a recovery code: 4 groups of 4 letters and digits."],
  ])("does not spend an attempt on the %s code %j", async (codeKind, code, message) => {
    await expect(act(atCode, { code, codeKind })).resolves.toEqual({
      ...atCode,
      refusal: { place: "field", message },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [422, "TWO_FACTOR_CODE_INVALID", "app", "123456", "field", /already used\. Wait for the next code/],
    [422, "TWO_FACTOR_CODE_INVALID", "recovery", "ABCDEFGHJKLMNPQ2", "field", /recovery code is wrong/],
    [429, null, "app", "123456", "form", /Too many wrong codes\. Wait 15 minutes/],
    [503, "TWO_FACTOR_UNAVAILABLE", "app", "123456", "form", /Use a recovery code/],
    [500, null, "app", "123456", "form", /could not check the code/],
  ])("stays after a %i %s (%s)", async (status, errorCode, codeKind, code, place, message) => {
    refuse(status, errorCode);

    await expect(act(atCode, { code, codeKind })).resolves.toEqual({
      ...atCode,
      refusal: { place, message: expect.stringMatching(message) },
    });
    expect(jar.size).toBe(0);
  });

  it("stays when the API cannot be reached", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(act(atCode, { code: "123456", codeKind: "app" })).resolves.toEqual({
      ...atCode,
      refusal: { place: "form", message: "Could not reach the API server. Try again." },
    });
  });

  it.each([
    [401, "TWO_FACTOR_CHALLENGE_INVALID", /ran out of its 10 minutes/],
    [409, "TWO_FACTOR_NOT_ENROLLED", /turned off/],
    [403, "ACCOUNT_BANNED", /cannot access admin/],
  ])("goes back to the password after a %i %s", async (status, errorCode, message) => {
    refuse(status, errorCode);

    await expect(act(atCode, { code: "123456", codeKind: "app" })).resolves.toEqual({
      error: expect.stringMatching(message),
    });
    expect(jar.size).toBe(0);
  });

  it("stores no session for an account that is no admin", async () => {
    answer(200, session("user"));

    await expect(act(atCode, { code: "123456", codeKind: "app" })).resolves.toEqual({
      error: "This account does not have admin access.",
    });
    expect(jar.size).toBe(0);
  });
});

describe("a server that requires two-factor sign-in", () => {
  const start = { secret: "SECRETSECRET2345", otpauthUri: "otpauth://totp/x?secret=S", challengeExpiresAt: EXPIRES };

  it("goes from the password to setting an app up", async () => {
    refuse(403, "TWO_FACTOR_ENROLLMENT_REQUIRED", challenge);
    answer(200, start);

    const state = await signIn();

    expect(state).toMatchObject({
      step: "enroll",
      setup: { challengeToken: CHALLENGE, secret: "SECRETSECRET2345" },
      refusal: null,
    });
    expect(jar.size).toBe(0);
  });

  it("says when the server cannot set one up", async () => {
    refuse(403, "TWO_FACTOR_ENROLLMENT_REQUIRED", challenge);
    refuse(503, "TWO_FACTOR_UNAVAILABLE");

    await expect(signIn()).resolves.toEqual({
      error: expect.stringMatching(/requires two-factor sign-in but cannot set it up .* cannot sign in yet/),
    });
  });

  it("shows the recovery codes and stores the session that comes with them", async () => {
    answer(200, { recoveryCodes: RECOVERY_CODES, session: session() });

    await expect(act(atEnroll, { code: "123 456" })).resolves.toEqual({
      step: "recovery-codes",
      codes: RECOVERY_CODES,
    });
    expect(jar.has(COOKIE)).toBe(true);
  });

  it("does not offer a recovery code when the key fails at the first code", async () => {
    refuse(503, "TWO_FACTOR_UNAVAILABLE");

    await expect(act(atEnroll, { code: "123456" })).resolves.toEqual({
      ...atEnroll,
      refusal: { place: "form", message: expect.stringMatching(/cannot be set up/) },
    });
  });

  it("keeps the same secret after a wrong code", async () => {
    refuse(422, "TWO_FACTOR_CODE_INVALID");

    await expect(act(atEnroll, { code: "123456" })).resolves.toEqual({
      ...atEnroll,
      refusal: { place: "field", message: expect.stringMatching(/Wait for the next code/) },
    });
  });

  it.each([
    [401, "TWO_FACTOR_CHALLENGE_INVALID", /10 minutes/],
    [409, "TWO_FACTOR_ALREADY_ENROLLED", /already on/],
  ])("starts again after a %i %s", async (status, errorCode, message) => {
    refuse(status, errorCode);

    await expect(act(atEnroll, { code: "123456" })).resolves.toEqual({
      error: expect.stringMatching(message),
    });
  });
});

describe("the sign-in page with a session", () => {
  async function open(query: Record<string, string>) {
    const { default: LoginPage } = await import("@/app/login/page");
    return LoginPage({ searchParams: Promise.resolve(query) });
  }

  beforeEach(async () => {
    answer(200, session());
    await act({ error: null }, PASSWORD).catch(() => undefined);
    expect(jar.has(COOKIE)).toBe(true);
  });

  it("goes on to the page asked for", async () => {
    await expect(open({ next: "/reviews" })).rejects.toThrow("REDIRECT:/reviews");
  });

  it("stays when the API did not answer, and keeps the session", async () => {
    await expect(open({ next: "/reviews", error: "service_unavailable" })).resolves.toBeTruthy();
    expect(jar.has(COOKIE)).toBe(true);
  });

  it("stays while it answers a step, which may have recovery codes to show", async () => {
    mocks.headers.mockResolvedValue(new Headers({ "next-action": "id" }));

    await expect(open({ next: "/reviews" })).resolves.toBeTruthy();
  });
});

describe("resolveLoginNotice", () => {
  it.each([
    ["two_factor_required", /Sign in again with a code/],
    ["two_factor_enrollment_required", /Sign in again to set it up/],
    ["session_superseded", /signed in somewhere else/],
    ["service_unavailable", /not answering/],
  ])("explains %s", async (error, message) => {
    const { resolveLoginNotice } = await import("@/features/auth/flash");

    expect(resolveLoginNotice({ loggedOut: null, error })).toEqual({
      tone: "error",
      message: expect.stringMatching(message),
    });
  });
});
