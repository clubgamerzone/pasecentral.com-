import { test, expect } from "@playwright/test";

test("no indexa ensayo ni páginas privadas y conserva canonical público", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/events",
    "/quienes-somos",
    "/admin",
    "/account",
    "/checkout/00000000-0000-4000-8000-000000000001",
  ]) {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  }
  await page.goto("/events");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/events$/,
  );
  const robots = await page.request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Disallow: /");
  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).not.toContain("<loc>");
});
