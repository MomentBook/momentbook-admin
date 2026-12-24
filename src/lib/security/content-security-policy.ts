import "server-only";

import { env, requiresHttpsUrls } from "@/lib/env";
import { IMAGE_ORIGINS } from "./image-origins";

const LOCAL_API_ORIGINS = ["http://localhost:3001", "http://127.0.0.1:3001"];

function readOrigins(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  try {
    const { origin, protocol } = new URL(value.trim());
    const allowed = requiresHttpsUrls(env) ? ["https:"] : ["https:", "http:"];
    return allowed.includes(protocol) ? [origin] : [];
  } catch {
    return [];
  }
}

function directive(name: string, sources: string[]): string {
  return [name, ...new Set(sources)].join(" ");
}

/** The policy a page renders under. Next.js reads the nonce back from it and
 * puts it on its own scripts, so any other inline script does not run. */
export function buildContentSecurityPolicy(nonce: string): string {
  const local = process.env.NODE_ENV === "production" ? [] : LOCAL_API_ORIGINS;

  return [
    directive("default-src", ["'self'"]),
    directive("connect-src", ["'self'", ...readOrigins(env.NEXT_PUBLIC_API_BASE_URL), ...local]),
    directive("img-src", [
      "'self'",
      "data:",
      ...IMAGE_ORIGINS,
      ...readOrigins(env.NEXT_PUBLIC_PUBLIC_IMAGE_ORIGIN),
      ...local,
    ]),
    directive("font-src", ["'self'", "data:"]),
    directive("style-src", ["'self'", "'unsafe-inline'"]),
    directive("script-src", ["'self'", `'nonce-${nonce}'`]),
    directive("frame-ancestors", ["'none'"]),
    directive("base-uri", ["'self'"]),
    directive("form-action", ["'self'"]),
  ].join("; ");
}

/** A second policy, sent beside the first; a script must pass both. Cloudflare
 * writes its analytics script into our HTML and may copy the page's nonce onto
 * it, and a nonce lets a script in from any host. This one has no nonce, so
 * scripts from other hosts stay out either way. */
export const SAME_ORIGIN_SCRIPTS_POLICY = "script-src 'self' 'unsafe-inline'";
