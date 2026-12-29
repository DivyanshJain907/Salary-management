import { deleteModel, model, models, Schema } from "mongoose";

const attendanceSchema = new Schema(
  {
    employeeName: { type: String, required: true, trim: true },
    branchId: { type: Schema.Types.ObjectId, ref: "AttendanceBranch", default: null },
    branchName: { type: String, trim: true, default: "" },
    date: { type: String, required: true },
    status: { type: String, enum: ["Present", "Absent", "Half day"], required: true },
    note: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

attendanceSchema.index({ employeeName: 1, branchId: 1, date: 1 }, { unique: true });

const currentStatusEnum = models.Attendance?.schema.path("status")?.options.enum;
const hasHalfDayStatus = Array.isArray(currentStatusEnum) && currentStatusEnum.includes("Half day");

if (models.Attendance && (
  !models.Attendance.schema.path("branchId")
  || !models.Attendance.schema.path("branchName")
  || !hasHalfDayStatus
)) {
  deleteModel("Attendance");
}

export const Attendance = models.Attendance || model("Attendance", attendanceSchema);

let indexesReady: Promise<void> | null = null;

export async function ensureAttendanceIndexes() {
  if (!indexesReady) {
    indexesReady = Attendance.syncIndexes()
      .then(() => undefined)
      .catch((error: unknown) => {
        indexesReady = null;
        throw error;
      });
  }
  await indexesReady;
}
