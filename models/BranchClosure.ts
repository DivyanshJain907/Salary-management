import { model, models, Schema } from "mongoose";

const branchClosureSchema = new Schema(
  {
    branchId: { type: Schema.Types.ObjectId, ref: "AttendanceBranch", required: true },
    date: { type: String, required: true },
    closedByRole: { type: String, enum: ["admin", "manager"], required: true },
  },
  { timestamps: true },
);

branchClosureSchema.index({ branchId: 1, date: 1 }, { unique: true });

export const BranchClosure = models.BranchClosure || model("BranchClosure", branchClosureSchema);
