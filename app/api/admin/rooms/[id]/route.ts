import { revalidatePath } from "next/cache";

import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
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
