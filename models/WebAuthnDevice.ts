import { model, models, Schema } from "mongoose";

const webAuthnDeviceSchema = new Schema(
  {
    employeeId: { type: String, required: true, trim: true, index: true },
    credentialId: { type: String, required: true },
    publicKey: { type: String, required: true, select: false },
    signCount: { type: Number, required: true, min: 0, default: 0 },
    transports: {
      type: [String],
      enum: ["ble", "cable", "hybrid", "internal", "nfc", "smart-card", "usb"],
      default: [],
    },
    deviceName: { type: String, required: true, trim: true, maxlength: 100 },
    credentialDeviceType: { type: String, enum: ["singleDevice", "multiDevice"], required: true },
    credentialBackedUp: { type: Boolean, required: true, default: false },
    status: { type: String, enum: ["active", "pending_approval", "rejected", "revoked", "replaced"], required: true },
    approvedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    replacedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

webAuthnDeviceSchema.index(
  { employeeId: 1 },
  { unique: true, name: "one_active_webauthn_device_per_employee", partialFilterExpression: { status: "active" } },
);
webAuthnDeviceSchema.index(
  { employeeId: 1 },
  { unique: true, name: "one_pending_webauthn_device_per_employee", partialFilterExpression: { status: "pending_approval" } },
);
webAuthnDeviceSchema.index({ credentialId: 1 }, { unique: true, name: "unique_webauthn_credential_id" });

export const WebAuthnDevice = models.WebAuthnDevice || model("WebAuthnDevice", webAuthnDeviceSchema);
