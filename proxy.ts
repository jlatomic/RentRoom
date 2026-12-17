import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

const LOGIN_PATH = "/admin/login";
const DASHBOARD_PATH = "/admin/dashboard";

function redirectTo(request: NextRequest, pathname: string): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  url.hash = "";
  return NextResponse.redirect(url.toString());
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = token ? await verifySessionToken(token) : null;

  if (pathname === LOGIN_PATH) {
    if (!user) return NextResponse.next();
    return redirectTo(request, DASHBOARD_PATH);
  }

  if (!user) {
    const response = redirectTo(request, LOGIN_PATH);
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  if (pathname === "/admin") {
    return redirectTo(request, DASHBOARD_PATH);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
