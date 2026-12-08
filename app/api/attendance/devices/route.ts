import { NextResponse } from "next/server";
import mongoose, { Types } from "mongoose";
import { requireAdminSession } from "@/lib/attendance";
import { connectToDatabase } from "@/lib/mongodb";
import { ensureWebAuthnDeviceIndexes, requireWebAuthnRequestOrigin } from "@/lib/webauthn";
import { WebAuthnDevice } from "@/models/WebAuthnDevice";

export const runtime = "nodejs";

export async function GET() {
  const denied = await requireAdminSession();
  if (denied) return denied;
  try {
    await connectToDatabase();
    await ensureWebAuthnDeviceIndexes();
    const devices = await WebAuthnDevice.find()
      .select("-publicKey -credentialId")
      .sort({ updatedAt: -1 })
      .lean();
    return NextResponse.json(devices, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to load registered devices", error);
    return NextResponse.json({ error: "Unable to load registered devices" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;
  const originError = requireWebAuthnRequestOrigin(request);
  if (originError) return originError;

  try {
    const body = await request.json();
    const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
    const action = typeof body.action === "string" ? body.action : "";
    if (!Types.ObjectId.isValid(deviceId) || !["approve", "reject", "revoke"].includes(action)) {
      return NextResponse.json({ error: "Choose a valid device and action." }, { status: 400 });
    }

    await connectToDatabase();
    await ensureWebAuthnDeviceIndexes();
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const device = await WebAuthnDevice.findById(deviceId).session(session);
        if (!device) throw new Error("Registered device not found.");

        if (action === "approve") {
          if (device.status !== "pending_approval") throw new Error("Only a pending replacement can be approved.");
          await WebAuthnDevice.updateMany(
            { employeeId: device.employeeId, status: "active", _id: { $ne: device._id } },
            { $set: { status: "replaced", replacedAt: new Date() } },
            { session },
          );
          const result = await WebAuthnDevice.updateOne(
            { _id: device._id, status: "pending_approval" },
            { $set: { status: "active", approvedAt: new Date() } },
            { session },
          );
          if (result.modifiedCount !== 1) throw new Error("Device approval could not be completed.");
        } else if (action === "reject") {
          if (device.status !== "pending_approval") throw new Error("Only a pending replacement can be rejected.");
          const result = await WebAuthnDevice.updateOne(
            { _id: device._id, status: "pending_approval" },
            { $set: { status: "rejected" } },
            { session },
          );
          if (result.modifiedCount !== 1) throw new Error("Device state changed before rejection completed.");
        } else {
          if (device.status !== "active") throw new Error("Only an active device can be revoked.");
          const result = await WebAuthnDevice.updateOne(
            { _id: device._id, status: "active" },
            { $set: { status: "revoked", revokedAt: new Date() } },
            { session },
          );
          if (result.modifiedCount !== 1) throw new Error("Device state changed before revocation completed.");
        }
      });
    } finally {
      await session.endSession();
    }

    const updatedDevice = await WebAuthnDevice.findById(deviceId).select("-publicKey -credentialId").lean();
    return NextResponse.json(updatedDevice);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update registered device.";
    const status = message.includes("not found") ? 404 : message.includes("Only ") || message.includes("state changed") ? 409 : 500;
    if (status === 500) console.error("Failed to update registered device", error);
    return NextResponse.json(
      { error: status === 500 ? "Unable to update registered device." : message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
