import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/health — deploy healthcheck (see railway.toml).
// Must answer 200 without auth: "/" redirects (307), which Railway treats as unhealthy.
// Deliberately does not touch the database, so a slow DB can't block a deploy.
export async function GET() {
  return NextResponse.json({ ok: true });
}
