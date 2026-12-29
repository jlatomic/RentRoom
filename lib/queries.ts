import { cache } from "react";

import type { Room } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { PropertyDetail, PropertySummary, RoomView } from "@/lib/types";

export function compareRoomNames(a: string, b: string): number {
  const numberA = Number(/(\d+)\s*$/.exec(a)?.[1]);
  const numberB = Number(/(\d+)\s*$/.exec(b)?.[1]);
  if (!Number.isNaN(numberA) && !Number.isNaN(numberB) && numberA !== numberB) return numberA - numberB;
  return a.localeCompare(b, "es");
}

function toRoomView(room: Room): RoomView {
  return {
    id: room.id,
    name: room.name,
    description: room.description,
    monthly_price: room.monthly_price.toNumber(),
    size_sqm: room.size_sqm,
    features: room.features,
    is_available: room.is_available,
    available_from: room.available_from ? room.available_from.toISOString().slice(0, 10) : null,
    photos: room.photos,
  };
}

export const listPropertySummaries = cache(async (): Promise<PropertySummary[]> => {
  const rows = await prisma.property.findMany({
    where: { is_active: true },
    select: {
      id: true,
      title: true,
      city: true,
      photos: true,
      rooms: { where: { is_active: true }, select: { is_available: true } },
    },
    orderBy: { title: "asc" },
  });

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    city: row.city,
    cover_photo: row.photos[0] ?? null,
    total_rooms: row.rooms.length,
    available_rooms: row.rooms.filter((room) => room.is_available).length,
  }));
});

export const getPropertyDetail = cache(async (id: string): Promise<PropertyDetail | null> => {
  const row = await prisma.property.findFirst({
    where: { id, is_active: true },
    include: { rooms: { where: { is_active: true } } },
  });
  if (!row) return null;

  const rooms = [...row.rooms].sort((a, b) => compareRoomNames(a.name, b.name)).map(toRoomView);

  return {
    id: row.id,
    title: row.title,
    city: row.city,
    cover_photo: row.photos[0] ?? null,
    total_rooms: rooms.length,
    available_rooms: rooms.filter((room) => room.is_available).length,
    address: row.address,
    postal_code: row.postal_code,
    description: row.description,
    common_amenities: row.common_amenities,
    house_rules: row.house_rules,
    photos: row.photos,
    rooms,
  };
});
