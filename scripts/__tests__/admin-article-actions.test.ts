import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearAdminSession,
  cookies,
  form,
  redirect,
  requireAdminActionSession,
  signedIn,
} from "./helpers/admin-request";

const createAdminArticle = vi.fn();
const updateAdminArticle = vi.fn();
const deleteAdminArticle = vi.fn();
const loadAdminEditorialArticle = vi.fn();

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies }));
vi.mock("@/lib/auth/session", () => ({ clearAdminSession, requireAdminActionSession }));
vi.mock("@/lib/api/articles", () => ({
  createAdminArticle,
  deleteAdminArticle,
  updateAdminArticle,
}));

vi.mock("@/features/articles/loader", () => ({
  loadAdminEditorialArticle,
}));

async function loadArticleActionsModule() {
  return import("@/features/articles/actions");
}

afterEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
});

describe("createEditorialArticleAction", () => {
  it("redirects to the success banner after creating an article", async () => {
    signedIn({ accessToken: "admin-access-token" });
    createAdminArticle.mockResolvedValue({
      articleId: "article-123",
      slug: "fresh-guide",
    });
    loadAdminEditorialArticle.mockResolvedValue({
      id: "article-123",
      translationGroupId: "group-1",
      language: "en",
      locale: "en-US",
      category: "travel-guide",
      slug: "fresh-guide",
      title: "Fresh guide",
      summary: "Summary",
      body: "# Fresh guide",
      coverImage: null,
      readingMinutes: 3,
      authorName: "MomentBook Editorial",
      alternates: [],
      publishedAt: "2026-04-18T00:00:00.000Z",
      updatedAt: "2026-04-18T00:00:00.000Z",
    });

    const { createEditorialArticleAction } = await loadArticleActionsModule();
    const formData = form({
      language: "en",
      category: "travel-guide",
      title: "Fresh guide",
      body: "# Fresh guide",
    });

    await expect(createEditorialArticleAction(formData)).rejects.toThrow(
      "REDIRECT:/articles/article-123?mutation=article_created&articleSlug=fresh-guide",
    );
  });
});

describe("updateEditorialArticleAction", () => {
  it("sends only mutable article fields to the update API", async () => {
    signedIn({ accessToken: "admin-access-token" });
    const article = {
      id: "article-123",
      translationGroupId: "group-1",
      language: "en",
      locale: "en-US",
      category: "travel-guide",
      slug: "fresh-guide",
      title: "Fresh guide",
      summary: "Summary",
      body: "# Fresh guide",
      coverImage: null,
      readingMinutes: 3,
      authorName: "MomentBook Editorial",
      alternates: [],
      publishedAt: "2026-04-18T00:00:00.000Z",
      updatedAt: "2026-04-18T00:00:00.000Z",
    };
    loadAdminEditorialArticle.mockResolvedValue(article);
    updateAdminArticle.mockResolvedValue({
      articleId: "article-123",
      slug: "fresh-guide",
    });

    const { updateEditorialArticleAction } = await loadArticleActionsModule();
    const formData = form({
      articleId: "article-123",
      language: "ko",
      slug: "tampered-slug",
      translationGroupId: "tampered-group",
      category: "wellbeing-guide",
      title: "Fresh guide updated",
      body: "# Fresh guide updated",
    });

    await expect(updateEditorialArticleAction(formData)).rejects.toThrow(
      "REDIRECT:/articles/article-123?mutation=article_updated&articleSlug=fresh-guide",
    );

    expect(updateAdminArticle).toHaveBeenCalledWith({
      accessToken: "admin-access-token",
      articleId: "article-123",
      article: {
        category: "wellbeing-guide",
        title: "Fresh guide updated",
        body: "# Fresh guide updated",
      },
    });
  });
});
