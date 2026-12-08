import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { Types } from "mongoose";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { employeeAuthCookieName, getEmployeeIdFromAuthToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { requireWebAuthnRequestOrigin, verifyDeviceRegistration } from "@/lib/webauthn";

export const runtime = "nodejs";

function isRegistrationResponse(value: unknown): value is RegistrationResponseJSON {
  if (
    typeof value !== "object"
    || value === null
    || !("response" in value)
    || !("id" in value)
    || typeof value.id !== "string"
    || !("rawId" in value)
    || typeof value.rawId !== "string"
    || !("type" in value)
    || value.type !== "public-key"
  ) {
    return false;
  }
  const response = value.response;
  return typeof response === "object"
    && response !== null
    && "clientDataJSON" in response
    && typeof response.clientDataJSON === "string"
    && "attestationObject" in response
    && typeof response.attestationObject === "string";
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const employeeId = getEmployeeIdFromAuthToken(cookieStore.get(employeeAuthCookieName)?.value);
  if (!employeeId) return NextResponse.json({ error: "Employee authentication required" }, { status: 401 });
  const originError = requireWebAuthnRequestOrigin(request);
  if (originError) return originError;

  try {
    const body = await request.json();
    const challengeId = typeof body.challengeId === "string" ? body.challengeId : "";
    const deviceName = typeof body.deviceName === "string" ? body.deviceName : "";
    if (!Types.ObjectId.isValid(challengeId) || !isRegistrationResponse(body.response)) {
      return NextResponse.json({ error: "Invalid passkey registration response." }, { status: 400 });
    }

    await connectToDatabase();
    const result = await verifyDeviceRegistration(employeeId, challengeId, body.response, deviceName, request);
    if (!result.verified) return NextResponse.json({ error: result.reason }, { status: 422 });

    return NextResponse.json({
      status: result.status,
      deviceName: result.deviceName,
      credentialDeviceType: result.credentialDeviceType,
      credentialBackedUp: result.credentialBackedUp,
      message: result.status === "active"
        ? "This device is registered and ready for attendance."
        : "Device replacement submitted. It will be available after admin approval.",
    }, { status: 201 });
  } catch (error) {
    console.error("Failed to verify WebAuthn registration", error);
    const configurationError = error instanceof Error && (error.message.includes("WEBAUTHN_") || error.message.includes("WebAuthn RP ID"));
    return NextResponse.json({
      error: configurationError
        ? "Passkey verification is unavailable because WebAuthn server configuration is invalid."
        : "Passkey registration failed. Try again on this device.",
    }, { status: configurationError ? 500 : 422 });
  }
}
