import { requireAdmin } from "@/lib/api";
import { compareRoomNames } from "@/lib/queries";
import { prisma } from "@/lib/prisma";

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
