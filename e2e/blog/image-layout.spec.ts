import { test, expect } from "../fixtures/blogEditor";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#2563eb"/><text x="200" y="160" font-size="36" text-anchor="middle" fill="#fff">Layout</text></svg>`;

test.describe("Blog standalone image width and align", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/media/blog/test.png", (route) =>
      route.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG }),
    );
    await page.goto("/blog/editor/501");
    await expect(page.getByLabel("Story text")).toBeVisible({ timeout: 20_000 });
  });

  test("sets 50% centered image in editor, preview, and save payload", async ({ page }) => {
    const story = page.getByLabel("Story text");
    await story.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");

    await page.getByRole("button", { name: "Add image" }).click();
    const upload = page.locator(".tiptap-image-upload").first();
    await expect(upload).toBeVisible({ timeout: 10_000 });

    const fileInput = upload.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "layout.png",
      mimeType: "image/png",
      buffer: Buffer.from("png"),
    });

    const img = story.locator('img[src*="media/blog"]');
    await expect(img).toBeVisible({ timeout: 15_000 });
    await img.click();

    await expect(page.getByTestId("image-layout-button")).toBeVisible();
    await page.getByTestId("image-layout-button").click();
    await page.getByTestId("image-width-50").click();
    await page.getByTestId("image-height-75").click();
    await page.getByTestId("image-align-center").click();

    await expect(img).toHaveAttribute("data-width", "50");
    await expect(img).toHaveAttribute("data-height", "75");
    await expect(img).toHaveAttribute("data-align", "center");

    let savedContent: unknown;
    await page.route(/\/blog\/posts(\/\d+)?(\?|$)/, async (route) => {
      const method = route.request().method();
      if (method === "POST" || method === "PUT") {
        try {
          const body = route.request().postDataJSON() as { content?: unknown };
          savedContent = body?.content;
        } catch {
          /* ignore */
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ data: { id: 501, slug: "untitled-draft" }, meta: {} }),
        });
        return;
      }
      await route.fallback();
    });

    await page.getByRole("button", { name: /^Preview$/i }).click();
    const preview = page.locator(".blog-media.blog-media--w50.blog-media--h75.blog-media--center");
    await expect(preview).toBeVisible({ timeout: 10_000 });
    await expect(preview).toHaveAttribute("data-width", "50");
    await expect(preview).toHaveAttribute("data-height", "75");
    await expect(preview).toHaveAttribute("data-align", "center");
    await expect(preview.locator("img")).toBeVisible();

    await page.getByRole("button", { name: "Close preview" }).click();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect.poll(() => Array.isArray(savedContent), { timeout: 15_000 }).toBeTruthy();
    const blocks = savedContent as Array<{ tag?: string; attributes?: Record<string, unknown> }>;
    const image = blocks.find((block) => block.tag === "img");
    expect(image?.attributes?.width).toBe(50);
    expect(image?.attributes?.height).toBe(75);
    expect(image?.attributes?.align).toBe("center");
  });
});
