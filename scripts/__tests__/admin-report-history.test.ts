import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendApiError } from "@/lib/api/client";

const listAdminReports = vi.fn();

vi.mock("@/lib/api/reports", () => ({
  listAdminReports,
  getAdminReport: vi.fn(),
  getAdminReportStats: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

describe("loadReportHistory", () => {
  it("filters by target with a default limit of 5", async () => {
    listAdminReports.mockResolvedValue({
      items: [{ id: "r1" }],
      total: 7,
      page: 1,
      pages: 2,
      limit: 5,
      hasMore: true,
    });
    const { loadReportHistory } = await import("@/entities/report/history");

    const history = await loadReportHistory({
      accessToken: "t",
      targetType: "PUBLISHED_JOURNEY",
      targetId: "public-1",
    });

    expect(listAdminReports).toHaveBeenCalledWith({
      accessToken: "t",
      query: { page: 1, limit: 5, targetType: "PUBLISHED_JOURNEY", targetId: "public-1" },
    });
    expect(history).toEqual({ items: [{ id: "r1" }], total: 7 });
  });

  it("filters by reporter", async () => {
    listAdminReports.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pages: 0,
      limit: 3,
      hasMore: false,
    });
    const { loadReportHistory } = await import("@/entities/report/history");

    await loadReportHistory({ accessToken: "t", reporterId: "user-9", limit: 3 });

    expect(listAdminReports).toHaveBeenCalledWith({
      accessToken: "t",
      query: { page: 1, limit: 3, reporterId: "user-9" },
    });
  });
});

describe("loadReportHistoryOrNull", () => {
  it("returns null when the reports endpoint fails", async () => {
    listAdminReports.mockRejectedValue(new BackendApiError("boom", 500));
    const { loadReportHistoryOrNull } = await import("@/entities/report/history");

    await expect(
      loadReportHistoryOrNull({ accessToken: "t", targetType: "USER", targetId: "u1" }),
    ).resolves.toBeNull();
  });

  it("still propagates an expired session", async () => {
    listAdminReports.mockRejectedValue(new BackendApiError("expired", 401));
    const { loadReportHistoryOrNull } = await import("@/entities/report/history");

    await expect(
      loadReportHistoryOrNull({ accessToken: "t", targetType: "USER", targetId: "u1" }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});
