import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import {
  publicSharedEvent,
  sharedEventMetadata,
} from "../src/lib/event-sharing";
const mocks = vi.hoisted(() => ({ query: vi.fn(), image: vi.fn() }));
vi.mock("@/lib/db", () => ({ database: async () => ({ query: mocks.query }) }));
vi.mock("@/lib/event-images", () => ({ readEventImage: mocks.image }));
import { GET } from "../src/app/api/events/[eventId]/social-image/route";
const db = new PGlite();
const id = "00000000-0000-4000-8000-000000000001";
const draft = "00000000-0000-4000-8000-000000000002";
const removed = "00000000-0000-4000-8000-000000000003";
beforeAll(async () => {
  await db.exec(`CREATE TABLE organizations(id uuid,name text);
    INSERT INTO organizations VALUES ('${id}','Organizador de ensayo');
    CREATE TABLE events(id uuid,slug text,title text,description text,cover_path text,status text,archived_at timestamptz,organization_id uuid DEFAULT '${id}');
    CREATE TABLE event_images(id uuid,event_id uuid,path text);
    INSERT INTO events(id,slug,title,description,cover_path,status) VALUES ('${id}','fiesta','Fiesta & música','<p>Ven a bailar</p>',NULL,'published'),
    ('${draft}','privado','Secreto',NULL,NULL,'draft'),('${removed}','cancelado','Privado',NULL,NULL,'cancelled');`);
});
beforeEach(() => {
  mocks.query.mockImplementation((sql, values) => db.query(sql, values));
  mocks.image.mockReset();
});
afterAll(() => db.close());
describe("vista previa pública de eventos", () => {
  it("no expone eventos archivados aunque conserven estado publicado", async () => {
    await db.query("UPDATE events SET archived_at=now() WHERE id=$1", [id]);
    try {
      expect(
        await publicSharedEvent({ query: mocks.query } as never, id, true),
      ).toBeNull();
    } finally {
      await db.query("UPDATE events SET archived_at=NULL WHERE id=$1", [id]);
    }
  });
  it("genera OG/Twitter y canonical con descripción limpia y URL absoluta", async () => {
    const event = await publicSharedEvent(
      { query: mocks.query } as never,
      "fiesta",
    );
    const meta = sharedEventMetadata(event, "https://pasecentral.app");
    expect(meta.title).toBe("Fiesta & música | Organizador de ensayo");
    expect(meta.openGraph).toMatchObject({ title: meta.title });
    expect(meta.twitter).toMatchObject({ title: meta.title });
    expect(meta.description).toBe("Ven a bailar");
    expect(meta.alternates?.canonical).toBe(
      "https://pasecentral.app/events/fiesta",
    );
    expect(meta.openGraph).toMatchObject({
      images: [{ width: 1200, height: 630, type: "image/jpeg" }],
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(
      sharedEventMetadata(
        { ...event, image_id: "new-cover", description: "" },
        "https://pasecentral.app",
      ).openGraph,
    ).toMatchObject({
      images: [
        {
          url: `https://pasecentral.app/api/events/${id}/social-image?cover=new-cover`,
        },
      ],
    });
  });
  it("no expone borradores, cancelados o eventos inexistentes", async () => {
    for (const value of [
      draft,
      removed,
      "00000000-0000-4000-8000-000000000004",
    ]) {
      expect(
        await publicSharedEvent({ query: mocks.query } as never, value, true),
      ).toBeNull();
      expect(
        (
          await GET(new Request("https://example.test"), {
            params: Promise.resolve({ eventId: value }),
          })
        ).status,
      ).toBe(404);
    }
    expect(mocks.image).not.toHaveBeenCalled();
  });
  it("sirve JPEG1200x630 sin sesión y conserva portada completa, con fallback si falta", async () => {
    const get = () =>
      GET(new Request("https://example.test"), {
        params: Promise.resolve({ eventId: id }),
      });
    let response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(
      await sharp(Buffer.from(await response.arrayBuffer())).metadata(),
    ).toMatchObject({ width: 1200, height: 630 });
    await db.query("UPDATE events SET cover_path='poster' WHERE id=$1", [id]);
    await db.query("INSERT INTO event_images VALUES($1,$2,'poster')", [
      draft,
      id,
    ]);
    mocks.image.mockResolvedValue(
      await sharp({
        create: { width: 100, height: 300, channels: 3, background: "red" },
      })
        .png()
        .toBuffer(),
    );
    response = await get();
    expect(mocks.image).toHaveBeenCalledWith("poster");
    const { data, info } = await sharp(
      Buffer.from(await response.arrayBuffer()),
    )
      .raw()
      .toBuffer({ resolveWithObject: true });
    const center = (315 * info.width + 600) * info.channels;
    expect(data[center]).toBeGreaterThan(240);
    expect(data[0]).toBeLessThan(30); // Letterboxing preserves the whole portrait poster.
  });
});
