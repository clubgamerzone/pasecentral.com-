import type { Metadata } from "next";
import type { DB, Row } from "./db";
import { publicSearchRobots } from "./search-indexing";

export async function publicSharedEvent(db: DB, value: string, byId = false) {
  return (
    (
      await db.query(
        `SELECT e.id,e.slug,e.title,e.description,o.name AS organization_name,i.id AS image_id,i.path AS image_path
     FROM events e JOIN organizations o ON o.id=e.organization_id
     LEFT JOIN event_images i ON i.event_id=e.id AND i.path=e.cover_path
     WHERE e.${byId ? "id" : "slug"}=$1 AND e.status='published' AND e.archived_at IS NULL LIMIT 1`,
        [value],
      )
    ).rows[0] ?? null
  );
}

export function sharedEventMetadata(event: Row, origin: string): Metadata {
  const title = `${event.title} | ${event.organization_name || "Pase Central"}`;
  const description =
    String(event.description ?? "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200) ||
    `Conoce ${event.title} y compra tus entradas en Pase Central.`;
  const url = new URL(`/events/${encodeURIComponent(event.slug)}`, origin).href;
  const image = new URL(`/api/events/${event.id}/social-image`, origin);
  if (event.image_id) image.searchParams.set("cover", event.image_id);
  return {
    robots: publicSearchRobots(),
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "es_CO",
      siteName: "Pase Central",
      title,
      description,
      url,
      images: [
        {
          url: image.href,
          width: 1200,
          height: 630,
          type: "image/jpeg",
          alt: event.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image.href],
    },
  };
}
