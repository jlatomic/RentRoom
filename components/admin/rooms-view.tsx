"use client";

import { useState } from "react";

import { ErrorNotice, LoadingBlock, Notice } from "@/components/admin/admin-state";
import { apiFetch, errorMessage, useApi } from "@/lib/admin-api";
import { formatPrice } from "@/lib/format";
import type { AdminPropertyRooms, AdminRoom } from "@/lib/types";

type NoticeState = { tone: "success" | "error"; text: string } | null;

export function RoomsView() {
  const { data, error, loading, reload } = useApi<AdminPropertyRooms[]>("/api/admin/rooms");
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<NoticeState>(null);

  function isAvailable(room: AdminRoom): boolean {
    return typeof overrides[room.id] === "boolean" ? overrides[room.id] : room.is_available;
  }

  async function toggleRoom(group: AdminPropertyRooms, room: AdminRoom) {
    const next = !isAvailable(room);

    setNotice(null);
    setOverrides((current) => ({ ...current, [room.id]: next }));
    setPending((current) => ({ ...current, [room.id]: true }));

    try {
      await apiFetch(`/api/rooms/${room.id}/availability`, {
        method: "PATCH",
        body: { is_available: next },
      });
      setNotice({
        tone: "success",
        text: `${room.name} de ${group.title} marcada como ${next ? "disponible" : "no disponible"}.`,
      });
    } catch (cause) {
      setOverrides((current) => {
        const nextOverrides = { ...current };
        delete nextOverrides[room.id];
        return nextOverrides;
      });
      setNotice({ tone: "error", text: errorMessage(cause) });
    } finally {
      setPending((current) => {
        const nextPending = { ...current };
        delete nextPending[room.id];
        return nextPending;
      });
    }
  }

  if (loading) return <LoadingBlock label="Cargando habitaciones" />;
  if (error || !data) {
    return <ErrorNotice message={error ?? "No hay datos disponibles."} onRetry={reload} />;
  }

  const totalRooms = data.reduce((count, group) => count + group.rooms.length, 0);
  const totalAvailable = data.reduce(
    (count, group) => count + group.rooms.filter((room) => isAvailable(room)).length,
    0,
  );

  return (
    <section aria-labelledby="rooms-title" className="flex flex-col gap-6">
      <div>
        <h1 id="rooms-title" className="text-3xl font-bold text-slate-900">
          Habitaciones
        </h1>
        <p className="mt-2 text-slate-600">
          {totalAvailable} de {totalRooms} habitaciones disponibles. Usa los interruptores para marcar o desmarcar la
          disponibilidad.
        </p>
      </div>

      <Notice tone={notice?.tone ?? "success"} text={notice?.text ?? ""} />

      {data.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
          Todavía no hay pisos ni habitaciones.
        </p>
      ) : (
        <ul className="flex flex-col gap-6">
          {data.map((group) => {
            const available = group.rooms.filter((room) => isAvailable(room)).length;
            return (
              <li key={group.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                  <h2 className="text-xl font-semibold text-slate-900">{group.title}</h2>
                  <p className="mt-1 text-slate-600">
                    {group.city ? `${group.city} · ` : ""}
                    {available} de {group.rooms.length} disponibles
                  </p>
                </div>

                {group.rooms.length === 0 ? (
                  <p className="px-5 py-4 text-slate-600">Este piso todavía no tiene habitaciones.</p>
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {group.rooms.map((room) => {
                      const roomAvailable = isAvailable(room);
                      const isPending = Boolean(pending[room.id]);
                      return (
                        <li key={room.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                          <div>
                            <p className="font-semibold text-slate-900">{room.name}</p>
                            <p className="text-slate-600">
                              {formatPrice(room.monthly_price)}/mes · {room.size_sqm} m²
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span
                              className={
                                roomAvailable
                                  ? "font-semibold text-brand-700"
                                  : "font-semibold text-slate-600"
                              }
                            >
                              {roomAvailable ? "Disponible" : "No disponible"}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={roomAvailable}
                              aria-label={`Disponibilidad de ${room.name} en ${group.title}`}
                              disabled={isPending}
                              onClick={() => toggleRoom(group, room)}
                              className={[
                                "inline-flex h-8 w-14 shrink-0 items-center rounded-full px-1 transition-colors disabled:cursor-wait disabled:opacity-60",
                                roomAvailable ? "justify-end bg-brand-600" : "justify-start bg-slate-400",
                              ].join(" ")}
                            >
                              <span className="size-6 rounded-full bg-white shadow" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
