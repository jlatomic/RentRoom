import { requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const [
    total_properties,
    total_rooms,
    active_properties,
    active_rooms,
    available_rooms,
    pending_leads,
    contacted_leads,
    discarded_leads,
  ] = await Promise.all([
    prisma.property.count(),
    prisma.room.count(),
    prisma.property.count({ where: { is_active: true } }),
    prisma.room.count({ where: { is_active: true, property: { is_active: true } } }),
    prisma.room.count({ where: { is_available: true, is_active: true, property: { is_active: true } } }),
    prisma.lead.count({ where: { status: "PENDING" } }),
    prisma.lead.count({ where: { status: "CONTACTED" } }),
    prisma.lead.count({ where: { status: "DISCARDED" } }),
  ]);

  return Response.json({
    total_properties,
    total_rooms,
    active_properties,
    active_rooms,
    available_rooms,
    unavailable_rooms: active_rooms - available_rooms,
    pending_leads,
    contacted_leads,
    discarded_leads,
  });
}
