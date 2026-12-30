export type EmployeePurchaseDeduction = {
  employeePurchaseId: unknown;
  amount: number;
};

export type CompletedPurchasePayrollRun = {
  month: string;
  employeePurchaseDeductions?: EmployeePurchaseDeduction[];
};

export function getEmployeePurchaseDeductedAmount(
  purchaseId: unknown,
  payrollRuns: CompletedPurchasePayrollRun[],
  throughMonth: string,
) {
  return payrollRuns
    .filter((run) => run.month <= throughMonth)
    .flatMap((run) => run.employeePurchaseDeductions || [])
    .filter((deduction) => String(deduction.employeePurchaseId) === String(purchaseId))
    .reduce((total, deduction) => total + deduction.amount, 0);
}

export function getEmployeePurchaseRemainingAmount(
  purchase: { _id: unknown; amount: number },
  payrollRuns: CompletedPurchasePayrollRun[],
  throughMonth: string,
) {
  return Math.max(purchase.amount - getEmployeePurchaseDeductedAmount(purchase._id, payrollRuns, throughMonth), 0);
}
