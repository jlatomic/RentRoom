"use client";

import { useState } from "react";

import { ErrorNotice, LoadingBlock, Notice } from "@/components/admin/admin-state";
import { PropertyEditor } from "@/components/admin/property-editor";
import { RoomEditor } from "@/components/admin/room-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApi } from "@/lib/admin-api";
import { formatDay, formatPrice } from "@/lib/format";
import type { AdminPropertyRooms } from "@/lib/types";

type NoticeState = { tone: "success" | "error"; text: string } | null;

export function RoomsView() {
  const { data, error, loading, reload, updateData } = useApi<AdminPropertyRooms[]>("/api/admin/rooms");
  const [editingProperty, setEditingProperty] = useState<string | null>(null);
  const [editingRoom, setEditingRoom] = useState<string | null>(null);
  const [creatingProperty, setCreatingProperty] = useState(false);
  const [creatingRoomFor, setCreatingRoomFor] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);

  function closeEditors() {
    setEditingProperty(null);
    setEditingRoom(null);
    setCreatingProperty(false);
    setCreatingRoomFor(null);
  }

  function handleSavedProperty(title: string, created: boolean) {
    setNotice({ tone: "success", text: created ? `Piso «${title}» creado.` : `Piso «${title}» guardado.` });
    closeEditors();
    reload();
  }

  function handleSavedRoom(name: string, created: boolean) {
    setNotice({
      tone: "success",
      text: created ? `Habitación «${name}» creada.` : `Habitación «${name}» guardada.`,
    });
    closeEditors();
    reload();
  }

  function handleDeletedProperty(title: string) {
    setNotice({ tone: "success", text: `Piso «${title}» eliminado.` });
    closeEditors();
    reload();
  }

  function handleDeletedRoom(name: string) {
    setNotice({ tone: "success", text: `Habitación «${name}» eliminada.` });
    closeEditors();
    reload();
  }

  function openCreateProperty() {
    setNotice(null);
    closeEditors();
    setCreatingProperty(true);
  }

  function openCreateRoom(propertyId: string) {
    setNotice(null);
    closeEditors();
    setCreatingRoomFor(propertyId);
  }

  function toggleProperty(propertyId: string) {
    setNotice(null);
    closeEditors();
    setEditingProperty((current) => (current === propertyId ? null : propertyId));
  }

  function toggleRoom(roomId: string) {
    setNotice(null);
    closeEditors();
    setEditingRoom((current) => (current === roomId ? null : roomId));
  }

  function updatePropertyPhotos(propertyId: string, photos: string[]) {
    updateData(
      (current) =>
        current?.map((property) => (property.id === propertyId ? { ...property, photos } : property)) ?? null,
    );
  }

  function updateRoomPhotos(propertyId: string, roomId: string, photos: string[]) {
    updateData(
      (current) =>
        current?.map((property) =>
          property.id === propertyId
            ? {
                ...property,
                rooms: property.rooms.map((room) => (room.id === roomId ? { ...room, photos } : room)),
              }
            : property,
        ) ?? null,
    );
  }

  if (loading) return <LoadingBlock label="Cargando pisos y habitaciones" />;
  if (error || !data) {
    return <ErrorNotice message={error ?? "No hay datos disponibles."} onRetry={reload} />;
  }

  const totalRooms = data.reduce((count, group) => count + group.rooms.length, 0);
  const totalActiveRooms = data.reduce(
    (count, group) => count + group.rooms.filter((room) => room.is_active).length,
    0,
  );
  const totalAvailable = data.reduce(
    (count, group) => count + group.rooms.filter((room) => room.is_available && room.is_active).length,
    0,
  );

  return (
    <section aria-labelledby="rooms-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 id="rooms-title" className="text-3xl font-bold text-slate-900">
            Pisos y habitaciones
          </h1>
          <p className="mt-2 text-slate-600">
            {totalAvailable} de {totalActiveRooms} habitaciones activas disponibles.
            {totalRooms - totalActiveRooms > 0
              ? ` ${totalRooms - totalActiveRooms} deshabilitadas no se muestran en la web.`
              : ""}{" "}
            Edita descripciones, precios, fechas de disponibilidad y fotos desde cada ficha.
          </p>
        </div>
        <Button onClick={openCreateProperty} data-testid="new-property">
          Nuevo piso
        </Button>
      </div>

      <Notice tone={notice?.tone ?? "success"} text={notice?.text ?? ""} />

      {creatingProperty ? (
        <PropertyEditor
          key="new-property"
          property={null}
          onSaved={handleSavedProperty}
          onDeleted={handleDeletedProperty}
          onCancel={() => setCreatingProperty(false)}
          onPhotosChange={() => undefined}
        />
      ) : null}

      {data.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
          Todavía no hay pisos ni habitaciones. Crea el primero con «Nuevo piso».
        </p>
      ) : (
        <ul className="flex flex-col gap-6">
          {data.map((group) => {
            const activeRooms = group.rooms.filter((room) => room.is_active).length;
            const available = group.rooms.filter((room) => room.is_available && room.is_active).length;
            const disabledRooms = group.rooms.length - activeRooms;
            const editingThisProperty = editingProperty === group.id;
            const creatingThisRoom = creatingRoomFor === group.id;
            return (
              <li key={group.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold text-slate-900">{group.title}</h2>
                      {group.is_active ? null : <Badge tone="warning">Deshabilitado</Badge>}
                    </div>
                    <p className="mt-1 text-slate-600">
                      {group.city ? `${group.city} · ` : ""}
                      {available} de {activeRooms} habitaciones activas disponibles
                      {disabledRooms > 0 ? ` · ${disabledRooms} deshabilitadas` : ""}
                    </p>
                    {group.description ? (
                      <p className="mt-1 max-w-4xl text-slate-600 line-clamp-2">{group.description}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openCreateRoom(group.id)}
                      data-testid={`new-room-${group.id}`}
                    >
                      {creatingThisRoom ? "Cerrar nueva habitación" : "Nueva habitación"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleProperty(group.id)}
                      data-testid={`edit-property-${group.id}`}
                    >
                      {editingThisProperty ? "Cerrar edición del piso" : "Editar piso"}
                    </Button>
                  </div>
                </div>

                {editingThisProperty ? (
                  <div className="border-b border-slate-200 p-4 sm:p-5">
                    <PropertyEditor
                      key={group.id}
                      property={group}
                      onSaved={handleSavedProperty}
                      onDeleted={handleDeletedProperty}
                      onCancel={() => setEditingProperty(null)}
                      onPhotosChange={(photos) => updatePropertyPhotos(group.id, photos)}
                    />
                  </div>
                ) : null}

                {creatingThisRoom ? (
                  <div className="border-b border-slate-200 p-4 sm:p-5">
                    <RoomEditor
                      key={`new-room-${group.id}`}
                      room={null}
                      propertyId={group.id}
                      propertyTitle={group.title}
                      onSaved={handleSavedRoom}
                      onDeleted={handleDeletedRoom}
                      onCancel={() => setCreatingRoomFor(null)}
                      onPhotosChange={() => undefined}
                    />
                  </div>
                ) : null}

                {group.rooms.length === 0 ? (
                  <p className="px-5 py-4 text-slate-600">Este piso todavía no tiene habitaciones.</p>
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {group.rooms.map((room) => {
                      const editingThisRoom = editingRoom === room.id;
                      return (
                        <li key={room.id} className="px-5 py-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-slate-900">{room.name}</p>
                                {room.is_active ? (
                                  <Badge tone={room.is_available ? "success" : "neutral"}>
                                    {room.is_available ? "Disponible" : "No disponible"}
                                  </Badge>
                                ) : (
                                  <Badge tone="warning">Deshabilitada</Badge>
                                )}
                              </div>
                              <p className="mt-1 text-slate-600">
                                {formatPrice(room.monthly_price)}/mes · {room.size_sqm} m²
                                {room.available_from
                                  ? ` · ${room.is_available ? "Disponible desde" : "Fecha prevista"}: ${formatDay(room.available_from)}`
                                  : ""}
                              </p>
                              {room.description ? (
                                <p className="mt-1 max-w-3xl text-slate-600 line-clamp-2">{room.description}</p>
                              ) : null}
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => toggleRoom(room.id)}
                              data-testid={`edit-room-${room.id}`}
                            >
                              {editingThisRoom ? "Cerrar edición" : "Editar habitación"}
                            </Button>
                          </div>

                          {editingThisRoom ? (
                            <RoomEditor
                              key={room.id}
                              room={room}
                              propertyId={group.id}
                              propertyTitle={group.title}
                              onSaved={handleSavedRoom}
                              onDeleted={handleDeletedRoom}
                              onCancel={() => setEditingRoom(null)}
                              onPhotosChange={(photos) => updateRoomPhotos(group.id, room.id, photos)}
                            />
                          ) : null}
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
