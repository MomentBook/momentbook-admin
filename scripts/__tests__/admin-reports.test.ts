import { describe, expect, it } from "vitest";
import { parseAdminWorkspaceTab } from "@/lib/navigation/paths";
import {
  getReportReasonLabel,
  getReportStatusLabel,
  getReportTargetTypeLabel,
  parseReportReason,
  parseReporterId,
} from "@/entities/report/model";
import { resolveReportBanner } from "@/features/reports/flash";

describe("admin reports paths and helpers", () => {
  it("parses the reports workspace tab", () => {
    expect(parseAdminWorkspaceTab("reports")).toBe("reports");
  });

  it("returns human-readable labels for report statuses and reasons", () => {
    expect(getReportStatusLabel("PENDING")).toBe("Pending");
    expect(getReportStatusLabel("RESOLVED")).toBe("Resolved");
    expect(getReportReasonLabel("SPAM")).toBe("Spam");
    expect(getReportReasonLabel("ABUSE")).toBe("Abuse");
    expect(getReportReasonLabel("HATE")).toBe("Hate speech");
    expect(getReportReasonLabel("SEXUAL")).toBe("Sexual content");
    expect(getReportReasonLabel("INAPPROPRIATE")).toBe("Inappropriate");
    expect(getReportTargetTypeLabel("USER")).toBe("User Account");
    expect(getReportTargetTypeLabel("PUBLISHED_JOURNEY")).toBe("Published Journey");
  });

  it("parseReportReason drops unknown values", () => {
    expect(parseReportReason("HARASSMENT")).toBeUndefined();
    expect(parseReportReason("HATE")).toBe("HATE");
    expect(parseReportReason(null)).toBeUndefined();
  });

  it("reporterId must be a UUID or is dropped", () => {
    // The API validates reporterId with @IsUUID() and answers 400 otherwise.
    expect(parseReporterId("abc")).toBeUndefined();
    expect(parseReporterId(null)).toBeUndefined();
    expect(parseReporterId(" 00000000-0000-7000-8000-00000000de01 ")).toBe(
      "00000000-0000-7000-8000-00000000de01",
    );
  });

  it("resolves banner messages for report mutations and errors", () => {
    const updateBanner = resolveReportBanner({
      error: null,
      mutation: "report_updated",
      status: "RESOLVED",
    });
    expect(updateBanner).toEqual({
      tone: "success",
      message: "Report status updated to RESOLVED.",
    });

    const userBanBanner = resolveReportBanner({
      error: null,
      mutation: "user_status_updated",
      userStatus: "banned",
    });
    expect(userBanBanner).toEqual({
      tone: "success",
      message: "User has been banned and all active sessions revoked.",
    });

    const errorBanner = resolveReportBanner({
      error: "report_not_found",
    });
    expect(errorBanner).toEqual({
      tone: "error",
      message: "Report not found.",
    });
  });
});
