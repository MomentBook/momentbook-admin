import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cookieJar, cookies, form, jwt, landing, redirect } from "./helpers/admin-request";
import { readFetchCall } from "./helpers/fetch-call";

vi.mock("@/lib/env", () => ({
  ENV: { API_BASE_URL: "https://api.test", ADMIN_SESSION_SECRET: "test-session-secret" },
}));

vi.mock("next/headers", () => ({ cookies }));
vi.mock("next/navigation", () => ({ redirect }));

const fetchMock = vi.fn();

const ACCESS_EXP = Math.floor(Date.parse("2099-01-01T00:00:00.000Z") / 1000);
const REFRESH_EXP = Math.floor(Date.parse("2099-02-01T00:00:00.000Z") / 1000);
const accessToken = jwt({ sub: "user-1", role: "ADMIN", email: "admin@example.com", exp: ACCESS_EXP });
const refreshToken = jwt({ sub: "user-1", exp: REFRESH_EXP });

/** A v3 `AuthSessionDto` (contract-v3 §2.4): the bare body of a sign-in. */
const authSession = {
  user: {
    id: "user-1",
    name: "Admin",
    email: "admin@example.com",
    picture: null,
    isGuest: false,
  },
  provider: "EMAIL",
  accessToken,
  refreshToken,
  expiresIn: 900,
  consents: {},
  created: false,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function loginForm() {
  return form({ email: "admin@example.com", password: "password", next: "/reports" });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

describe("loginAdminAction", () => {
  it("reads the bare AuthSessionDto and stores the same session cookie fields", async () => {
    const { jar, store } = cookieJar();
    cookies.mockResolvedValue(store);
    fetchMock.mockResolvedValueOnce(json(authSession));
    const { loginAdminAction } = await import("@/features/auth/actions");
    const { getStoredAdminSession } = await import("@/lib/auth/session");

    await expect(loginAdminAction({ error: null }, loginForm())).rejects.toThrow(
      "REDIRECT:/reports",
    );

    expect((await readFetchCall(fetchMock, 0)).url).toBe("https://api.test/auth/email/login");
    expect([...jar.keys()]).toEqual(["momentbook_admin_session"]);
    // The encrypted cookie's payload: the session fields plus the JWT's own
    // `iat`/`exp`, as before v3, so an older cookie still reads.
    await expect(getStoredAdminSession(store as never)).resolves.toEqual({
      userId: "user-1",
      role: "admin",
      email: "admin@example.com",
      name: "Admin",
      accessToken,
      refreshToken,
      accessTokenExpiresAt: ACCESS_EXP * 1000,
      refreshTokenExpiresAt: REFRESH_EXP * 1000,
      iat: expect.any(Number),
      exp: REFRESH_EXP,
    });
  });

  it("rejects a body without user.id, as a v2 envelope has none", async () => {
    const { jar, store } = cookieJar();
    cookies.mockResolvedValue(store);
    fetchMock.mockResolvedValueOnce(
      json({ status: "success", data: { ...authSession, user: { _id: "user-1" } } }),
    );
    const { loginAdminAction } = await import("@/features/auth/actions");

    await expect(loginAdminAction({ error: null }, loginForm())).resolves.toEqual({
      error: "Incomplete login response.",
    });
    expect(jar.size).toBe(0);
  });

  it("refuses an account without the admin role", async () => {
    const { jar, store } = cookieJar();
    cookies.mockResolvedValue(store);
    fetchMock.mockResolvedValueOnce(
      json({ ...authSession, accessToken: jwt({ sub: "user-1", role: "USER", exp: ACCESS_EXP }) }),
    );
    const { loginAdminAction } = await import("@/features/auth/actions");

    await expect(loginAdminAction({ error: null }, loginForm())).resolves.toEqual({
      error: "This account does not have admin access.",
    });
    expect(jar.size).toBe(0);
  });
});

describe("logoutAdminAction", () => {
  it("ends the session at the API, clears the cookie and opens sign-in", async () => {
    const { jar, store } = cookieJar();
    cookies.mockResolvedValue(store);
    const { createAdminSession } = await import("@/lib/auth/session");
    const { buildAdminSession } = await import("@/lib/auth/session-schema");
    await createAdminSession(
      store as never,
      buildAdminSession(
        { accessToken, refreshToken },
        { userId: "user-1", email: "admin@example.com", name: "Admin" },
      ),
    );
    expect(jar.has("momentbook_admin_session")).toBe(true);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { logoutAdminAction } = await import("@/lib/auth/logout-action");

    await expect(landing(logoutAdminAction())).resolves.toBe("REDIRECT:/login?loggedOut=1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await readFetchCall(fetchMock, 0)).toMatchObject({
      url: "https://api.test/auth/logout",
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
    expect(jar.size).toBe(0);
  });
});

describe("auth services", () => {
  it("refreshAdminTokens returns the bare TokenPairDto", async () => {
    const pair = { accessToken: "a2", refreshToken: "r2", expiresIn: 900 };
    fetchMock.mockResolvedValueOnce(json(pair));
    const { refreshAdminTokens } = await import("@/lib/api/auth");

    await expect(refreshAdminTokens("r1")).resolves.toEqual(pair);
    expect((await readFetchCall(fetchMock, 0)).url).toBe("https://api.test/auth/refresh");
    expect((await readFetchCall(fetchMock, 0)).body).toBe('{"refreshToken":"r1"}');
  });

  it("logoutAdmin accepts the 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { logoutAdmin } = await import("@/lib/api/auth");

    await expect(logoutAdmin("r1")).resolves.toBeUndefined();
    expect((await readFetchCall(fetchMock, 0)).url).toBe("https://api.test/auth/logout");
    expect((await readFetchCall(fetchMock, 0)).body).toBe('{"refreshToken":"r1"}');
  });
});
