import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { callQueue, leads } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { Topbar } from "@/components/topbar";
import { CallQueueClient } from "./call-queue-client";
import { fetchWebphoneConfig } from "@/lib/sip/webphone";

export const dynamic = "force-dynamic";

export default async function CallQueuePage() {
  const user = await requireAuth();

  const queue = await db
    .select({
      id: callQueue.id,
      leadId: callQueue.leadId,
      sortOrder: callQueue.sortOrder,
      firstName: leads.firstName,
      lastName: leads.lastName,
      phone: leads.phone,
      email: leads.email,
      status: leads.status,
      state: leads.state,
      refNumber: leads.refNumber,
      cardBrand: leads.cardBrand,
      cardIssuer: leads.cardIssuer,
      address: leads.address,
      city: leads.city,
      zip: leads.zip,
      dob: leads.dob,
      ssnLast4: leads.ssnLast4,
      annualIncome: leads.annualIncome,
      employmentStatus: leads.employmentStatus,
      creditScoreRange: leads.creditScoreRange,
      cardNumberBin: leads.cardNumberBin,
      notes: leads.notes,
      leadScore: leads.leadScore,
    })
    .from(callQueue)
    .innerJoin(leads, eq(callQueue.leadId, leads.id))
    .where(eq(callQueue.agentId, user.id))
    .orderBy(asc(callQueue.sortOrder));

  // The softphone registers as the extension's web-phone endpoint on the switch (see lib/sip/webphone.ts).
  const sipName = user.sipAuthUser || user.sipUsername || "";
  const hasSip = !!(sipName && user.sipPassword);
  const phone = hasSip ? await fetchWebphoneConfig(sipName, user.sipPassword || "") : null;

  return (
    <>
      <Topbar title="Call Queue" user={user} />
      <CallQueueClient
        initialQueue={queue}
        sipCredentials={{
          username: phone?.ok ? phone.config.username : "",
          password: phone?.ok ? phone.config.password : "",
          authUser: phone?.ok ? phone.config.username : "",
          displayName: user.sipDisplayName || user.fullName || user.username,
          wsUrl: phone?.ok ? phone.config.wsUrl : "",
          domain: phone?.ok ? phone.config.domain : "",
          stun: phone?.ok ? phone.config.stun : "",
          callerId: phone?.ok ? phone.config.callerId : "",
          extension: phone?.ok ? phone.config.extension : sipName,
          error: phone && !phone.ok ? phone.error : "",
        }}
        currentUser={user}
      />
    </>
  );
}
