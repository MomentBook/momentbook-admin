import "server-only";

import { createHash } from "node:crypto";
import type { AdminSession } from "./session-schema";

/**
 * Shows that a page of ours, rendered for this very session, asked to end it.
 * A page cannot clear a cookie while it renders, so it redirects to
 * `/session/invalidate`; without the proof any link to that address would sign
 * the admin out. Only someone who holds the access token can compute it, and
 * it gives nothing of the token away.
 */
export function buildSessionEndProof(session: Pick<AdminSession, "accessToken">): string {
  return createHash("sha256").update(`session-end:${session.accessToken}`).digest("base64url");
}

/**
 * Names the session whose refresh the API refused, so that `/session/refresh`
 * can tell it from a newer one another tab stored meanwhile (ADR 0017). It
 * gives nothing of the refresh token away.
 */
export function buildSpentSessionMark(session: Pick<AdminSession, "refreshToken">): string {
  return createHash("sha256").update(`session-spent:${session.refreshToken}`).digest("base64url");
}
