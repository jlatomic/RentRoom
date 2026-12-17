import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { isUuid, parseLeadStatusUpdate } from "@/lib/validation";

export async function PATCH(request: Request, context: RouteContext<"/api/leads/[id]/status">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Solicitud no encontrada.");
  }

  const update = parseLeadStatusUpdate(await readJsonBody(request));
  if (!update) {
    return errorResponse(400, "El estado debe ser PENDING, CONTACTED o DISCARDED.");
  }

  const result = await prisma.lead.updateMany({
    where: { id },
    data: { status: update.status },
  });

  if (result.count === 0) {
    return errorResponse(404, "Solicitud no encontrada.");
  }

  return Response.json({ id, status: update.status });
}
