import { model, models, Schema } from "mongoose";

const payrollRunSchema = new Schema(
  {
    month: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}$/ },
    paymentMethod: { type: String, enum: ["Bank transfer", "UPI", "Cash"], required: true },
    employeeCount: { type: Number, required: true, min: 0 },
    grossSalary: { type: Number, required: true, min: 0 },
    leaveDeduction: { type: Number, required: true, min: 0 },
    advancesPaid: { type: Number, required: true, min: 0 },
    totalPurchaseDeductions: { type: Number, min: 0, default: 0 },
    employeePurchaseDeductions: {
      type: [{
        employeePurchaseId: { type: Schema.Types.ObjectId, ref: "EmployeePurchase", required: true },
        employeeId: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
        employeeName: { type: String, required: true },
        amount: { type: Number, required: true, min: 0 },
      }],
      default: [],
    },
    totalPayable: { type: Number, required: true, min: 0 },
    employeeCarryForwards: {
      type: [{
        employeeId: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
        employeeName: { type: String, required: true },
        balance: { type: Number, required: true, min: 0 },
      }],
      default: [],
    },
    status: { type: String, enum: ["Processing", "Completed"], default: "Processing" },
  },
  { timestamps: true },
);

export const PayrollRun = models.PayrollRun || model("PayrollRun", payrollRunSchema);
