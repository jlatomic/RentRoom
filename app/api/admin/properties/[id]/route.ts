import { revalidatePath } from "next/cache";

import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { deleteManagedUpload, isManagedUpload } from "@/lib/uploads";
import { isUuid, parsePropertyInput } from "@/lib/validation";

export async function PATCH(request: Request, context: RouteContext<"/api/admin/properties/[id]">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Piso no encontrado.");
  }

  const input = parsePropertyInput(await readJsonBody(request));
  if (!input.ok) {
    return errorResponse(400, input.message, { fields: input.fields });
  }

  const result = await prisma.property.updateMany({
    where: { id },
    data: input.data,
  });
  if (result.count === 0) {
    return errorResponse(404, "Piso no encontrado.");
  }

  revalidatePath("/");
  return Response.json({ id });
}

export async function DELETE(request: Request, context: RouteContext<"/api/admin/properties/[id]">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Piso no encontrado.");
  }

  const property = await prisma.property.findUnique({
    where: { id },
    select: { photos: true, rooms: { select: { photos: true } } },
  });
  if (!property) {
    return errorResponse(404, "Piso no encontrado.");
  }

  const leads = await prisma.lead.count({ where: { property_id: id } });
  if (leads > 0) {
    return errorResponse(
      409,
      "No se puede eliminar el piso porque tiene solicitudes asociadas. Deshabilítalo para ocultarlo sin perder las solicitudes.",
    );
  }

  await prisma.property.delete({ where: { id } });
  const uploadedPhotos = [property.photos, ...property.rooms.map((room) => room.photos)]
    .flat()
    .filter(isManagedUpload);
  await Promise.allSettled(uploadedPhotos.map((photo) => deleteManagedUpload(photo)));

  revalidatePath("/");
  return Response.json({ id });
}
