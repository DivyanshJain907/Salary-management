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
