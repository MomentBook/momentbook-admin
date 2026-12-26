import { vi } from "vitest";
import type { AdminSession } from "@/lib/auth/session-schema";

// What the admin's code meets on a request: Next's redirect and cookies, the
// session, a submitted form, a token. A test names the modules it replaces
// itself, since vitest reads `vi.mock` only there:
//
//   vi.mock("next/navigation", () => ({ redirect }));
//   vi.mock("next/headers", () => ({ cookies }));
//   vi.mock("@/lib/auth/session", () => ({ clearAdminSession, requireAdminActionSession }));
//
// and imports the code under test inside its tests, after this module exists.

/** Next's `redirect` never returns; this one throws where it was sent. */
export const redirect = vi.fn((href: string): never => {
  throw new Error(`REDIRECT:${href}`);
});
export const cookies = vi.fn();
export const requireAdminActionSession = vi.fn();
export const requireAdminApiSession = vi.fn();
export const clearAdminSession = vi.fn();

export const cookieStore = { name: "cookie-store" };

/** An admin is signed in, for tests that replace `@/lib/auth/session`. */
export function signedIn(session: Partial<AdminSession> = { accessToken: "token" }) {
  cookies.mockResolvedValue(cookieStore);
  requireAdminActionSession.mockResolvedValue(session);
  requireAdminApiSession.mockResolvedValue(session);
}

/** A browser's cookies behind Next's store, for tests of the real session. */
export function cookieJar() {
  const jar = new Map<string, string>();

  return {
    jar,
    store: {
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
    },
  };
}

export function form(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) formData.set(name, value);
  return formData;
}

/** Where an action sent the admin (`REDIRECT:<href>`); one that returns fails. */
export async function landing(action: Promise<unknown>): Promise<string> {
  try {
    await action;
  } catch (error) {
    return (error as Error).message;
  }

  throw new Error("expected a redirect");
}

/** An unsigned JWT; the admin decodes claims without verifying them. */
export function jwt(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none", typ: "JWT" })}.${part(claims)}.sig`;
}

/** Runs every `setTimeout` at once; the answer lists how long each asked for.
 * `vi.unstubAllGlobals()` ends it. */
export function skipWaits(): number[] {
  const waited: number[] = [];
  const realSetTimeout = globalThis.setTimeout;
  vi.stubGlobal("setTimeout", (run: () => void, ms = 0) => {
    waited.push(ms);
    return realSetTimeout(run, 0);
  });
  return waited;
}
