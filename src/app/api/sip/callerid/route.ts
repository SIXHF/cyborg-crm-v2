import { NextRequest, NextResponse } from "next/server";
import { getUser, audit } from "@/lib/auth";
import { setCallerId } from "@/lib/sip/webphone";

export const dynamic = "force-dynamic";

// POST { callerId } — set the caller ID of the signed-in user's own extension.
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const callerId = typeof body?.callerId === "string" ? body.callerId.trim() : "";
  if (!callerId || callerId.length > 32) {
    return NextResponse.json({ ok: false, error: "Enter a caller ID number" }, { status: 400 });
  }

  const result = await setCallerId(user.sipAuthUser || user.sipUsername || "", user.sipPassword || "", callerId);
  if (result.ok) {
    await audit(user.id, user.username, "sip_callerid", "user", user.id, `Caller ID set to ${result.callerId}`).catch(() => {});
  }
  return NextResponse.json(result, { status: result.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
