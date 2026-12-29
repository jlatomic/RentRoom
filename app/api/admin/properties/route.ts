import { revalidatePath } from "next/cache";

import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { parsePropertyInput } from "@/lib/validation";

export async function POST(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const input = parsePropertyInput(await readJsonBody(request));
  if (!input.ok) {
    return errorResponse(400, input.message, { fields: input.fields });
  }

  const created = await prisma.property.create({
    data: { ...input.data, photos: [] },
    select: { id: true },
  });

  revalidatePath("/");
  return Response.json(created, { status: 201 });
}
