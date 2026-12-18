// Web-phone registration for one SIP extension.
//
// The softphone registers straight to the switch's own WebSocket (wss://osetec.net/asterisk-ws) as the
// extension's "<ext>-web" WebRTC endpoint — the old Kamailio relay (sip.osetec.com) is retired. That endpoint has
// its own secret, so the server asks CallTools for it with the extension's SIP name + SIP password.
// Server-side only: the CallTools endpoint sends no CORS headers.

const WEBPHONE_URL = process.env.CALLTOOLS_WEBPHONE_URL || "https://osetec.net/ct-api/v1/webphone";
const CALLERID_URL = process.env.CALLTOOLS_CALLERID_URL || "https://osetec.net/ct-api/v1/callerid";

export const WEBPHONE_WSS = "wss://osetec.net/asterisk-ws";

export interface WebphoneConfig {
  wsUrl: string;
  domain: string;
  username: string; // "<ext>-web"
  password: string;
  extension: string;
  callerId: string;
  stun: string;
}

export type WebphoneResult =
  | { ok: true; config: WebphoneConfig }
  | { ok: false; error: string };

const MESSAGES: Record<string, string> = {
  invalid_credentials: "SIP username or password is wrong",
  too_many_failed_attempts: "Too many wrong SIP passwords — wait 15 minutes and try again",
  rate_limited: "Too many requests — try again in a minute",
  webphone_disabled: "The web phone is switched off for this extension",
  ip_only: "This is an IP-to-IP connection, not a SIP user",
  service_unavailable: "The phone system is busy — try again in a moment",
  callerid_disabled: "Caller ID changes are switched off for this extension",
  not_saved: "Caller ID was not saved — try again",
};

export async function fetchWebphoneConfig(sipUser: string, sipPass: string): Promise<WebphoneResult> {
  const name = (sipUser || "").trim();
  if (!name || !sipPass) return { ok: false, error: "No SIP credentials configured" };
  try {
    const res = await fetch(WEBPHONE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sip_user: name, sip_pass: sipPass }),
      cache: "no-store",
      // a brand-new endpoint waits for a safe moment to reload the switch (a few seconds)
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) {
      const code = String(body?.error || "");
      return { ok: false, error: body?.message || MESSAGES[code] || `Phone system answered ${res.status}` };
    }
    if (!body.sip_user || !body.sip_pass || !body.ws_url || !body.domain) {
      return { ok: false, error: "Phone system sent an incomplete answer" };
    }
    return {
      ok: true,
      config: {
        wsUrl: String(body.ws_url),
        domain: String(body.domain),
        username: String(body.sip_user),
        password: String(body.sip_pass),
        extension: String(body.extension || name),
        callerId: String(body.callerid || ""),
        stun: String(body.stun || "stun:stun.l.google.com:19302"),
      },
    };
  } catch (e) {
    const err = e as Error;
    return { ok: false, error: `Phone system could not be reached (${err?.name === "TimeoutError" ? "timeout" : err?.message || "error"})` };
  }
}

export type CallerIdResult =
  | { ok: true; callerId: string; pending: boolean; warning: string }
  | { ok: false; error: string };

// Set the caller ID of the extension (the switch applies its own rules: allowed countries, toll-free,
// blocked numbers). `pending` = saved, but the switch has not loaded it yet (a few seconds).
export async function setCallerId(sipUser: string, sipPass: string, callerId: string): Promise<CallerIdResult> {
  const name = (sipUser || "").trim();
  if (!name || !sipPass) return { ok: false, error: "No SIP credentials configured" };
  try {
    const res = await fetch(CALLERID_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sip_user: name, sip_pass: sipPass, callerid: callerId }),
      cache: "no-store",
      signal: AbortSignal.timeout(50000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) {
      const code = String(body?.error || "");
      return { ok: false, error: body?.message || MESSAGES[code] || `Phone system answered ${res.status}` };
    }
    return { ok: true, callerId: String(body.callerid || ""), pending: !!body.pending, warning: String(body.warning || "") };
  } catch (e) {
    const err = e as Error;
    return { ok: false, error: `Phone system could not be reached (${err?.name === "TimeoutError" ? "timeout" : err?.message || "error"}) — check the caller ID before calling` };
  }
}
