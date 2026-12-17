import { errorResponse } from "@/lib/api";
import { getAuthUser } from "@/lib/auth";

export async function GET(request: Request) {
  const user = await getAuthUser(request);
  return user ? Response.json({ user }) : errorResponse(401, "No autorizado. Vuelve a iniciar sesión.");
}
