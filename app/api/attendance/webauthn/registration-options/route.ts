import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { employeeAuthCookieName, getEmployeeIdFromAuthToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { Employee } from "@/models/Employee";
import { WebAuthnDevice } from "@/models/WebAuthnDevice";
import { createRegistrationOptions, requireWebAuthnRequestOrigin } from "@/lib/webauthn";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const employeeId = getEmployeeIdFromAuthToken(cookieStore.get(employeeAuthCookieName)?.value);
  if (!employeeId) return NextResponse.json({ error: "Employee authentication required" }, { status: 401 });
  const originError = requireWebAuthnRequestOrigin(request);
  if (originError) return originError;

  try {
    await connectToDatabase();
    if (await WebAuthnDevice.exists({ employeeId, status: "pending_approval" })) {
      return NextResponse.json({ error: "A device replacement request is already awaiting admin approval." }, { status: 409 });
    }
    const employee = await Employee.findById(employeeId)
      .select("name employeeId")
      .lean<{ name: string; employeeId?: string } | null>();
    if (!employee) return NextResponse.json({ error: "Employee record not found" }, { status: 404 });

    const result = await createRegistrationOptions(employeeId, employee.employeeId || employee.name, request);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to create WebAuthn registration options", error);
    return NextResponse.json({ error: "Unable to start passkey registration. Check WebAuthn server configuration and try again." }, { status: 500 });
  }
}
