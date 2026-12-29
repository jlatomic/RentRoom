import { revalidatePath } from "next/cache";

import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { deleteManagedUpload, isManagedUpload } from "@/lib/uploads";
import { isUuid, parseRoomInput } from "@/lib/validation";

export async function PATCH(request: Request, context: RouteContext<"/api/admin/rooms/[id]">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Habitación no encontrada.");
  }

  const input = parseRoomInput(await readJsonBody(request));
  if (!input.ok) {
    return errorResponse(400, input.message, { fields: input.fields });
  }

  const result = await prisma.room.updateMany({
    where: { id },
    data: {
      name: input.data.name,
      description: input.data.description,
      monthly_price: input.data.monthly_price,
      size_sqm: input.data.size_sqm,
      features: input.data.features,
      is_available: input.data.is_available,
      is_active: input.data.is_active,
      available_from: input.data.available_from
        ? new Date(`${input.data.available_from}T00:00:00.000Z`)
        : null,
    },
  });
  if (result.count === 0) {
    return errorResponse(404, "Habitación no encontrada.");
  }

  revalidatePath("/");
  return Response.json({ id });
}

export async function DELETE(request: Request, context: RouteContext<"/api/admin/rooms/[id]">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Habitación no encontrada.");
  }

  const room = await prisma.room.findUnique({ where: { id }, select: { photos: true } });
  if (!room) {
    return errorResponse(404, "Habitación no encontrada.");
  }

  const leads = await prisma.lead.count({ where: { room_id: id } });
  if (leads > 0) {
    return errorResponse(
      409,
      "No se puede eliminar la habitación porque tiene solicitudes asociadas. Deshabilítala para ocultarla sin perder las solicitudes.",
    );
  }

  await prisma.room.delete({ where: { id } });
  await Promise.allSettled(room.photos.filter(isManagedUpload).map((photo) => deleteManagedUpload(photo)));

  revalidatePath("/");
  return Response.json({ id });
}
