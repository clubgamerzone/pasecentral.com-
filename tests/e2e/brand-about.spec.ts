import { test, expect } from "@playwright/test";
import sharp from "sharp";

test("quiénes somos es público sin JavaScript, explica la empresa y sus accesos y ofrece FAQ utilizables", async ({
  browser,
  request,
}) => {
  const response = await request.get("/quienes-somos");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain("ClubGamerZone");
  expect(html).toContain("admin@clubgamerzone.com");
  expect(html).toContain('property="og:image"');
  expect(html).toContain("/brand/pase-central-social.png");
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto("/quienes-somos");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Tu acceso a grandes experiencias.",
  );
  await expect(
    page.getByRole("heading", { name: "Tecnología con nombre propio." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Parqueaderos y accesos vehiculares" }),
  ).toBeVisible();
  const question = page
    .locator("details")
    .filter({ hasText: "¿Quién está detrás de Pase Central?" });
  await question.locator("summary").click();
  await expect(question.locator("p")).toBeVisible();
  await expect(question).toContainText(
    "no significa que todos los eventos sean producidos por ClubGamerZone",
  );
  const contact = page.locator("#contacto");
  await expect(
    contact.getByRole("link", { name: /admin@clubgamerzone.com/ }),
  ).toHaveAttribute("href", "mailto:admin@clubgamerzone.com");
  await expect(
    contact.getByRole("link", { name: /305 483 9092/ }),
  ).toHaveAttribute("href", "tel:+573054839092");
  await page
    .getByRole("link", { name: "condiciones de compra", exact: true })
    .click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Condiciones de compra",
  );
  await expect(page.locator("main")).not.toContainText(
    "Entorno de desarrollo:",
  );
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Aviso de privacidad",
  );
  await expect(page.locator("main")).not.toContainText(
    "Entorno de desarrollo:",
  );
  await expect(
    page.locator("main").getByRole("link", { name: "admin@clubgamerzone.com" }),
  ).toHaveAttribute("href", "mailto:admin@clubgamerzone.com");
  await context.close();
});

test("favicon, SVG y Apple icon sirven imágenes reales y aparecen en los metadatos", async ({
  request,
  page,
}) => {
  const icoResponse = await request.get("/favicon.ico");
  expect(icoResponse.ok()).toBeTruthy();
  expect(icoResponse.headers()["content-type"]).toMatch(/image\//);
  const ico = await icoResponse.body();
  expect(ico.readUInt16LE(0)).toBe(0);
  expect(ico.readUInt16LE(2)).toBe(1);
  expect(ico.readUInt16LE(4)).toBe(3);
  expect([ico[6], ico[22], ico[38]]).toEqual([16, 32, 48]);
  const icon = await request.get("/icon.svg");
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");
  expect(await icon.text()).toContain('aria-label="Pase Central"');
  const apple = await request.get("/apple-icon.png");
  expect(apple.headers()["content-type"]).toContain("image/png");
  expect(await sharp(await apple.body()).metadata()).toMatchObject({
    width: 180,
    height: 180,
    format: "png",
  });
  const social = await request.get("/brand/pase-central-social.png");
  expect(await sharp(await social.body()).metadata()).toMatchObject({
    width: 1200,
    height: 630,
    format: "png",
  });
  await page.goto("/quienes-somos");
  await expect(
    page.locator('link[rel="icon"][href*="favicon.ico"]'),
  ).toHaveCount(1);
  await expect(page.locator('link[rel="icon"][href*="icon.svg"]')).toHaveCount(
    1,
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page).toHaveTitle(
    /Quiénes somos \| Pase Central · ClubGamerZone/,
  );
});

test("marca y pie navegan desde la aplicación y mantienen el ancho en móvil y escritorio", async ({
  page,
}) => {
  await page.goto("/events");
  const sidebar = page.locator(".sidebar");
  await expect(sidebar.locator(".pc-brand-name")).toHaveText("Pase Central");
  await expect(sidebar.locator(".brand-icon")).toHaveCount(0);
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Un producto de ClubGamerZone");
  await footer
    .getByRole("link", { name: "Quiénes somos", exact: true })
    .click();
  await expect(page).toHaveURL(/\/quienes-somos$/);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
    await expect(page.locator(".public-header .pc-brand-name")).toBeVisible();
    const faq = page
      .locator("details")
      .filter({ hasText: "¿Pase Central sirve para algo más que fiestas?" });
    if ((await faq.getAttribute("open")) === null)
      await faq.locator("summary").click();
    await expect(faq.locator("p")).toBeVisible();
    if (width === 1440 || width === 390) {
      await page
        .locator(".about-hero")
        .screenshot({ path: `test-results/about-hero-${width}.png` });
      await page
        .getByRole("contentinfo")
        .screenshot({ path: `test-results/about-footer-${width}.png` });
      await page
        .locator(".about-faq")
        .screenshot({ path: `test-results/about-faq-${width}.png` });
    }
  }
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("contentinfo")).toBeHidden();
});
