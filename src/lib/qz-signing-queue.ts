// Only retry the HTTP signature, before QZ sends anything to the printer.
// Never retry qz.print: a lost device response may follow a successful print.
export function qzSigningQueue(
  fetcher: typeof fetch = (...args) => fetch(...args),
  now = () => performance.now(),
  wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
) {
  let tail: Promise<unknown> = Promise.resolve();
  let last: number | undefined;
  return {
    sign(request: string): Promise<string> {
      const operation = tail.then(async () => {
        for (let attempt = 0; ; attempt++) {
          if (last !== undefined) {
            const delay = 1250 - (now() - last);
            if (delay > 0) await wait(delay);
          }
          last = now();
          const res = await fetcher("/api/printing/sign", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ request }),
            signal: AbortSignal.timeout(20000),
          });
          if (res.status === 429 && attempt < 2) {
            void res.body?.cancel().catch(() => {});
            const header = res.headers.get("Retry-After");
            const seconds =
              header && /^\d+$/.test(header) ? Number(header) : 60;
            // Server uses a 60s window. Wait beyond it, including other tabs.
            await wait((Math.max(60, Math.min(120, seconds)) + 1) * 1000);
            continue;
          }
          const body = await res.json().catch(() => ({}));
          if (!res.ok)
            throw new Error(
              body.error || `No se pudo firmar la impresión (${res.status}).`,
            );
          if (typeof body.signature !== "string" || !body.signature)
            throw new Error(
              "La respuesta de firma no es válida. No se envió la boleta.",
            );
          return body.signature;
        }
      });
      tail = operation.catch(() => {});
      return operation;
    },
  };
}

export type PrintProgress = { submitted: number; total: number };
export class QzPrintInterrupted extends Error {
  constructor(public readonly submitted: number) {
    super(
      "Se interrumpió el envío. Revisa el papel antes de repetir las boletas enviadas o la boleta en curso.",
    );
  }
}
