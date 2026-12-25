import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What a refresh does to the session the browser holds. Signing in again now
// takes a code, so a cookie goes only when the API said the session is over.

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  }),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const COOKIE = "momentbook_admin_session";
const SITE = "https://admin.test";

function jwt(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part(claims)}.sig`;
}

const seconds = (fromNow: number) => Math.floor(Date.now() / 1000) + fromNow;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The API's refresh: a token works once, and answers 401 after that. */
function rotatingApi() {
  const used = new Set<string>();
  const seen: string[] = [];
  let next = 1;

  return {
    seen,
    fetch: async (input: Request) => {
      const { refreshToken } = (await input.json()) as { refreshToken: string };
      seen.push(refreshToken);

      if (used.has(refreshToken)) {
        return json({ statusCode: 401, errorCode: null, message: "used" }, 401);
      }

      used.add(refreshToken);
      next += 1;
      return json({
        accessToken: jwt({ role: "admin", exp: seconds(900), n: next }),
        refreshToken: jwt({ exp: seconds(86_400), n: next }),
        expiresIn: 900,
      });
    },
  };
}

/** One browser's cookies, shared by its tabs. A request reads them when it is
 * sent; an answer writes them when it arrives. */
class Browser {
  jar = new Map<string, string>();

  store() {
    const sent = new Map(this.jar);
    const writes: Array<[string, string]> = [];

    return {
      writes,
      get: (name: string) => (sent.has(name) ? { name, value: sent.get(name) } : undefined),
      set: (name: string, value: string) => {
        writes.push([name, value]);
      },
      arrive: () => {
        for (const [name, value] of writes) {
          if (value) this.jar.set(name, value);
          else this.jar.delete(name);
        }
      },
    };
  }

  async send(path: string, headers: Record<string, string> = {}) {
    const store = this.store();
    mocks.cookies.mockResolvedValue(store);
    const { GET } = await import("@/app/session/refresh/route");
    const response = await GET(new Request(`${SITE}${path}`, { headers }));
    return { store, response, location: response.headers.get("location")?.replace(SITE, "") ?? null };
  }

  /** Follows `/session/refresh` until it leaves that route. */
  async follow(path: string): Promise<string> {
    let at = path;

    for (let hops = 0; at.startsWith("/session/refresh"); hops += 1) {
      if (hops > 8) throw new Error(`redirect loop at ${at}`);
      const { store, location } = await this.send(at);
      store.arrive();
      at = location ?? "";
    }

    return at;
  }

  get signedIn() {
    return this.jar.has(COOKIE);
  }
}

async function signedInBrowser(refreshToken = jwt({ exp: seconds(86_400), n: 1 })) {
  const browser = new Browser();
  const { createAdminSession } = await import("@/lib/auth/session");
  const store = browser.store();
  await createAdminSession(store as never, {
    userId: "user-1",
    role: "admin",
    email: "admin@example.com",
    name: null,
    accessToken: jwt({ role: "admin", exp: seconds(20), n: 1 }),
    refreshToken,
    accessTokenExpiresAt: Date.now() + 20_000,
    refreshTokenExpiresAt: Date.now() + 86_400_000,
  });
  store.arrive();
  return browser;
}

const fetchMock = vi.fn();
let waited: number[];

beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "test-session-secret-of-32-characters");
  vi.stubEnv("NEXT_PUBLIC_ADMIN_SITE_URL", SITE);
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.test");
  vi.stubGlobal("fetch", fetchMock);
  waited = [];
  const realSetTimeout = globalThis.setTimeout;
  vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => {
    waited.push(ms);
    return realSetTimeout(run, 0);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  mocks.redirect.mockImplementation((href: string) => {
    throw new Error(`REDIRECT:${href}`);
  });
  vi.resetModules();
});

describe("two tabs refreshing one session at once", () => {
  it.each(["winner first", "loser first"])("stays signed in in both (%s)", async (order) => {
    const api = rotatingApi();
    fetchMock.mockImplementation(api.fetch);
    const browser = await signedInBrowser();

    // Both requests leave with the same cookie.
    const winner = await (async () => {
      const store = browser.store();
      mocks.cookies.mockResolvedValue(store);
      const { GET } = await import("@/app/session/refresh/route");
      const response = await GET(new Request(`${SITE}/session/refresh?next=/comments`));
      return { store, location: response.headers.get("location")?.replace(SITE, "") };
    })();
    const loser = await browser.send("/session/refresh?next=/audit-log");

    if (order === "winner first") {
      winner.store.arrive();
      loser.store.arrive();
      expect(browser.signedIn).toBe(true);
      await expect(browser.follow(loser.location ?? "")).resolves.toBe("/audit-log");
    } else {
      // The refusal arrives and is followed while the new cookie is on its way.
      loser.store.arrive();
      const look = await browser.send(loser.location ?? "");
      look.store.arrive();
      expect(browser.signedIn).toBe(true);
      winner.store.arrive();
      await expect(browser.follow(look.location ?? "")).resolves.toBe("/audit-log");
    }

    expect(winner.location).toBe("/comments");
    expect(browser.signedIn).toBe(true);
    // A used token sent again later makes the API revoke every session.
    expect(api.seen).toHaveLength(2);
  });
});

describe("a refresh the API refuses", () => {
  it("signs out once the browser still holds the refused session", async () => {
    fetchMock.mockImplementation(async () => json({ statusCode: 401, message: "x" }, 401));
    const browser = await signedInBrowser();

    await expect(browser.follow("/session/refresh?next=/reviews")).resolves.toBe(
      "/login?next=%2Freviews&error=session_expired",
    );
    expect(browser.signedIn).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("says so when another sign-in replaced the session, without waiting", async () => {
    fetchMock.mockImplementation(async () =>
      json({ statusCode: 401, errorCode: "SESSION_SUPERSEDED", message: "x" }, 401),
    );
    const browser = await signedInBrowser();

    await expect(browser.follow("/session/refresh?next=/reviews")).resolves.toBe(
      "/login?next=%2Freviews&error=session_superseded",
    );
    expect(browser.signedIn).toBe(false);
    expect(waited).toEqual([]);
  });

  it("signs a banned admin out as access denied", async () => {
    fetchMock.mockImplementation(async () =>
      json({ statusCode: 403, errorCode: "ACCOUNT_BANNED", message: "x" }, 403),
    );
    const browser = await signedInBrowser();

    await expect(browser.follow("/session/refresh?next=/reviews")).resolves.toBe(
      "/login?next=%2Freviews&error=admin_access_denied",
    );
    expect(browser.signedIn).toBe(false);
  });

  it("does not decide for a request the browser did not navigate with", async () => {
    fetchMock.mockImplementation(async () => json({ statusCode: 401, message: "x" }, 401));
    const browser = await signedInBrowser();
    const { location } = await browser.send("/session/refresh?next=/reviews");

    // Next fetches an action's redirect on the server and drops its cookies.
    const { response, store } = await browser.send(location ?? "", { "Sec-Fetch-Dest": "empty" });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(store.writes).toEqual([]);
  });

  it("does not renew for one either, so a click cannot land on a blank page", async () => {
    const api = rotatingApi();
    fetchMock.mockImplementation(api.fetch);
    const browser = await signedInBrowser();

    const { response, store } = await browser.send("/session/refresh?next=/reviews", {
      "Sec-Fetch-Dest": "empty",
    });

    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(store.writes).toEqual([]);
    expect(api.seen).toEqual([]);
  });
});

describe("a refresh the API could not answer", () => {
  it.each([
    ["the network", async () => Promise.reject(new TypeError("fetch failed"))],
    ["a 500", async () => json({ statusCode: 500, message: "x" }, 500)],
    ["a 503", async () => json({ statusCode: 503, message: "x" }, 503)],
    ["a 429", async () => json({ statusCode: 429, message: "x" }, 429)],
    ["a 403 that is not the API's", async () => new Response("<html>blocked</html>", { status: 403 })],
    ["a body that is no token pair", async () => json({})],
  ])("keeps the session after %s", async (_name, answer) => {
    fetchMock.mockImplementation(answer);
    const browser = await signedInBrowser();

    await expect(browser.follow("/session/refresh?next=/reviews")).resolves.toBe(
      "/login?next=%2Freviews&error=service_unavailable",
    );
    expect(browser.signedIn).toBe(true);
  });
});

describe("a server action that meets a refresh", () => {
  async function act(browser: Browser) {
    const store = browser.store();
    const { requireAdminActionSession } = await import("@/lib/auth/session");
    let location = "";

    try {
      await requireAdminActionSession(store as never, "/reviews?mutation=old");
    } catch (error) {
      location = (error as Error).message.replace("REDIRECT:", "");
    }

    store.arrive();
    return location;
  }

  it("says the change was not sent, and keeps a session another tab renewed", async () => {
    const api = rotatingApi();
    fetchMock.mockImplementation(api.fetch);
    const browser = await signedInBrowser();
    const winner = await browser.send("/session/refresh?next=/comments");
    const location = await act(browser);
    winner.store.arrive();

    await expect(browser.follow(location)).resolves.toBe("/reviews?error=change_not_sent");
    expect(browser.signedIn).toBe(true);
  });

  it("keeps the session when the API cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const browser = await signedInBrowser();

    await expect(act(browser)).resolves.toBe(
      "/login?next=%2Freviews%3Ferror%3Dchange_not_sent&error=service_unavailable",
    );
    expect(browser.signedIn).toBe(true);
  });
});

describe("a page the API answered with a 401", () => {
  async function invalidate(browser: Browser, headers: Record<string, string> = {}) {
    const { buildSessionEndProof } = await import("@/lib/auth/session-end-proof");
    const { buildAdminSessionInvalidateHref } = await import("@/lib/navigation/paths");
    const { getStoredAdminSession } = await import("@/lib/auth/session");
    const store = browser.store();
    const session = await getStoredAdminSession(store as never);
    const href = buildAdminSessionInvalidateHref({
      next: "/reviews",
      error: "session_expired",
      proof: buildSessionEndProof(session!),
    });
    mocks.cookies.mockResolvedValue(store);
    const { GET } = await import("@/app/session/invalidate/route");
    const response = await GET(new Request(SITE + href, { headers }));
    store.arrive();
    return { response, store, location: response.headers.get("location")?.replace(SITE, "") ?? "" };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("says when another sign-in ended the session", async () => {
    fetchMock.mockImplementation(async () =>
      json({ statusCode: 401, errorCode: "SESSION_SUPERSEDED", message: "x" }, 401),
    );
    const browser = await signedInBrowser();
    const { location } = await invalidate(browser);

    await expect(browser.follow(location)).resolves.toBe(
      "/login?next=%2Freviews&error=session_superseded",
    );
    expect(browser.signedIn).toBe(false);
  });

  it("goes on when only the access token was refused", async () => {
    fetchMock.mockImplementation(rotatingApi().fetch);
    const browser = await signedInBrowser();
    const before = browser.jar.get(COOKIE);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 5 * 60_000 });

    await expect(invalidate(browser)).resolves.toMatchObject({ location: "/reviews" });
    expect(browser.signedIn).toBe(true);
    expect(browser.jar.get(COOKIE)).not.toBe(before);
  });

  it("ends a session that was refused again right after it was stored", async () => {
    fetchMock.mockImplementation(rotatingApi().fetch);
    const browser = await signedInBrowser();

    await expect(invalidate(browser)).resolves.toMatchObject({
      location: "/login?next=%2Freviews&error=session_expired",
    });
    expect(browser.signedIn).toBe(false);
  });

  it("keeps the session when the API does not answer", async () => {
    fetchMock.mockImplementation(async () => json({ statusCode: 503, message: "x" }, 503));
    const browser = await signedInBrowser();

    await expect(invalidate(browser)).resolves.toMatchObject({
      location: "/login?next=%2Freviews&error=service_unavailable",
    });
    expect(browser.signedIn).toBe(true);
  });

  it("sends no token for a request the browser did not navigate with", async () => {
    const browser = await signedInBrowser();
    const { response, store } = await invalidate(browser, { "Sec-Fetch-Dest": "empty" });

    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(store.writes).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a refresh whose answer was lost", () => {
  it("asks once more at once, and goes on", async () => {
    fetchMock.mockImplementationOnce(async () => json({ statusCode: 503, message: "x" }, 503));
    fetchMock.mockImplementation(rotatingApi().fetch);
    const browser = await signedInBrowser();

    await expect(browser.follow("/session/refresh?next=/reviews")).resolves.toBe("/reviews");
    expect(browser.signedIn).toBe(true);
  });

  it("signs out when the token had been used up, and sends it no more", async () => {
    const api = rotatingApi();
    fetchMock.mockImplementationOnce(async (input: Request) => {
      await api.fetch(input);
      throw new TypeError("socket closed");
    });
    fetchMock.mockImplementation(api.fetch);
    const browser = await signedInBrowser();

    await expect(browser.follow("/session/refresh?next=/reviews")).resolves.toBe(
      "/login?next=%2Freviews&error=session_expired",
    );
    expect(api.seen).toHaveLength(2);
    expect(browser.signedIn).toBe(false);
  });

  it("does not repeat a 429", async () => {
    fetchMock.mockImplementation(async () => json({ statusCode: 429, message: "x" }, 429));
    const browser = await signedInBrowser();
    await browser.follow("/session/refresh?next=/reviews");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
