import { compare } from "bcryptjs";
import { cookies } from "next/headers";

import { SESSION_COOKIE, createSessionToken, getSessionCookieOptions } from "@/lib/auth";
import { errorResponse, readJsonBody } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { clientKey, isLoginBlocked, recordLoginFailure } from "@/lib/rate-limit";
import { parseLoginInput } from "@/lib/validation";

const DUMMY_PASSWORD_HASH = "$2b$12$.sXhID2pfDkdkJ.hoOiH6.e8H3GiYUxngjS0U6iJDe/z7GVMBQFha";

export async function POST(request: Request) {
  const key = clientKey(request);

  if (isLoginBlocked(key)) {
    return errorResponse(429, "Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.");
  }

  const input = parseLoginInput(await readJsonBody(request));
  if (!input.ok) {
    return errorResponse(400, input.message, { fields: input.fields });
  }

  const admin = await prisma.adminUser.findUnique({ where: { email: input.data.email } });
  const passwordMatches = await compare(
    input.data.password,
    admin?.password_hash ?? DUMMY_PASSWORD_HASH,
  ).catch(() => false);

  if (!admin || !passwordMatches) {
    recordLoginFailure(key);
    return errorResponse(401, "Email o contraseña incorrectos.");
  }

  const token = await createSessionToken({ id: admin.id, email: admin.email });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, getSessionCookieOptions());

  return Response.json({ token, user: { id: admin.id, email: admin.email } });
}
