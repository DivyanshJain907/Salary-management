export type LeaveAttendanceRecord = {
  date: string;
  status: string;
  branchId?: string | null;
};

export type BranchClosureRecord = {
  date: string;
  branchId: string;
};

export function getDaysInMonth(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new RangeError("Month must use the YYYY-MM format");

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) {
    throw new RangeError("Month must be between 01 and 12");
  }

  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

export function calculateLeaveDeduction(
  monthlySalary: number,
  leaveAllowance: number,
  leaveDays: number,
  month: string,
) {
  const unpaidLeaveDays = Math.max(leaveDays - leaveAllowance, 0);
  const leaveDeduction = unpaidLeaveDays * (monthlySalary / getDaysInMonth(month));
  return { unpaidLeaveDays, leaveDeduction };
}

export function countDeductibleLeaveDays(
  attendance: LeaveAttendanceRecord[],
  closures: BranchClosureRecord[],
  fallbackBranchId?: string | null,
) {
  const closedBranchDates = new Set(closures.map((closure) => `${closure.date}:${closure.branchId}`));
  return attendance.filter((record) => {
    if (!["Leave", "Absent"].includes(record.status)) return false;
    const branchId = record.branchId || fallbackBranchId;
    return !branchId || !closedBranchDates.has(`${record.date}:${branchId}`);
  }).length;
}
