import { model, models, Schema } from "mongoose";

const webAuthnChallengeSchema = new Schema(
  {
    employeeId: { type: String, required: true, trim: true, index: true },
    challenge: { type: String, required: true },
    purpose: { type: String, enum: ["registration", "authentication"], required: true },
    eventType: { type: String, enum: ["check_in", "check_out"], default: null },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export const WebAuthnChallenge = models.WebAuthnChallenge || model("WebAuthnChallenge", webAuthnChallengeSchema);
