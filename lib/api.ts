import { getAuthUser } from "@/lib/auth";

export function errorResponse(
  status: number,
  message: string,
  extra?: Record<string, unknown>,
): Response {
  return Response.json({ error: message, ...extra }, { status });
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function requireAdmin(request: Request): Promise<Response | null> {
  const user = await getAuthUser(request);
  return user ? null : errorResponse(401, "No autorizado. Vuelve a iniciar sesión.");
}
