import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { ensureMissingEmployeesAreAbsent, isAutoAbsenceCutoffReached } from "@/lib/auto-absence";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  }

  const authorization = request.headers.get("authorization") || "";
  const suppliedSecret = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const suppliedBuffer = Buffer.from(suppliedSecret);
  const expectedBuffer = Buffer.from(cronSecret);
  if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const now = new Date();
  if (!isAutoAbsenceCutoffReached(now)) {
    return NextResponse.json({ skipped: true, reason: "The 11:59 AM Asia/Kolkata cutoff has not been reached." });
  }

  try {
    const result = await ensureMissingEmployeesAreAbsent(now);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Scheduled automatic absence processing failed", error);
    return NextResponse.json({ error: "Unable to process automatic absences" }, { status: 500 });
  }
}
