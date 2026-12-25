import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cookies: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));

const COOKIE = "momentbook_admin_session";
const HOUR_MS = 3_600_000;

/** A request's cookies, recording what the response would set. */
function createCookieStore(value?: string) {
  const writes: Array<{ name: string; value: string }> = [];

  return {
    writes,
    get: (name: string) => (name === COOKIE && value ? { name, value } : undefined),
    set: (name: string, next: string) => {
      writes.push({ name, value: next });
    },
  };
}

function session(accessToken: string, refreshTokenExpiresAt = Date.now() + 24 * HOUR_MS) {
  return {
    userId: "user-1",
    role: "admin" as const,
    email: null,
    name: null,
    accessToken,
    refreshToken: "refresh",
    accessTokenExpiresAt: Date.now() + HOUR_MS,
    refreshTokenExpiresAt,
  };
}

async function encrypted(stored: ReturnType<typeof session>): Promise<string> {
  const { createAdminSession } = await import("@/lib/auth/session");
  const store = createCookieStore();
  await createAdminSession(store as never, stored);
  return store.writes[0].value;
}

async function open(path: string, cookie?: string) {
  const store = createCookieStore(cookie);
  mocks.cookies.mockResolvedValue(store);
  const route = path.startsWith("/session/refresh")
    ? await import("@/app/session/refresh/route")
    : await import("@/app/session/invalidate/route");
  const response = await route.GET(new Request(`https://admin.test${path}`));

  return {
    location: response.headers.get("location"),
    cleared: store.writes.some((write) => write.name === COOKIE && write.value === ""),
  };
}

/** Opens `path` and follows it through our own refresh route, as a browser
 * does, with the same cookie: nothing cleared it on the way. */
async function follow(path: string, cookie: string) {
  let answer = await open(path, cookie);

  while (!answer.cleared && answer.location?.startsWith("https://admin.test/session/refresh")) {
    answer = await open(answer.location.replace("https://admin.test", ""), cookie);
  }

  return answer;
}

async function ourLink(accessToken: string): Promise<string> {
  const { buildAdminSessionInvalidateHref } = await import("@/lib/navigation/paths");
  const { buildSessionEndProof } = await import("@/lib/auth/session-end-proof");

  return buildAdminSessionInvalidateHref({
    next: "/reviews",
    error: "session_expired",
    proof: buildSessionEndProof({ accessToken }),
  });
}

beforeEach(() => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "test-session-secret-of-32-characters");
  vi.stubEnv("NEXT_PUBLIC_ADMIN_SITE_URL", "https://admin.test");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.resetModules();
});

describe("ending a session by URL", () => {
  it("signs out when the link was made by our page for this session", async () => {
    // Only the API's word ends a session (ADR 0017).
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ statusCode: 401, message: "over" }, { status: 401 })),
    );
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.test");
    const cookie = await encrypted(session("access-1"));

    await expect(follow(await ourLink("access-1"), cookie)).resolves.toEqual({
      location: "https://admin.test/login?next=%2Freviews&error=session_expired",
      cleared: true,
    });
  });

  it("keeps the session when someone else's link asks for it", async () => {
    const cookie = await encrypted(session("access-1"));

    for (const path of [
      "/session/invalidate?next=/reviews&error=session_expired",
      "/session/invalidate?next=/reviews&proof=guess",
      await ourLink("another-session"),
    ]) {
      await expect(open(path, cookie)).resolves.toEqual({
        location: "https://admin.test/reviews",
        cleared: false,
      });
    }
  });

  // A link on another site: SameSite=Strict keeps the cookie out of the
  // request, but the browser would still obey a Set-Cookie in the answer.
  it("clears nothing when the request brought no cookie", async () => {
    for (const path of ["/session/invalidate?next=/reviews", "/session/refresh?next=/reviews"]) {
      await expect(open(path)).resolves.toEqual({
        location: "https://admin.test/login?next=%2Freviews&error=session_expired",
        cleared: false,
      });
    }
  });

  it("still clears an expired or unreadable cookie", async () => {
    const expired = await encrypted(session("access-1", Date.now() - 1000));

    for (const cookie of [expired, "not-a-session"]) {
      for (const path of ["/session/invalidate?next=/reviews", "/session/refresh?next=/reviews"]) {
        await expect(open(path, cookie)).resolves.toEqual({
          location: "https://admin.test/login?next=%2Freviews&error=session_expired",
          cleared: true,
        });
      }
    }
  });
});
