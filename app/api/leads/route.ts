import { errorResponse, readJsonBody } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { parseLeadInput } from "@/lib/validation";

export async function POST(request: Request) {
  const input = parseLeadInput(await readJsonBody(request));
  if (!input.ok) {
    return errorResponse(400, input.message, { fields: input.fields });
  }

  const room = await prisma.room.findUnique({
    where: { id: input.data.room_id },
    select: { property_id: true, is_available: true, is_active: true, property: { select: { is_active: true } } },
  });

  if (!room) {
    return errorResponse(404, "La habitación indicada no existe.");
  }

  if (!room.is_available || !room.is_active || !room.property.is_active) {
    return errorResponse(409, "Esta habitación ya no está disponible.");
  }

  const { room_id, message, ...lead } = input.data;
  const created = await prisma.lead.create({
    data: {
      ...lead,
      message: message || null,
      room_id,
      property_id: room.property_id,
      desired_move_in_date: new Date(`${lead.desired_move_in_date}T00:00:00.000Z`),
    },
    select: { id: true, status: true },
  });

  return Response.json({ id: created.id, status: created.status }, { status: 201 });
}
