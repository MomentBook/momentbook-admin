import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedImageUrl } from "@/lib/security/image-origins";

// What proxy() leaves for the page to read: Next.js carries an overridden
// request header on the response under this prefix.
const REQUEST_HEADER = "x-middleware-request-";

async function runProxy(headers: Record<string, string> = {}) {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_IS_LOCAL", "false");
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.test/core");
  vi.stubEnv("NEXT_PUBLIC_PUBLIC_IMAGE_ORIGIN", "https://images.test/path");
  const { proxy } = await import("@/proxy");
  const response = proxy(new NextRequest("https://admin.test/login", { headers }));
  const sent = response.headers.get("content-security-policy") ?? "";
  const [page, sameOrigin] = sent.split(", ");

  return { response, page, sameOrigin, nonce: page.match(/'nonce-([^']+)'/)?.[1] };
}

function directive(policy: string, name: string): string[] {
  const found = policy.split("; ").find((entry) => entry.startsWith(`${name} `));
  return found?.split(" ").slice(1) ?? [];
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("content security policy", () => {
  it("runs inline scripts only with the request's nonce", async () => {
    const { page, nonce } = await runProxy();

    expect(nonce).toBeTruthy();
    expect(directive(page, "script-src")).toEqual(["'self'", `'nonce-${nonce}'`]);
  });

  it("makes a new nonce for every request", async () => {
    expect((await runProxy()).nonce).not.toBe((await runProxy()).nonce);
  });

  it("hands the page the same policy and nonce, over anything the client sent", async () => {
    const { response, page, nonce } = await runProxy({
      "content-security-policy": "script-src 'nonce-forged'",
      "x-nonce": "forged",
    });

    expect(response.headers.get(`${REQUEST_HEADER}content-security-policy`)).toBe(page);
    expect(response.headers.get(`${REQUEST_HEADER}x-nonce`)).toBe(nonce);
  });

  it("keeps scripts from other hosts out even when they carry the nonce", async () => {
    const { sameOrigin } = await runProxy();

    expect(sameOrigin).toBe("script-src 'self' 'unsafe-inline'");
  });

  it("allows images only from the places the screens use", async () => {
    const { page } = await runProxy();

    expect(directive(page, "img-src")).toEqual([
      "'self'",
      "data:",
      "https://cdn.momentbook.app",
      "https://cdn-dev.momentbook.app",
      "https://d1mnbpnyxoksha.cloudfront.net",
      "https://d17831w57uibmm.cloudfront.net",
      "https://upload.wikimedia.org",
      "https://images.test",
    ]);
  });

  it("keeps the other directives", async () => {
    const { page } = await runProxy();

    expect(directive(page, "default-src")).toEqual(["'self'"]);
    expect(directive(page, "connect-src")).toEqual(["'self'", "https://api.test"]);
    expect(directive(page, "font-src")).toEqual(["'self'", "data:"]);
    expect(directive(page, "style-src")).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directive(page, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(page, "base-uri")).toEqual(["'self'"]);
    expect(directive(page, "form-action")).toEqual(["'self'"]);
  });
});

describe("isAllowedImageUrl", () => {
  it("accepts the CDN and Wikimedia over https", () => {
    expect(isAllowedImageUrl("https://cdn.momentbook.app/a.webp")).toBe(true);
    expect(isAllowedImageUrl("https://upload.wikimedia.org/wikipedia/a.jpg")).toBe(true);
  });

  it("rejects other hosts, http, look-alikes and text that is no URL", () => {
    for (const url of [
      "https://images.example.com/a.jpg",
      "http://upload.wikimedia.org/wikipedia/a.jpg",
      "https://upload.wikimedia.org.example.com/a.jpg",
      "not a url",
    ]) {
      expect(isAllowedImageUrl(url)).toBe(false);
    }
  });
});
