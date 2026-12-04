import { expect, it, vi } from "vitest";
import { qzSigningQueue } from "../src/lib/qz-signing-queue";

it("firma300 solicitudes concurrentes en secuencia a menos de60/min, sin duplicar solicitudes", async () => {
  let time = 0,
    active = 0;
  const times: number[] = [],
    requests: string[] = [];
  const fetcher = vi.fn(async (_: unknown, init?: RequestInit) => {
    expect(++active).toBe(1);
    times.push(time);
    requests.push(JSON.parse(String(init?.body)).request);
    await Promise.resolve();
    active--;
    return Response.json({ signature: "firma-ficticia" });
  });
  const queue = qzSigningQueue(
    fetcher as typeof fetch,
    () => time,
    async (ms) => {
      time += ms;
    },
  );
  const values = Array.from(
    { length: 300 },
    (_, i) => `solicitud-ficticia-${i}`,
  );
  await expect(
    Promise.all(values.map((v) => queue.sign(v))),
  ).resolves.toHaveLength(300);
  expect(requests).toEqual(values);
  expect(fetcher).toHaveBeenCalledTimes(300);
  for (const start of times)
    expect(
      times.filter((t) => t >= start && t < start + 60000).length,
    ).toBeLessThanOrEqual(48);
});

it("429 espera Retry-After y reintenta solo la misma firma antes de continuar la cola", async () => {
  let time = 0;
  const seen: { request: string; time: number }[] = [];
  const fetcher = vi.fn(async (_: unknown, init?: RequestInit) => {
    seen.push({ request: JSON.parse(String(init?.body)).request, time });
    return seen.length === 1
      ? Response.json(
          { error: "Límite" },
          { status: 429, headers: { "Retry-After": "90" } },
        )
      : Response.json({ signature: "firma" });
  });
  const queue = qzSigningQueue(
    fetcher as typeof fetch,
    () => time,
    async (ms) => {
      time += ms;
    },
  );
  await Promise.all([queue.sign("A"), queue.sign("B")]);
  expect(seen.map((s) => s.request)).toEqual(["A", "A", "B"]);
  expect(seen[1].time - seen[0].time).toBeGreaterThanOrEqual(91000);
  expect(seen[2].time - seen[1].time).toBeGreaterThanOrEqual(1250);
});

it("detiene429 persistente tras tres intentos y no bloquea solicitudes posteriores", async () => {
  let time = 0;
  const fetcher = vi.fn(async () =>
    Response.json({ error: "Límite" }, { status: 429 }),
  );
  const queue = qzSigningQueue(
    fetcher as typeof fetch,
    () => time,
    async (ms) => {
      time += ms;
    },
  );
  await expect(queue.sign("A")).rejects.toThrow("Límite");
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(time).toBeGreaterThanOrEqual(122000);
  fetcher.mockResolvedValueOnce(Response.json({ signature: "recuperada" }));
  await expect(queue.sign("B")).resolves.toBe("recuperada");
});

it("no reintenta errores ajenos a429 ni acepta una respuesta sin firma", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ error: "Sin permiso" }, { status: 403 }),
  );
  const queue = qzSigningQueue(
    fetcher as typeof fetch,
    () => 10000,
    async () => {},
  );
  await expect(queue.sign("A")).rejects.toThrow("Sin permiso");
  expect(fetcher).toHaveBeenCalledTimes(1);
  fetcher.mockResolvedValueOnce(Response.json({}));
  await expect(queue.sign("B")).rejects.toThrow("respuesta de firma");
});
