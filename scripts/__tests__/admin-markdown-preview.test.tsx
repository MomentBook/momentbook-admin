import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownPreview } from "@/features/articles/components/markdown-preview";

describe("MarkdownPreview images", () => {
  it("shows an image from an allowed host", () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview body="![A palace](https://upload.wikimedia.org/wikipedia/a.jpg)" />,
    );

    expect(html).toContain('<img src="https://upload.wikimedia.org/wikipedia/a.jpg" alt="A palace"');
  });

  it("shows a link in place of an image the page may not load, and keeps its caption", () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview body={"Before\n\n![A palace](https://images.example.com/a.jpg)\n\nAfter"} />,
    );

    expect(html).not.toContain("<img");
    expect(html).toContain("images.example.com");
    expect(html).toContain('href="https://images.example.com/a.jpg"');
    expect(html).toMatch(/<figcaption[^>]*>A palace<\/figcaption>/);
    expect(html).toContain("Before");
    expect(html).toContain("After");
  });

  it("keeps rendering while an address is half typed", () => {
    for (const url of ["https://", "https://[", "https://up"]) {
      expect(() => renderToStaticMarkup(<MarkdownPreview body={`![A](${url})`} />)).not.toThrow();
    }
  });
});
