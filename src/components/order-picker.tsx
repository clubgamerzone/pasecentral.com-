"use client";
import { useState } from "react";
import type { Row } from "@/lib/db";
import { orderMatchesSearch } from "@/lib/order-search";
import { Badge, Field, money, useApp, when } from "./app";

export function OrderPicker({
  orders,
  selected,
  onSelect,
}: {
  orders: Row[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { data, busy } = useApp();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const current = orders.find((o) => o.id === selected);
  const matches = query.trim()
    ? orders.filter((o) =>
        orderMatchesSearch(o, query, data.tickets, data.people),
      )
    : [];
  return (
    <div
      role="region"
      aria-label="Búsqueda de órdenes"
      style={{ margin: "20px 0" }}
    >
      <Field
        name="manage_order_search"
        label="Buscar una orden para gestionar"
        required={false}
      >
        <input
          type="search"
          name="manage_order_search"
          placeholder="Cliente, correo, orden, número de boleta o serial"
          value={query}
          disabled={busy}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(20);
            onSelect("");
          }}
        />
      </Field>
      <p className="helper">
        Busca por datos del comprador o titular, número de orden, boleta o
        serial. Se respetan el evento y los filtros de ventas de arriba.
      </p>
      {query.trim() ? (
        <>
          <p role="status">
            {matches.length}{" "}
            {matches.length === 1 ? "orden coincide" : "órdenes coinciden"}
          </p>
          <ul
            aria-label="Resultados de búsqueda de órdenes"
            style={{ listStyle: "none", padding: 0, display: "grid", gap: 12 }}
          >
            {matches.slice(0, limit).map((o) => (
              <li
                key={o.id}
                className="panel"
                style={{ padding: 16, minWidth: 0 }}
              >
                <strong>{o.buyer_name || "Venta física anónima"}</strong>
                <p className="helper" style={{ overflowWrap: "anywhere" }}>
                  {o.buyer_email || "Sin correo de compra"} · {o.id}
                </p>
                <p>
                  {data.events.find((e) => e.id === o.event_id)?.title} ·{" "}
                  {when(o.created_at)} · {money(o.total_cop)}
                </p>
                <div className="buttons">
                  <Badge status={o.status} />
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy}
                    aria-label={`Seleccionar orden ${o.id.slice(0, 8)} de ${o.buyer_name || "venta anónima"}`}
                    onClick={() => {
                      onSelect(o.id);
                      setQuery("");
                    }}
                  >
                    Gestionar esta orden
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {!matches.length && (
            <p>
              No hay órdenes que coincidan. Revisa el dato o limpia los filtros
              de ventas.
            </p>
          )}
          {matches.length > limit && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setLimit((n) => n + 20)}
            >
              Mostrar más resultados ({Math.min(limit, matches.length)} de{" "}
              {matches.length})
            </button>
          )}
        </>
      ) : current ? (
        <div className="notice" role="region" aria-label="Orden seleccionada">
          <strong>{current.buyer_name || "Venta física anónima"}</strong>
          <p style={{ overflowWrap: "anywhere" }}>
            {current.id} · {money(current.total_cop)}
          </p>
          <p>
            <Badge status={current.status} />
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => onSelect("")}
          >
            Quitar selección
          </button>
        </div>
      ) : (
        <p className="helper">
          Escribe para encontrar una venta y pulsa Gestionar esta orden en el
          resultado correcto.
        </p>
      )}
    </div>
  );
}
