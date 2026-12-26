import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendApiError } from "@/lib/api/client";
import { cookies, redirect, requireAdminApiSession, signedIn } from "./helpers/admin-request";

const loadAttentionCounts = vi.fn();
const loadAdminOverview = vi.fn();

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies }));
vi.mock("@/lib/auth/session", () => ({ requireAdminApiSession }));
vi.mock("@/lib/workspace/attention", () => ({ loadAttentionCounts }));
vi.mock("@/features/overview/loader", () => ({ loadAdminOverview }));

const counts = {
  pendingReviews: 0,
  translationPending: 0,
  translationEnqueueFailed: 0,
  openReports: 0,
  pendingReports: 0,
  reviewedReports: 0,
  asOf: "2026-10-21T12:00:00.000Z",
};

afterEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

describe("AdminIndexPage", () => {
  it("legacy tab redirect", async () => {
    const { default: AdminIndexPage } = await import("@/app/(workspace)/page");

    await expect(
      AdminIndexPage({
        searchParams: Promise.resolve({ tab: "reviews", status: "all", page: "2" }),
      }),
    ).rejects.toThrow("REDIRECT:/reviews?status=all&page=2");
    await expect(
      AdminIndexPage({ searchParams: Promise.resolve({ tab: "live" }) }),
    ).rejects.toThrow("REDIRECT:/reviews");
    await expect(
      AdminIndexPage({ searchParams: Promise.resolve({ tab: "reports", status: "PENDING" }) }),
    ).rejects.toThrow("REDIRECT:/reports?status=PENDING");
    expect(requireAdminApiSession).not.toHaveBeenCalled();
  });
});

describe("loadWorkspacePage", () => {
  it("loadWorkspacePage maps 401 to session invalidate", async () => {
    signedIn({ accessToken: "t" });
    loadAttentionCounts.mockResolvedValue(counts);
    const { loadWorkspacePage } = await import("@/lib/workspace/load-workspace-page");

    await expect(
      loadWorkspacePage({
        returnTo: "/reviews?status=approved",
        load: async () => {
          throw new BackendApiError("expired", 401);
        },
      }),
    ).rejects.toThrow(
      "REDIRECT:/session/invalidate?next=%2Freviews%3Fstatus%3Dapproved&error=session_expired",
    );
  });

  it("loadWorkspacePage asks for a sign-in with a code when the account turned it on", async () => {
    signedIn({ accessToken: "t" });
    loadAttentionCounts.mockResolvedValue(counts);
    const { loadWorkspacePage } = await import("@/lib/workspace/load-workspace-page");

    await expect(
      loadWorkspacePage({
        returnTo: "/reviews",
        load: async () => {
          throw Object.assign(new BackendApiError("refused", 403), {
            errorCode: "TWO_FACTOR_REQUIRED",
          });
        },
      }),
    ).rejects.toThrow(
      "REDIRECT:/session/invalidate?next=%2Freviews&error=two_factor_required",
    );
  });

  it("loadWorkspacePage maps a 403 from the counts to access denied", async () => {
    signedIn({ accessToken: "t" });
    loadAttentionCounts.mockRejectedValue(new BackendApiError("denied", 403));
    const { loadWorkspacePage } = await import("@/lib/workspace/load-workspace-page");

    await expect(
      loadWorkspacePage({ returnTo: "/", load: async () => "data" }),
    ).rejects.toThrow("REDIRECT:/session/invalidate?next=%2F&error=admin_access_denied");
  });

  it("loadWorkspacePage passes the counts to the page loader", async () => {
    const session = { accessToken: "t", email: "admin@example.com" };
    signedIn(session);
    loadAttentionCounts.mockResolvedValue(counts);
    const { loadWorkspacePage } = await import("@/lib/workspace/load-workspace-page");

    const result = await loadWorkspacePage({
      returnTo: "/reviews",
      load: async (accessToken, countsPromise) => ({
        accessToken,
        pending: (await countsPromise).pendingReviews,
      }),
    });

    expect(result).toEqual({ data: { accessToken: "t", pending: 0 }, counts, session });
    expect(loadAttentionCounts).toHaveBeenCalledWith("t");
  });
});
