import { errorResponse, requireAdmin } from "@/lib/api";
import { addPhotosToOwner, replaceOwnerPhotos } from "@/lib/admin-photos";
import { isUuid } from "@/lib/validation";

export async function POST(request: Request, context: RouteContext<"/api/admin/properties/[id]/photos">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Piso no encontrado.");
  }

  return addPhotosToOwner("property", id, request);
}

export async function PATCH(request: Request, context: RouteContext<"/api/admin/properties/[id]/photos">) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return errorResponse(404, "Piso no encontrado.");
  }

  return replaceOwnerPhotos("property", id, request);
}
