import { revalidatePath } from "next/cache";

import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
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
