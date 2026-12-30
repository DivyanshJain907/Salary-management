import { model, models, Schema } from "mongoose";

const employeePurchaseSchema = new Schema(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    employeeName: { type: String, required: true, trim: true },
    branchId: { type: Schema.Types.ObjectId, ref: "AttendanceBranch", default: null },
    description: { type: String, required: true, trim: true, maxlength: 250 },
    amount: { type: Number, required: true, min: 0.01 },
    purchaseDate: { type: String, required: true },
    deductionMonth: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    status: { type: String, enum: ["Outstanding", "Cancelled"], default: "Outstanding" },
  },
  { timestamps: true },
);

employeePurchaseSchema.index({ employeeId: 1, deductionMonth: 1, status: 1 });

export const EmployeePurchase = models.EmployeePurchase || model("EmployeePurchase", employeePurchaseSchema);
