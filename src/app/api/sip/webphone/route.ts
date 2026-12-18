import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { fetchWebphoneConfig } from "@/lib/sip/webphone";

export const dynamic = "force-dynamic";

// POST — web-phone registration for the signed-in user's extension.
// Body (optional): { sipUsername, sipPassword } to try credentials before saving them (profile "Test SIP").
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const typedUser = typeof body?.sipUsername === "string" ? body.sipUsername.trim() : "";
  const typedPass = typeof body?.sipPassword === "string" ? body.sipPassword : "";
  const sipUser = typedUser || user.sipAuthUser || user.sipUsername || "";
  const sipPass = typedUser ? typedPass : user.sipPassword || "";
  if (sipUser.length > 64 || sipPass.length > 128) {
    return NextResponse.json({ ok: false, error: "SIP username or password is too long" }, { status: 400 });
  }

  const result = await fetchWebphoneConfig(sipUser, sipPass);
  return NextResponse.json(result, { status: result.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
