import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { employeeAuthCookieName, getEmployeeIdFromAuthToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { createAuthenticationOptions, requireWebAuthnRequestOrigin, type AttendanceEventType } from "@/lib/webauthn";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const employeeId = getEmployeeIdFromAuthToken(cookieStore.get(employeeAuthCookieName)?.value);
  if (!employeeId) return NextResponse.json({ error: "Employee authentication required" }, { status: 401 });
  const originError = requireWebAuthnRequestOrigin(request);
  if (originError) return originError;

  try {
    const body = await request.json();
    if (body.eventType !== "check_in" && body.eventType !== "check_out") {
      return NextResponse.json({ error: "Select check-in or check-out before authenticating." }, { status: 400 });
    }
    await connectToDatabase();
    const eventType: AttendanceEventType = body.eventType;
    const result = await createAuthenticationOptions(employeeId, eventType, request);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to start passkey verification.";
    const status = message.startsWith("Register an approved passkey") ? 409 : 500;
    if (status === 500) console.error("Failed to create WebAuthn authentication options", error);
    return NextResponse.json({ error: message }, { status });
  }
}
