import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendApiError } from "@/lib/api/client";
import {
  clearAdminSession,
  cookies,
  form,
  redirect,
  requireAdminActionSession,
  signedIn,
} from "./helpers/admin-request";

const updateReviewStatus = vi.fn();
const requeueJourneyReview = vi.fn();
const findNextPendingPublicId = vi.fn();

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies }));
vi.mock("@/lib/auth/session", () => ({ clearAdminSession, requireAdminActionSession }));
vi.mock("@/lib/api/journeys", () => ({
  requeueJourneyReview,
  updateReviewStatus,
}));

vi.mock("@/features/reviews/queue-loader", () => ({
  findNextPendingPublicId,
}));

async function loadActionsModule() {
  return import("@/features/reviews/actions");
}

function decisionForm(fields: Record<string, string>) {
  return form({ returnTo: "/reviews/public-123", targetPublicId: "public-123", ...fields });
}

function mockDecision(status: "APPROVED" | "REJECTED" | "PENDING") {
  signedIn({ accessToken: "admin-access-token" });
  updateReviewStatus.mockResolvedValue({ publicId: "public-123", review: { status } });
}

afterEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

describe("updatePublishedJourneyReviewAction", () => {
  it("redirects to the success banner query after a successful review update", async () => {
    signedIn({ accessToken: "admin-access-token" });
    updateReviewStatus.mockResolvedValue({
      publicId: "public-123",
      review: {
        status: "APPROVED",
      },
    });

    const { updatePublishedJourneyReviewAction } = await loadActionsModule();
    const formData = decisionForm({ reviewStatus: "APPROVED" });

    await expect(updatePublishedJourneyReviewAction(formData)).rejects.toThrow(
      "REDIRECT:/reviews/public-123?targetPublicId=public-123&mutation=review_updated&reviewStatus=APPROVED",
    );
    expect(updateReviewStatus).toHaveBeenCalledWith({
      accessToken: "admin-access-token",
      publicId: "public-123",
      status: "APPROVED",
    });
    expect(clearAdminSession).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledTimes(1);
  });
});

describe("updatePublishedJourneyReviewAction queue flow", () => {
  it("advances to the next pending journey", async () => {
    mockDecision("APPROVED");
    findNextPendingPublicId.mockResolvedValue("public-456");
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "APPROVED", queueStatus: "pending", publishOperationId: "op-1" }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews/public-456?status=pending&targetPublicId=public-123&mutation=review_updated&reviewStatus=APPROVED",
    );
    expect(updateReviewStatus).toHaveBeenCalledWith({
      accessToken: "admin-access-token",
      publicId: "public-123",
      status: "APPROVED",
      publishOperationId: "op-1",
    });
    expect(findNextPendingPublicId).toHaveBeenCalledWith({
      accessToken: "admin-access-token",
      excludePublicId: "public-123",
    });
  });

  it("advances to the queue when nothing else is pending", async () => {
    mockDecision("REJECTED");
    findNextPendingPublicId.mockResolvedValue(null);
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "REJECTED", queueStatus: "pending" }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews?targetPublicId=public-123&mutation=review_updated&reviewStatus=REJECTED",
    );
  });

  it("stay checkbox keeps the journey", async () => {
    mockDecision("APPROVED");
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "APPROVED", queueStatus: "pending", stay: "1" }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews/public-123?targetPublicId=public-123&mutation=review_updated&reviewStatus=APPROVED",
    );
    expect(findNextPendingPublicId).not.toHaveBeenCalled();
  });

  it("decisions from another tab stay on the journey", async () => {
    mockDecision("APPROVED");
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({
          returnTo: "/reviews/public-123?status=translation",
          reviewStatus: "APPROVED",
          queueStatus: "translation",
        }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews/public-123?status=translation&targetPublicId=public-123&mutation=review_updated&reviewStatus=APPROVED",
    );
    expect(findNextPendingPublicId).not.toHaveBeenCalled();
  });

  it("move to pending and approve-without-translation never advance", async () => {
    mockDecision("PENDING");
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "PENDING", queueStatus: "pending" }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews/public-123?targetPublicId=public-123&mutation=review_updated&reviewStatus=PENDING",
    );

    mockDecision("APPROVED");
    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({
          reviewStatus: "APPROVED",
          queueStatus: "pending",
          acceptUntranslated: "true",
          publishOperationId: "op-1",
        }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews/public-123?targetPublicId=public-123&mutation=review_updated&reviewStatus=APPROVED",
    );
    expect(updateReviewStatus).toHaveBeenLastCalledWith({
      accessToken: "admin-access-token",
      publicId: "public-123",
      status: "APPROVED",
      publishOperationId: "op-1",
      acceptUntranslated: true,
    });
    expect(findNextPendingPublicId).not.toHaveBeenCalled();
  });

  it("next lookup failure still reports the committed decision", async () => {
    mockDecision("APPROVED");
    findNextPendingPublicId.mockRejectedValue(new BackendApiError("boom", 500));
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "APPROVED", queueStatus: "pending" }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews?targetPublicId=public-123&mutation=review_updated&reviewStatus=APPROVED",
    );
  });

  it("conflict stays on the journey", async () => {
    signedIn({ accessToken: "admin-access-token" });
    updateReviewStatus.mockRejectedValue(
      new BackendApiError("Republished", 400, "REVIEW_STATE_CONFLICT"),
    );
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "APPROVED", queueStatus: "pending", publishOperationId: "op-1" }),
      ),
    ).rejects.toThrow(
      "REDIRECT:/reviews/public-123?targetPublicId=public-123&error=review_state_conflict",
    );
    expect(findNextPendingPublicId).not.toHaveBeenCalled();
    expect(updateReviewStatus).toHaveBeenCalledTimes(1);
  });

  it("session expiry during decision goes to login", async () => {
    signedIn({ accessToken: "admin-access-token" });
    updateReviewStatus.mockRejectedValue(new BackendApiError("Expired", 401));
    const { updatePublishedJourneyReviewAction } = await loadActionsModule();

    await expect(
      updatePublishedJourneyReviewAction(
        decisionForm({ reviewStatus: "APPROVED", queueStatus: "pending" }),
      ),
    ).rejects.toThrow("REDIRECT:/login?next=%2Freviews%2Fpublic-123&error=session_expired");
    expect(clearAdminSession).toHaveBeenCalledTimes(1);
  });
});

describe("requeueJourneyReviewAction", () => {
  it("an upstream failure on requeue maps to review_requeue_failed", async () => {
    signedIn({ accessToken: "admin-access-token" });
    requeueJourneyReview.mockRejectedValue(new BackendApiError("Bad gateway", 502));
    const { requeueJourneyReviewAction } = await loadActionsModule();

    await expect(requeueJourneyReviewAction(decisionForm({}))).rejects.toThrow(
      "REDIRECT:/reviews/public-123?targetPublicId=public-123&error=review_requeue_failed",
    );
  });
});
