import { NextResponse, type NextRequest } from "next/server";

// Where this server is the only proxy in front of the API (Render), tell the API who the visitor is,
// so rate limits are per visitor. Does nothing unless PROXY_SECRET is set.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-client-ip");
  headers.delete("x-proxy-secret");
  const secret = process.env.PROXY_SECRET;
  // Set by the host's edge, which overwrites whatever the visitor sent.
  const ip = headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0].trim();
  if (secret && ip) {
    headers.set("x-client-ip", ip);
    headers.set("x-proxy-secret", secret);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/api/:path*" };
