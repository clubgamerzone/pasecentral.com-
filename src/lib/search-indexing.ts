import type { Metadata, MetadataRoute } from "next";
import type { DB } from "./db";

export function publicIndexingEnabled() {
  return (
    process.env.APP_MODE === "production" &&
    process.env.APP_ENVIRONMENT === "production" &&
    process.env.WOMPI_ENV === "production" &&
    process.env.APP_URL === "https://pasecentral.app" &&
    (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production")
  );
}
export function publicSearchRobots(): Metadata["robots"] {
  const enabled = publicIndexingEnabled();
  return { index: enabled, follow: enabled };
}
export function searchRobotsFile(): MetadataRoute.Robots {
  if (!publicIndexingEnabled())
    return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/api/state$",
        "/api/events/*/social-image",
        "/api/event-images/",
      ],
      disallow: ["/api/", "/auth/"],
    },
    sitemap: "https://pasecentral.app/sitemap.xml",
  };
}
export async function publicSitemap(db: DB): Promise<MetadataRoute.Sitemap> {
  if (!publicIndexingEnabled()) return [];
  const events = (
    await db.query(
      "SELECT slug FROM events WHERE status='published' AND archived_at IS NULL ORDER BY slug",
    )
  ).rows;
  return [
    { url: "https://pasecentral.app/events" },
    { url: "https://pasecentral.app/quienes-somos" },
    ...events.map((e) => ({
      url: `https://pasecentral.app/events/${encodeURIComponent(e.slug)}`,
    })),
  ];
}
