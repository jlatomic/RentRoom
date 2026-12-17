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
      city: true,
      rooms: {
        select: { id: true, name: true, monthly_price: true, size_sqm: true, is_available: true },
      },
    },
    orderBy: { title: "asc" },
  });

  return Response.json(
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      city: row.city,
      rooms: [...row.rooms]
        .sort((a, b) => compareRoomNames(a.name, b.name))
        .map((room) => ({ ...room, monthly_price: room.monthly_price.toNumber() })),
    })),
  );
}
