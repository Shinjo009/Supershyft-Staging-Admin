import { test, expect } from "../fixtures/blogEditor";

test.describe("Blog title section CTA", () => {
  test.beforeEach(async ({ page }) => {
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

  test("adds a CTA inside the title section, not in the story body, and saves it", async ({ page }) => {
    await page.getByTestId("title-section-button").click();
    await page.getByTestId("title-section-on").click();
    await page.getByTestId("title-section-panel").getByRole("button", { name: "#1E3A8A" }).click();

    await page.getByTestId("title-section-add-cta").click();
    await page.getByTestId("title-section-cta-text").fill("Book a free call");
    await page.getByTestId("title-section-cta-href").fill("supershyft.com/contact");
    await page.getByTestId("title-section-cta-align-center").click();
    await page.keyboard.press("Escape");

    // The button is drawn inside the title section, and nothing was added to the story body.
    const title = page.getByTestId("writer-title-section");
    const cta = title.getByTestId("writer-title-section-cta");
    await expect(cta).toBeVisible();
    await expect(cta).toContainText("Book a free call");
    await expect(page.getByLabel("Story text").locator("[data-story-cta]")).toHaveCount(0);

    const titleBox = await title.boundingBox();
    const ctaBox = await cta.boundingBox();
    expect(titleBox && ctaBox).toBeTruthy();
    expect(ctaBox!.y).toBeGreaterThanOrEqual(titleBox!.y);
    expect(ctaBox!.y + ctaBox!.height).toBeLessThanOrEqual(titleBox!.y + titleBox!.height);
    await page.locator(".story-scroll").evaluate((element) => element.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/title-section-cta-editor.png", fullPage: false });

    // Saving sends the CTA as part of the title section.
    const saved = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().includes("/blog/posts/501"),
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    const body = (await saved).postDataJSON();
    expect(body.header_section.cta).toEqual(
      expect.objectContaining({
        tag: "a",
        type: "button",
        text: "Book a free call",
        alignment: "center",
        attributes: expect.objectContaining({ href: "https://supershyft.com/contact", target: "_blank" }),
      }),
    );
    expect(
      (body.content as { tag: string; type?: string }[]).some((block) => block.tag === "a" && block.type === "button"),
    ).toBe(false);

    // Preview shows the button inside the title band.
    await page.getByRole("button", { name: /preview/i }).first().click();
    const header = page.getByTestId("blog-title-section");
    const shown = header.getByTestId("blog-title-section-cta").locator("a.blog-cta");
    await expect(shown).toHaveText("Book a free call");
    await expect(shown).toHaveAttribute("href", "https://supershyft.com/contact");
    await page.screenshot({ path: "test-results/title-section-cta-preview.png", fullPage: false });
  });

  test("removing the CTA drops it from the title section", async ({ page }) => {
    await page.getByTestId("title-section-button").click();
    await page.getByTestId("title-section-on").click();
    await page.getByTestId("title-section-add-cta").click();
    await page.getByTestId("title-section-cta-text").fill("Go");
    await page.getByTestId("title-section-cta-href").fill("https://example.com");
    await expect(page.getByTestId("writer-title-section-cta")).toBeVisible();
    await page.getByTestId("title-section-cta-remove").click();
    await expect(page.getByTestId("writer-title-section-cta")).toHaveCount(0);
    await expect(page.getByTestId("title-section-add-cta")).toBeVisible();
  });

  test("toolbar CTA with the cursor in the title section adds the button inside it", async ({ page }) => {
    await page.getByTestId("title-section-button").click();
    await page.getByTestId("title-section-on").click();
    await page.keyboard.press("Escape");

    // Cursor in the description, as a writer would do, then the toolbar's CTA button.
    await page.getByPlaceholder("Description").click();
    await page.keyboard.type("Supershyft is a Bio-AI.");
    await page.getByRole("button", { name: "Insert CTA button" }).click();
    await expect(page.getByTestId("cta-target-title-section")).toBeVisible();
    const popover = page.locator(".tiptap-popover");
    await popover.getByLabel("Button name").fill("Bio-AI");
    await popover.getByLabel("Link").fill("https://supershyft.com/bio-ai");
    await popover.getByRole("button", { name: "Center" }).click();
    await popover.getByRole("button", { name: "Insert CTA" }).click();

    const cta = page.getByTestId("writer-title-section").getByTestId("writer-title-section-cta");
    await expect(cta).toContainText("Bio-AI");
    await expect(page.getByLabel("Story text").locator("[data-story-cta]")).toHaveCount(0);
    await page.locator(".story-scroll").evaluate((element) => element.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/title-section-cta-toolbar.png", fullPage: false });

    // Opening it again from the title edits the same button.
    await page.getByPlaceholder("Description").click();
    await page.getByRole("button", { name: "Edit CTA button" }).click();
    await expect(popover.getByLabel("Button name")).toHaveValue("Bio-AI");
    await popover.getByLabel("Button name").fill("Try Bio-AI");
    await popover.getByRole("button", { name: "Update CTA" }).click();
    await expect(cta).toContainText("Try Bio-AI");

    const saved = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().includes("/blog/posts/501"),
    );
    await page.getByRole("button", { name: "Save draft" }).click();
    const body = (await saved).postDataJSON();
    expect(body.header_section.cta).toEqual(
      expect.objectContaining({ text: "Try Bio-AI", alignment: "center" }),
    );
    expect(
      (body.content as { tag: string; type?: string }[]).some((block) => block.tag === "a" && block.type === "button"),
    ).toBe(false);
  });

  test("toolbar CTA with the cursor in the story text still goes into the story", async ({ page }) => {
    await page.getByTestId("title-section-button").click();
    await page.getByTestId("title-section-on").click();
    await page.keyboard.press("Escape");

    await page.getByLabel("Story text").click();
    await page.getByRole("button", { name: "Insert CTA button" }).click();
    await expect(page.getByTestId("cta-target-title-section")).toHaveCount(0);
    const popover = page.locator(".tiptap-popover");
    await popover.getByLabel("Button name").fill("Body button");
    await popover.getByLabel("Link").fill("https://example.com");
    await popover.getByRole("button", { name: "Insert CTA" }).click();

    await expect(page.getByLabel("Story text").locator("[data-story-cta]")).toHaveCount(1);
    await expect(page.getByTestId("writer-title-section-cta")).toHaveCount(0);
  });
});
