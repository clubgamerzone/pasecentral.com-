"use client";
import { PurchaseLimitFields } from "./purchase-limits";
import { useEffect, useRef, useState } from "react";
import type { Row } from "@/lib/db";
import { TicketArtEditor } from "./ticket-art-editor";
import { useApp, Field } from "./app";
import { formValues } from "./operations";
import {
  EventCapacity,
  EventSchedule,
  TicketCapacity,
  scheduleValues,
} from "./enhanced-fields";
export function EventDetails({ event: e }: { event: Row }) {
  const { run, busy, refresh, notify } = useApp();
  const [uploading, setUploading] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [previews, setPreviews] = useState<
    { id: string; url: string; name: string; failed: boolean }[]
  >([]);
  const previewUrls = useRef(new Map<string, string>());
  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);
  function discardPreview(id: string) {
    const url = previewUrls.current.get(id);
    if (url) URL.revokeObjectURL(url);
    previewUrls.current.delete(id);
    setPreviews((previous) => previous.filter((p) => p.id !== id));
  }
  async function images(files: File[]) {
    try {
      if (files.length + e.images.length > 8)
        throw new Error("Puedes guardar hasta 8 imágenes por evento");
      for (const file of files) {
        if (file.size > 4 * 1024 * 1024)
          throw new Error("Cada imagen debe pesar como máximo 4 MB");
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
          throw new Error("Usa imágenes JPG, PNG o WebP");
      }
      for (const url of previewUrls.current.values()) URL.revokeObjectURL(url);
      previewUrls.current.clear();
      const batch = files.map((file, index) => {
        const id = `${Date.now()}-${index}`,
          url = URL.createObjectURL(file);
        previewUrls.current.set(id, url);
        return { id, url, name: file.name, failed: false };
      });
      setPreviews(batch);
      setUploading(true);
      for (const [index, file] of files.entries()) {
        const body = new FormData();
        body.append("image", file);
        const response = await fetch(`/api/events/${e.id}/images`, {
          method: "POST",
          body,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        await refresh();
        discardPreview(batch[index].id);
      }
      notify("Imágenes guardadas");
    } catch (err) {
      setPreviews((previous) => previous.map((p) => ({ ...p, failed: true })));
      notify((err as Error).message, true);
    } finally {
      await refresh();
      setUploading(false);
    }
  }
  async function remove(id: string) {
    setUploading(true);
    try {
      const response = await fetch(`/api/event-images/${id}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await refresh();
      notify("Imagen eliminada");
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setUploading(false);
    }
  }
  const fields = [
    "title",
    "description",
    "venue_name",
    "address",
    "capacity",
    "max_tickets_per_order",
    "max_active_tickets_per_user",
    "starts_at",
    "ends_at",
    "admission_starts_at",
    "admission_ends_at",
  ];
  return (
    <div className="section-stack">
      <section className="panel">
        <h2>Editar evento</h2>
        <p className="helper" style={{ margin: "12px 0 20px" }}>
          El enlace de compra se conserva. El aforo incluye las entradas
          comprometidas y las reservas vigentes.
        </p>
        <form
          key={JSON.stringify(fields.map((k) => e[k]))}
          className="form-grid"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const values = formValues(ev.currentTarget);
            scheduleValues(values);
            await run(
              { action: "update_event", event_id: e.id, ...values },
              "Evento actualizado",
            );
          }}
        >
          <Field
            name="title"
            label="Nombre del evento"
            defaultValue={e.title}
          />
          <EventCapacity event={e} />
          <Field
            name="venue_name"
            label="Nombre del recinto"
            defaultValue={e.venue_name}
          />
          <Field name="address" label="Dirección" defaultValue={e.address} />
          <EventSchedule event={e} />
          <PurchaseLimitFields event={e} />
          <label className="field full">
            <span>Descripción del evento</span>
            <textarea
              name="description"
              rows={7}
              maxLength={5000}
              defaultValue={e.description}
            />
          </label>
          <button className="btn primary" disabled={busy}>
            Guardar cambios del evento
          </button>
        </form>
        <p className="helper" style={{ marginTop: 16 }}>
          Los precios y nombres guardados en ventas anteriores se conservan. Si
          cambias fecha o lugar, avisa a los compradores; los PDF enviados
          anteriormente conservan su información original.
        </p>
      </section>
      <TicketArtEditor event={e} />
      <section className="panel">
        <h2>Portada y galería</h2>
        <p className="helper" style={{ margin: "12px 0 20px" }}>
          Hasta 8 imágenes JPG, PNG o WebP, de máximo 4 MB cada una. La portada
          aparece en el catálogo y todas las fotos en la página de compra.
        </p>
        <label className="field">
          <span>Agregar imágenes del evento</span>
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            disabled={uploading || busy || e.images.length >= 8}
            onChange={(ev) => {
              const files = Array.from(ev.currentTarget.files ?? []);
              ev.currentTarget.value = "";
              if (files.length) void images(files);
            }}
          />
        </label>
        {uploading && <p role="status">Guardando imágenes…</p>}
        {previews.length > 0 && (
          <div
            className="image-upload-previews"
            aria-label="Vista previa de imágenes seleccionadas"
          >
            {previews.map((preview) => (
              <div key={preview.id}>
                <img
                  src={preview.url}
                  alt={`Vista previa de ${preview.name}`}
                />
                <p role="status">
                  {preview.failed
                    ? "No guardada. Intenta subirla nuevamente."
                    : "Subiendo imagen…"}
                </p>
                {preview.failed && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => discardPreview(preview.id)}
                  >
                    Descartar vista previa
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="event-image-grid">
          {e.images.map((image: Row, index: number) => (
            <div key={image.id}>
              <img src={image.url} alt={`Imagen ${index + 1} de ${e.title}`} />
              <div className="buttons">
                <button
                  type="button"
                  className="btn"
                  disabled={image.cover || busy || uploading}
                  onClick={() =>
                    run(
                      {
                        action: "event_cover",
                        event_id: e.id,
                        image_id: image.id,
                      },
                      "Portada actualizada",
                    )
                  }
                >
                  {image.cover ? "Portada actual" : "Usar de portada"}
                </button>
                <button
                  type="button"
                  className="btn danger"
                  disabled={busy || uploading}
                  onClick={() => setPendingRemove(image.id)}
                >
                  Eliminar imagen {index + 1}
                </button>
              </div>
            </div>
          ))}
        </div>
        {pendingRemove && (
          <div className="image-confirm-backdrop">
            <section
              className="panel"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="remove-image-title"
              aria-describedby="remove-image-description"
            >
              <h3 id="remove-image-title">Eliminar imagen del evento</h3>
              <p id="remove-image-description" style={{ margin: "16px 0" }}>
                La foto se retirará de la portada y galería. ¿Quieres
                eliminarla?
              </p>
              <div className="buttons">
                <button
                  className="btn"
                  type="button"
                  autoFocus
                  onClick={() => setPendingRemove(null)}
                >
                  Cancelar eliminación
                </button>
                <button
                  className="btn danger"
                  type="button"
                  disabled={uploading || busy}
                  onClick={() => {
                    const id = pendingRemove;
                    setPendingRemove(null);
                    void remove(id);
                  }}
                >
                  Eliminar imagen
                </button>
              </div>
            </section>
          </div>
        )}
      </section>
    </div>
  );
}
export function EditTicketType({
  type: t,
  eventId,
}: {
  type: Row;
  eventId: string;
}) {
  const { run, busy, data } = useApp();
  const event = data.events.find((e) => e.id === eventId);
  const [editing, setEditing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
  }, [editing]);
  return (
    <>
      <button
        type="button"
        className="btn small"
        onClick={() => setEditing(true)}
      >
        Editar {t.name}
      </button>
      {editing && (
        <dialog
          ref={dialog}
          className="panel capacity-dialog"
          aria-labelledby={`edit-type-${t.id}`}
          onCancel={() => setEditing(false)}
        >
          <h2 id={`edit-type-${t.id}`}>Editar localidad</h2>
          <p className="helper">
            {t.name} · {t.committed} entradas comprometidas
          </p>
          <form
            className="section-stack"
            onSubmit={async (ev) => {
              ev.preventDefault();
              if (
                await run(
                  {
                    action: "update_type",
                    event_id: eventId,
                    ticket_type_id: t.id,
                    ...formValues(ev.currentTarget),
                  },
                  "Localidad actualizada",
                )
              )
                setEditing(false);
            }}
          >
            <Field
              name="name"
              label={`Nombre de ${t.name}`}
              defaultValue={t.name}
            />
            <TicketCapacity
              label={`Cupo total de ${t.name}`}
              unlimitedLabel={`Cupo ilimitado de ${t.name}`}
              unlimitedAllowed={event?.capacity === null}
              minimum={t.committed}
              maximum={event?.capacity ?? 1000000}
              capacity={t.capacity}
            />
            <p className="helper">
              El cupo incluye las entradas vendidas y las reservas vigentes. No
              puede ser menor que las entradas comprometidas.
            </p>
            <div className="form-actions">
              <button
                type="button"
                className="btn"
                onClick={() => setEditing(false)}
              >
                Cancelar edición
              </button>
              <button className="btn primary" disabled={busy}>
                Guardar localidad
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
export function EventGallery({ event: e }: { event: Row }) {
  const [selected, setSelected] = useState<string | null>(null);
  const images = e.images as Row[];
  const main =
    images.find((i) => i.id === selected)?.url ?? e.cover_url ?? images[0]?.url;
  if (!main) return null;
  return (
    <div className="event-gallery">
      <img
        className="event-main-image"
        src={main}
        alt={`Imagen de ${e.title}`}
      />
      {images.length > 1 && (
        <div className="event-thumbnails">
          {images.map((image, index) => (
            <button
              type="button"
              key={image.id}
              aria-label={`Ver imagen ${index + 1} del evento`}
              aria-pressed={main === image.url}
              onClick={() => setSelected(image.id)}
            >
              <img src={image.url} alt={`Vista ${index + 1} de ${e.title}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
