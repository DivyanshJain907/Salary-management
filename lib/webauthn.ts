import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { NextResponse } from "next/server";
import type { Types } from "mongoose";
import { WebAuthnChallenge } from "@/models/WebAuthnChallenge";
import { WebAuthnDevice } from "@/models/WebAuthnDevice";

export type AttendanceEventType = "check_in" | "check_out";

let webAuthnIndexesPromise: Promise<void> | null = null;

export async function ensureWebAuthnDeviceIndexes() {
  if (!webAuthnIndexesPromise) {
    webAuthnIndexesPromise = Promise.all([
      WebAuthnDevice.createIndexes(),
      WebAuthnChallenge.createIndexes(),
    ]).then(() => undefined).catch((error: unknown) => {
      webAuthnIndexesPromise = null;
      throw error;
    });
  }
  await webAuthnIndexesPromise;
}

export function isAuthenticationResponse(value: unknown): value is AuthenticationResponseJSON {
  if (
    typeof value !== "object"
    || value === null
    || !("id" in value)
    || typeof value.id !== "string"
    || !("rawId" in value)
    || typeof value.rawId !== "string"
    || !("type" in value)
    || value.type !== "public-key"
    || !("response" in value)
  ) {
    return false;
  }
  const response = value.response;
  return typeof response === "object"
    && response !== null
    && "clientDataJSON" in response
    && typeof response.clientDataJSON === "string"
    && "authenticatorData" in response
    && typeof response.authenticatorData === "string"
    && "signature" in response
    && typeof response.signature === "string";
}

export function getWebAuthnConfig(request: Request) {
  const requestUrl = new URL(request.url);
  const rpID = (process.env.WEBAUTHN_RP_ID || requestUrl.hostname).toLowerCase();
  const expectedOrigin = process.env.WEBAUTHN_ORIGIN || requestUrl.origin;

  if (process.env.NODE_ENV === "production" && (!process.env.WEBAUTHN_RP_ID || !process.env.WEBAUTHN_ORIGIN)) {
    throw new Error("WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN must be configured in production");
  }

  const originUrl = new URL(expectedOrigin);
  const rpIDMatchesOrigin = originUrl.hostname === rpID || originUrl.hostname.endsWith(`.${rpID}`);
  if (originUrl.origin !== expectedOrigin || !rpIDMatchesOrigin || (process.env.NODE_ENV === "production" && originUrl.protocol !== "https:")) {
    throw new Error("WebAuthn RP ID and origin configuration is invalid");
  }

  return { rpID, expectedOrigin, rpName: "Jain Sales Corporation" };
}

export function requireWebAuthnRequestOrigin(request: Request) {
  try {
    const { expectedOrigin } = getWebAuthnConfig(request);
    if (request.headers.get("origin") === expectedOrigin) return null;
    return NextResponse.json(
      { error: "Request origin is not allowed." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Invalid WebAuthn server configuration", error);
    return NextResponse.json(
      { error: "WebAuthn server configuration is invalid." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function createRegistrationOptions(employeeId: string, userName: string, request: Request) {
  await ensureWebAuthnDeviceIndexes();
  const { rpID, rpName } = getWebAuthnConfig(request);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: Buffer.from(employeeId),
    userName,
    userDisplayName: userName,
    timeout: 60_000,
    attestationType: "none",
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "required",
      userVerification: "required",
    },
  });
  const challenge = await WebAuthnChallenge.create({
    employeeId,
    challenge: options.challenge,
    purpose: "registration",
    expiresAt: new Date(Date.now() + 5 * 60_000),
  });

  return { challengeId: String(challenge._id), options };
}

export async function createAuthenticationOptions(
  employeeId: string,
  eventType: AttendanceEventType,
  request: Request,
) {
  await ensureWebAuthnDeviceIndexes();
  const { rpID } = getWebAuthnConfig(request);
  const device = await WebAuthnDevice.findOne({ employeeId, status: "active" })
    .select("credentialId transports")
    .lean<{ credentialId: string; transports: AuthenticatorTransportFuture[] } | null>();
  if (!device) throw new Error("Register an approved passkey on this device before marking attendance.");

  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials: [{ id: device.credentialId, transports: device.transports }],
    timeout: 60_000,
    userVerification: "required",
  });
  const challenge = await WebAuthnChallenge.create({
    employeeId,
    challenge: options.challenge,
    purpose: "authentication",
    eventType,
    expiresAt: new Date(Date.now() + 2 * 60_000),
  });

  return { challengeId: String(challenge._id), options };
}

export async function verifyDeviceRegistration(
  employeeId: string,
  challengeId: string,
  response: RegistrationResponseJSON,
  deviceName: string,
  request: Request,
) {
  await ensureWebAuthnDeviceIndexes();
  const challenge = await WebAuthnChallenge.findOneAndDelete({
    _id: challengeId,
    employeeId,
    purpose: "registration",
    expiresAt: { $gt: new Date() },
  }).lean<{ challenge: string } | null>();
  if (!challenge) return { verified: false as const, reason: "Registration challenge expired or already used." };

  const { rpID, expectedOrigin } = getWebAuthnConfig(request);
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!verification.verified || !verification.registrationInfo || !verification.registrationInfo.userVerified) {
    return { verified: false as const, reason: "Passkey registration could not be verified." };
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  if (await WebAuthnDevice.exists({ credentialId: credential.id })) {
    return { verified: false as const, reason: "This passkey is already registered." };
  }

  const priorDeviceExists = await WebAuthnDevice.exists({ employeeId });
  const status = priorDeviceExists ? "pending_approval" : "active";
  const device = await WebAuthnDevice.create({
    employeeId,
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString("base64url"),
    signCount: credential.counter,
    transports: response.response.transports || [],
    deviceName: deviceName.trim().slice(0, 100) || "Employee device",
    credentialDeviceType,
    credentialBackedUp,
    status,
    approvedAt: status === "active" ? new Date() : null,
  });

  return {
    verified: true as const,
    status,
    deviceId: String(device._id),
    credentialDeviceType,
    credentialBackedUp,
    deviceName: device.deviceName,
  };
}

export async function verifyDeviceAuthentication(
  employeeId: string,
  challengeId: string,
  eventType: AttendanceEventType,
  response: AuthenticationResponseJSON,
  request: Request,
) {
  await ensureWebAuthnDeviceIndexes();
  const challenge = await WebAuthnChallenge.findOneAndDelete({
    _id: challengeId,
    employeeId,
    purpose: "authentication",
    eventType,
    expiresAt: { $gt: new Date() },
  }).lean<{ challenge: string } | null>();
  if (!challenge) return { verified: false as const, reason: "Passkey challenge expired, invalid, or already used." };

  const device = await WebAuthnDevice.findOne({
    employeeId,
    credentialId: response.id,
    status: "active",
  }).select("+publicKey").lean<{
    _id: Types.ObjectId;
    credentialId: string;
    publicKey: string;
    signCount: number;
    transports: AuthenticatorTransportFuture[];
  } | null>();
  if (!device) return { verified: false as const, reason: "No active registered passkey matches this response." };

  const { rpID, expectedOrigin } = getWebAuthnConfig(request);
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: device.credentialId,
        publicKey: Buffer.from(device.publicKey, "base64url"),
        counter: device.signCount,
        transports: device.transports,
      },
    });
  } catch {
    return { verified: false as const, reason: "Passkey authentication failed. Try again with your registered device." };
  }
  if (!verification.verified) return { verified: false as const, reason: "Passkey signature verification failed." };

  const updated = await WebAuthnDevice.updateOne(
    { _id: device._id, employeeId, status: "active", signCount: device.signCount },
    {
      $set: {
        signCount: verification.authenticationInfo.newCounter,
        lastUsedAt: new Date(),
      },
    },
  );
  if (updated.matchedCount !== 1) {
    return { verified: false as const, reason: "This passkey was changed or revoked. Register it again before marking attendance." };
  }

  return {
    verified: true as const,
    deviceId: device._id,
    verifiedAt: new Date(),
  };
}
