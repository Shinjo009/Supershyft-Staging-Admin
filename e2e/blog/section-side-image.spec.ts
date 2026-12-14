import { test, expect } from "../fixtures/blogEditor";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#ff7a59"/><text x="200" y="160" font-size="36" text-anchor="middle" fill="#fff">Side image</text></svg>`;

test.describe("Blog section with a side image", () => {
  test.beforeEach(async ({ page }) => {
    // The mocked upload returns /media/blog/test.png; serve a real picture for it.
    await page.route("**/media/blog/test.png", (route) =>
      route.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG }),
    );
    // The shared mock answers unknown calls with {}; the editor needs an author list.
    await page.route(/\/blog\/authors(\?|$)/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { authors: [{ author_id: 1, name: "E2E Admin", phone: null, email: null, status: "active" }] },
          meta: {},
        }),
      }),
    );
    await page.goto("/blog/editor/501");
    await expect(page.getByLabel("Story text")).toBeVisible({ timeout: 20_000 });
  });

  test("adds an image beside the text, moves it right, and shows it in preview", async ({ page }) => {
    const story = page.getByLabel("Story text");
    await story.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");

    const sectionButton = page.getByRole("button", { name: "Insert section" });
    await expect(sectionButton).toBeEnabled({ timeout: 20_000 });
    await sectionButton.click();
    await page.keyboard.type("The State of Marketing in 2026");

    await expect(page.getByTestId("section-add-side-image")).toBeVisible();
    await page.getByTestId("section-side-image-input").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: Buffer.from("png"),
    });

    const section = story.locator('div[data-type="section"][data-image-src]');
    await expect(section).toHaveCount(1);
    await expect(section.locator(".story-section-media img")).toBeVisible();
    await expect(section.locator(".story-section-body")).toContainText("The State of Marketing in 2026");
    await expect(section).toHaveAttribute("data-image-position", "left");

    await page.getByTestId("section-image-right").click();
    await page.getByRole("button", { name: "30%" }).click();
    await expect(section).toHaveAttribute("data-image-position", "right");
    await expect(section).toHaveAttribute("data-image-width", "30");

    // Image and text sit side by side, image on the right.
    const imageBox = await section.locator(".story-section-media").boundingBox();
    const textBox = await section.locator(".story-section-body").boundingBox();
    expect(imageBox && textBox && imageBox.x > textBox.x).toBeTruthy();

    await page.keyboard.press("Escape");
    await page.screenshot({ path: "test-results/section-side-image-editor.png", fullPage: false });

    await page.getByRole("button", { name: /preview/i }).first().click();
    const shown = page.locator(".blog-section--with-image.blog-section--image-right");
    await expect(shown).toBeVisible();
    await expect(shown.locator(".blog-section-media img")).toBeVisible();
    await expect(shown).toContainText("The State of Marketing in 2026");
    await page.screenshot({ path: "test-results/section-side-image-preview.png", fullPage: false });
  });

  test("title section: any colour, image beside the title, full-width band; sections span the page", async ({ page }) => {
    await page.getByTestId("title-section-button").click();
    await page.getByTestId("title-section-on").click();
    // Any colour: pick a dark one from the picker (light text follows automatically).
    await page.getByTestId("title-section-panel").getByRole("button", { name: "#1E3A8A" }).click();
    await page.getByTestId("title-section-image-input").setInputFiles({
      name: "hero.png",
      mimeType: "image/png",
      buffer: Buffer.from("png"),
    });
    const title = page.getByTestId("writer-title-section");
    await expect(title).toHaveClass(/writer-title-section--with-image/);
    await expect(title).toHaveClass(/writer-title-section--dark/);
    await expect(title.locator(".writer-title-section-media img")).toBeVisible();
    await page.getByTestId("title-section-image-left").click();
    await expect(title).toHaveClass(/writer-title-section--image-left/);
    await page.keyboard.press("Escape");

    // A new content section spans the whole page width.
    const story = page.getByLabel("Story text");
    await story.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Insert section" }).click();
    await page.keyboard.type("Full width section text");
    await expect(story.locator('div[data-type="section"][data-full-width="true"]')).toHaveCount(1);
    await page.keyboard.press("Escape");
    await page.locator(".story-scroll").evaluate((element) => element.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/title-section-editor.png", fullPage: false });

    // Saving sends the title section and the full-width flag.
    const saved = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().includes("/blog/posts/501"),
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    const body = (await saved).postDataJSON();
    expect(body.header_section).toEqual(
      expect.objectContaining({
        style: { backgroundColor: "#1e3a8a" },
        image: expect.objectContaining({ src: "/media/blog/test.png" }),
        imagePosition: "left",
        imageWidth: 50,
      }),
    );
    expect(body.content.some((block: { tag: string; attributes?: { fullWidth?: boolean } }) =>
      block.tag === "section" && block.attributes?.fullWidth === true,
    )).toBe(true);

    await page.getByRole("button", { name: /preview/i }).first().click();
    const header = page.getByTestId("blog-title-section");
    await expect(header).toHaveClass(/blog-title-section--image-left/);
    await expect(header.locator(".blog-title-section-media img")).toBeVisible();
    await expect(page.locator(".blog-section--full")).toContainText("Full width section text");
    await page.screenshot({ path: "test-results/title-section-preview.png", fullPage: false });
  });
});
