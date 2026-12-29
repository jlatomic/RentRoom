import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/api";
import { compareRoomNames } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { errorResponse, readJsonBody } from "@/lib/api";
import { parseRoomCreateInput } from "@/lib/validation";

export async function GET(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const rows = await prisma.property.findMany({
    select: {
      id: true,
      title: true,
      address: true,
      city: true,
      postal_code: true,
      description: true,
      common_amenities: true,
      house_rules: true,
      is_active: true,
      photos: true,
      rooms: {
        select: {
          id: true,
          name: true,
          description: true,
          monthly_price: true,
          size_sqm: true,
          features: true,
          is_available: true,
          is_active: true,
          available_from: true,
          photos: true,
        },
      },
    },
    orderBy: { title: "asc" },
  });

  return Response.json(
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      address: row.address,
      city: row.city,
      postal_code: row.postal_code,
      description: row.description,
      common_amenities: row.common_amenities,
      house_rules: row.house_rules,
      is_active: row.is_active,
      photos: row.photos,
      rooms: [...row.rooms]
        .sort((a, b) => compareRoomNames(a.name, b.name))
        .map((room) => ({
          ...room,
          monthly_price: room.monthly_price.toNumber(),
          available_from: room.available_from ? room.available_from.toISOString().slice(0, 10) : null,
        })),
    })),
  );
}

export async function POST(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const input = parseRoomCreateInput(await readJsonBody(request));
  if (!input.ok) {
    return errorResponse(400, input.message, { fields: input.fields });
  }

  const property = await prisma.property.findUnique({
    where: { id: input.data.property_id },
    select: { id: true },
  });
  if (!property) {
    return errorResponse(404, "Piso no encontrado.");
  }

  const { property_id, ...room } = input.data;
  const created = await prisma.room.create({
    data: {
      ...room,
      available_from: room.available_from ? new Date(`${room.available_from}T00:00:00.000Z`) : null,
      property_id,
      photos: [],
    },
    select: { id: true },
  });

  revalidatePath("/");
  return Response.json(created, { status: 201 });
}
