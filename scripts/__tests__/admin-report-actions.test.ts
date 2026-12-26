import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendApiError } from "@/lib/api/client";
import {
  clearAdminSession,
  cookies,
  form,
  landing,
  redirect,
  requireAdminActionSession,
  signedIn,
} from "./helpers/admin-request";

const updateAdminUserStatus = vi.fn();

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies }));
vi.mock("@/lib/auth/session", () => ({ clearAdminSession, requireAdminActionSession }));
vi.mock("@/lib/api/users", () => ({
  updateAdminUserStatus,
}));

function userStatusForm(fields: Record<string, string>) {
  return form({ returnTo: "/reports/report-1", userId: "u1", ...fields });
}

async function runUserStatusAction(formData: FormData): Promise<string> {
  const { updateAdminUserStatusAction } = await import("@/entities/user/status-action");
  return landing(updateAdminUserStatusAction(formData));
}

describe("updateAdminUserStatusAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("user status success uses the API result status", async () => {
    signedIn();
    updateAdminUserStatus.mockResolvedValue({ userId: "u1", status: "INACTIVE" });

    const result = await runUserStatusAction(userStatusForm({ status: "active" }));

    expect(updateAdminUserStatus).toHaveBeenCalledWith({
      accessToken: "token",
      userId: "u1",
      data: { status: "ACTIVE", reason: undefined },
    });
    expect(result).toBe(
      "REDIRECT:/reports/report-1?mutation=user_status_updated&userStatus=inactive",
    );
  });

  it("admin target 403 is a banner, not a logout", async () => {
    signedIn();
    updateAdminUserStatus.mockRejectedValue(
      new BackendApiError("Cannot change the status of an admin account.", 403),
    );

    const result = await runUserStatusAction(userStatusForm({ status: "banned" }));

    expect(clearAdminSession).not.toHaveBeenCalled();
    expect(result).toBe(
      "REDIRECT:/reports/report-1?error=user_update_failed&message=Cannot+change+the+status+of+an+admin+account.",
    );
  });

  it("passes the report the decision answers", async () => {
    signedIn();
    updateAdminUserStatus.mockResolvedValue({ userId: "u1", status: "BANNED" });

    await runUserStatusAction(userStatusForm({ status: "banned", reportId: "r-1" }));

    expect(updateAdminUserStatus).toHaveBeenCalledTimes(1);
    expect(updateAdminUserStatus.mock.calls[0]?.[0].data.reportId).toBe("r-1");
  });

  it("an empty reportId leaves the key out", async () => {
    signedIn();
    updateAdminUserStatus.mockResolvedValue({ userId: "u1", status: "BANNED" });

    await runUserStatusAction(userStatusForm({ status: "banned", reportId: " " }));

    expect(updateAdminUserStatus).toHaveBeenCalledTimes(1);
    expect(Object.keys(updateAdminUserStatus.mock.calls[0]?.[0].data)).not.toContain("reportId");
  });

  it("deleted account 409 is a banner", async () => {
    signedIn();
    updateAdminUserStatus.mockRejectedValue(
      new BackendApiError("Deleted accounts cannot change status.", 409),
    );

    const result = await runUserStatusAction(userStatusForm({ status: "banned" }));

    expect(clearAdminSession).not.toHaveBeenCalled();
    expect(result).toBe(
      "REDIRECT:/reports/report-1?error=user_update_failed&message=Deleted+accounts+cannot+change+status.",
    );
  });
});
