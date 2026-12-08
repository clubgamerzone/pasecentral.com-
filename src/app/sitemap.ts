import { database } from "@/lib/db";
import { publicIndexingEnabled, publicSitemap } from "@/lib/search-indexing";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  if (!publicIndexingEnabled()) return [];
  return publicSitemap(await database());
}
