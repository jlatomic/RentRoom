import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

const LOGIN_PATH = "/admin/login";
const DASHBOARD_PATH = "/admin/dashboard";

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = token ? await verifySessionToken(token) : null;

  if (pathname === LOGIN_PATH) {
    return user
      ? NextResponse.redirect(new URL(DASHBOARD_PATH, request.nextUrl))
      : NextResponse.next();
  }

  if (!user) {
    const response = NextResponse.redirect(new URL(LOGIN_PATH, request.nextUrl));
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  if (pathname === "/admin") {
    return NextResponse.redirect(new URL(DASHBOARD_PATH, request.nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
