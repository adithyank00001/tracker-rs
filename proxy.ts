import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import {
  checkGenerateReplyLimit,
  checkAuthCallbackLimit,
} from "@/lib/rate-limit";

/** Paths that are rate-limited by IP */
const RATE_LIMITED_PATHS = {
  "/api/generate-reply": checkGenerateReplyLimit,
  "/auth/callback": checkAuthCallbackLimit,
} as const;

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}

/**
 * Proxy function for Next.js 16+
 * Handles rate limiting for sensitive routes, then session updates.
 * Authentication checks are handled in Server Layout Guards.
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const checkLimit =
    RATE_LIMITED_PATHS[pathname as keyof typeof RATE_LIMITED_PATHS];

  if (checkLimit) {
    const ip = getClientIp(request);
    const result = await checkLimit(ip);
    if (!result.success) {
      const body = JSON.stringify({
        error: "Too many requests. Please try again in a minute.",
      });
      return new NextResponse(body, {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          ...(result.reset && {
            "Retry-After": String(
              Math.ceil((result.reset - Date.now()) / 1000)
            ),
          }),
        },
      });
    }
  }

  const response = await updateSession(request);
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
