import { SignJWT, jwtVerify } from "jose";

import type { AuthUser } from "@/lib/types";

export const SESSION_COOKIE = "admin_session";
export const SESSION_DURATION_SECONDS = 8 * 60 * 60;

const ISSUER = "pisos-admin";
const ALGORITHM = "HS256";
const MIN_SECRET_LENGTH = 32;

function secretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET no está definido o tiene menos de ${MIN_SECRET_LENGTH} caracteres. Genera uno nuevo con "openssl rand -base64 48" y guárdalo en .env.`,
    );
  }
  return new TextEncoder().encode(secret);
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}

export async function createSessionToken(user: AuthUser): Promise<string> {
  const issuedAt = Math.floor(Date.now() / 1000);

  return new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience(ISSUER)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_DURATION_SECONDS)
    .sign(secretKey());
}

export async function verifySessionToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: ISSUER,
      audience: ISSUER,
      algorithms: [ALGORITHM],
    });
    if (typeof payload.sub !== "string" || payload.sub === "") return null;
    return { id: payload.sub, email: typeof payload.email === "string" ? payload.email : "" };
  } catch {
    return null;
  }
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header) {
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (match?.[1]) return match[1].trim();
  }

  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) {
    for (const part of cookieHeader.split(";")) {
      const separator = part.indexOf("=");
      if (separator === -1) continue;
      if (part.slice(0, separator).trim() === SESSION_COOKIE) {
        return decodeURIComponent(part.slice(separator + 1).trim());
      }
    }
  }

  return null;
}

export async function getAuthUser(request: Request): Promise<AuthUser | null> {
  const token = readSessionToken(request);
  return token ? verifySessionToken(token) : null;
}
