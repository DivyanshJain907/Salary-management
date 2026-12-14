import { model, models, Schema } from "mongoose";

const adminNotificationSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

adminNotificationSchema.index({ createdAt: -1 });
adminNotificationSchema.index({ readAt: 1 });

export const AdminNotification = models.AdminNotification || model("AdminNotification", adminNotificationSchema);
