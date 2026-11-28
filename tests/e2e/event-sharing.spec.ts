import { test, expect } from "@playwright/test";
test("Facebook recibe metadatos en HTML inicial y una imagen pública sin sesión", async ({
  request,
}) => {
  const state = await (await request.get("/api/state")).json();
  const event = state.events.find(
    (event: { status: string }) => event.status === "published",
  );
  expect(event).toBeTruthy();
  for (const prefix of ["events", "eventos"]) {
    const response = await request.get(`/${prefix}/${event.slug}`, {
      headers: { "User-Agent": "facebookexternalhit/1.1" },
    });
    expect(response.ok()).toBe(true);
    const html = await response.text();
    const head = html.split("</head>")[0];
    expect(head).toContain('property="og:image"');
    expect(head).toContain(`${event.title} | Pase Central · demostración`);
    expect(head).toContain('name="twitter:card" content="summary_large_image"');
    expect(head).toContain(`/api/events/${event.id}/social-image`);
  }
  const image = await request.get(`/api/events/${event.id}/social-image`);
  expect(image.ok()).toBe(true);
  expect(image.headers()["content-type"]).toBe("image/jpeg");
});
