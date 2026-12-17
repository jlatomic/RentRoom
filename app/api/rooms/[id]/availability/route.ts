import { revalidatePath } from "next/cache";

import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { isUuid, parseAvailabilityUpdate } from "@/lib/validation";

export async function PATCH(request: Request, context: RouteContext<"/api/rooms/[id]/availability">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Habitación no encontrada.");
  }

  const update = parseAvailabilityUpdate(await readJsonBody(request));
  if (!update) {
    return errorResponse(400, "Debes indicar is_available con un valor true o false.");
  }

  const result = await prisma.room.updateMany({
    where: { id },
    data: { is_available: update.is_available },
  });

  if (result.count === 0) {
    return errorResponse(404, "Habitación no encontrada.");
  }

  revalidatePath("/");

  return Response.json({ id, is_available: update.is_available });
}
