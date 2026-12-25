import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isBackendApiError } from "@/lib/api/client";
import { loadAttentionCounts, type AttentionCounts } from "./attention";
import { buildAdminSessionInvalidateHref } from "@/lib/navigation/paths";
import { requireAdminApiSession } from "@/lib/auth/session";
import { readSessionEnd } from "@/lib/auth/session-end";
import { buildSessionEndProof } from "@/lib/auth/session-end-proof";
import type { AdminSession } from "@/lib/auth/session-schema";

/**
 * Loads a workspace page: the page's own data and the attention counts for
 * the sidebar run in parallel under one admin session. `load` receives the
 * in-flight counts for pages that also show them. Backend 401/403 from
 * either invalidate the session and return the admin to `returnTo` after
 * signing in again.
 */
export async function loadWorkspacePage<T>(options: {
  returnTo: string;
  load: (accessToken: string, counts: Promise<AttentionCounts>) => Promise<T>;
}): Promise<{
  data: T;
  counts: AttentionCounts;
  session: AdminSession;
}> {
  const cookieStore = await cookies();
  const session = await requireAdminApiSession(cookieStore, options.returnTo);

  try {
    const countsPromise = loadAttentionCounts(session.accessToken);
    const [data, counts] = await Promise.all([
      options.load(session.accessToken, countsPromise),
      countsPromise,
    ]);

    return { data, counts, session };
  } catch (error) {
    const ended = isBackendApiError(error) ? readSessionEnd(error) : null;

    if (ended) {
      redirect(
        buildAdminSessionInvalidateHref({
          next: options.returnTo,
          error: ended,
          proof: buildSessionEndProof(session),
        }),
      );
    }

    throw error;
  }
}
