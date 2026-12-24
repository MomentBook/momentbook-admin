import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminReportItemDto } from "@/lib/api/types";
import { isVisitorReport, VISITOR_REPORTER_ID } from "@/entities/report/model";
import { ReportDetailView } from "@/features/reports/components/report-detail-view";
import { ReportsListView, type ReportFilters } from "@/features/reports/components/reports-list-view";
import type { ReportsList } from "@/features/reports/loader";

// A report sent from the web page without signing in has the nil UUID for its
// reporter and no account behind it.

const getAdminReport = vi.fn();
const listAdminReports = vi.fn();

vi.mock("@/lib/api/reports", () => ({
  getAdminReport,
  listAdminReports,
  getAdminReportStats: vi.fn(),
}));
vi.mock("@/features/reports/actions", () => ({ updateAdminReportAction: vi.fn() }));
vi.mock("@/entities/user/status-action", () => ({ updateUserStatusAction: vi.fn() }));
vi.mock("@/lib/api/client", async () => {
  const fixtures = await import("../__fixtures__/admin-journeys");
  return {
    BackendApiError: fixtures.TestBackendApiError,
    isBackendApiError: fixtures.isTestBackendApiError,
  };
});
// The page without its session and shell: what it loads, then what it renders.
vi.mock("@/components/layout/workspace-page", () => ({
  renderWorkspacePage: async <T,>(options: {
    load: (accessToken: string) => Promise<T>;
    render: (data: T) => React.ReactElement;
  }) => options.render(await options.load("token")),
}));

const NIL_UUID = "00000000-0000-0000-0000-000000000000";
const MEMBER_ID = "0199a1b2-7d8e-7f01-9a2b-3c4d5e6f7a8b";

const memberReport: AdminReportItemDto = {
  id: "0199a1b2-3c4d-7e5f-8a9b-0c1d2e3f4a5b",
  reporterId: MEMBER_ID,
  reporter: {
    id: MEMBER_ID,
    name: "Mina",
    email: "mina@example.com",
    providerEmail: null,
    picture: null,
    status: "ACTIVE",
  },
  targetType: "PUBLISHED_JOURNEY",
  targetId: "V1StGXR8_Z5j",
  reason: "SPAM",
  description: "An advertisement.",
  status: "PENDING",
  adminNote: null,
  resolvedAt: null,
  resolvedBy: null,
  createdAt: "2026-12-24T08:00:00.000Z",
  updatedAt: "2026-12-24T08:00:00.000Z",
  targetUser: null,
  targetPublishedJourney: null,
  targetReportCounts: { totalReports: 1, effectiveReports: 0 },
};
const visitorReport: AdminReportItemDto = { ...memberReport, reporterId: NIL_UUID, reporter: null };

function renderDetail(report: AdminReportItemDto): string {
  return renderToStaticMarkup(
    <ReportDetailView
      banner={null}
      report={report}
      returnTo={`/reports/${report.id}`}
      targetHistory={{ items: [], total: 0 }}
      reporterHistory={{ items: [], total: 3 }}
    />,
  );
}

function renderList(items: AdminReportItemDto[], filters: ReportFilters = {}): string {
  const data: ReportsList = {
    reports: { items, total: items.length, page: 1, pages: 1 } as ReportsList["reports"],
    stats: {
      totalReports: 1,
      openReports: 1,
      pendingReports: 1,
      reviewedReports: 0,
      resolvedReports: 0,
      rejectedReports: 0,
    } as ReportsList["stats"],
  };
  return renderToStaticMarkup(<ReportsListView banner={null} data={data} filters={filters} />);
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("isVisitorReport", () => {
  it("is a report whose reporter is the nil UUID", () => {
    expect(VISITOR_REPORTER_ID).toBe(NIL_UUID);
    expect(isVisitorReport(visitorReport)).toBe(true);
    expect(isVisitorReport(memberReport)).toBe(false);
  });

  it("is not a member's report whose account is gone", () => {
    expect(isVisitorReport({ ...memberReport, reporter: null })).toBe(false);
  });
});

describe("the reports list", () => {
  it("names a visitor's report instead of showing the nil UUID", () => {
    const html = renderList([visitorReport]);

    expect(html).toContain("Not signed in");
    expect(html).not.toContain(NIL_UUID);
  });

  it("still names a member, or shows the id of one who is gone", () => {
    expect(renderList([memberReport])).toContain("Mina");
    expect(renderList([memberReport])).not.toContain("Not signed in");
    expect(renderList([{ ...memberReport, reporter: null }])).toContain(MEMBER_ID);
  });

  it("names the reporter filter of visitors' reports", () => {
    const html = renderList([], { reporterId: NIL_UUID });

    expect(html).toContain("Not signed in");
    expect(html).not.toMatch(new RegExp(`>${NIL_UUID}<`));
    expect(renderList([], { reporterId: MEMBER_ID })).toContain(`>${MEMBER_ID}<`);
  });
});

describe("the report detail", () => {
  it("shows a visitor's report without an account, its link or its status", () => {
    const html = renderDetail(visitorReport);

    expect(html).toContain("Not signed in");
    expect(html).toContain("Sent without signing in on");
    expect(html).not.toContain("/users/");
    expect(html).not.toContain("Unnamed user");
    expect(html).not.toContain("Account status");
    expect(html).not.toContain("Reporter ID");
  });

  it("does not take every visitor for one reporter", () => {
    expect(renderDetail(visitorReport)).not.toContain("Other reports by this reporter");
  });

  it("links to the visitors' reports, a filter the list accepts", () => {
    expect(renderDetail(visitorReport)).toContain(`href="/reports?reporterId=${NIL_UUID}"`);
  });

  it("keeps the decision and the note", () => {
    const html = renderDetail({ ...visitorReport, adminNote: "Seen before." });

    for (const status of ["PENDING", "REVIEWED", "RESOLVED", "REJECTED"]) {
      expect(html).toContain(`id="report-status-${status}"`);
    }
    expect(html).toContain('name="adminNote"');
    expect(html).toContain("Seen before.");
    expect(html).toContain("Save decision");
  });

  it("keeps a member's account, link and other reports", () => {
    const html = renderDetail(memberReport);

    expect(html).toContain(`href="/users/${MEMBER_ID}"`);
    expect(html).toContain("mina@example.com");
    expect(html).toContain("Filed by reporter on");
    expect(html).toContain("Other reports by this reporter");
    expect(html).not.toContain("Not signed in");
  });

  it.each([
    ["a link", "see https://evil.example/x", "see https://evil.example/x"],
    ["Markdown", "[click](https://evil.example/x)", "[click](https://evil.example/x)"],
    [
      "HTML",
      '<a href="https://evil.example/x">x</a><img src=x onerror=alert(1)>',
      "&lt;a href=&quot;https://evil.example/x&quot;&gt;x&lt;/a&gt;&lt;img src=x onerror=alert(1)&gt;",
    ],
  ])("shows %s in the explanation as the letters written", (_, description, shown) => {
    for (const html of [
      renderDetail({ ...visitorReport, description }),
      renderList([{ ...visitorReport, description }]),
    ]) {
      expect(html).toContain(`>${shown}</p>`);
      expect(html).not.toContain('href="https://evil.example');
      expect(html).not.toContain("<img");
    }
  });
});

describe("the report detail page", () => {
  async function openPage(report: AdminReportItemDto): Promise<void> {
    getAdminReport.mockResolvedValue(report);
    listAdminReports.mockResolvedValue({ items: [], total: 0, page: 1, pages: 0, limit: 5 });
    const { default: ReportDetailPage } = await import(
      "@/app/(workspace)/reports/[reportId]/page"
    );
    renderToStaticMarkup(
      await ReportDetailPage({
        params: Promise.resolve({ reportId: report.id }),
        searchParams: Promise.resolve({}),
      }),
    );
  }

  const queries = () => listAdminReports.mock.calls.map(([input]) => input.query);

  it("asks for a visitor's target only", async () => {
    await openPage(visitorReport);

    expect(queries()).toEqual([
      { page: 1, limit: 5, targetType: "PUBLISHED_JOURNEY", targetId: "V1StGXR8_Z5j" },
    ]);
  });

  it("asks for a member's other reports too", async () => {
    await openPage(memberReport);

    expect(queries()).toContainEqual({ page: 1, limit: 5, reporterId: MEMBER_ID });
    expect(queries()).toHaveLength(2);
  });
});
