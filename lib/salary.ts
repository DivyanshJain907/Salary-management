export type LeaveAttendanceRecord = {
  date: string;
  status: string;
  branchId?: string | null;
  updatedAt?: Date | string;
  createdAt?: Date | string;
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

export function isAttendanceDateOnOrAfterJoiningDate(date: string, joiningDate?: string | null) {
  return !joiningDate || date >= joiningDate;
}

export function calculateSalaryForMonth(monthlySalary: number, month: string, joiningDate?: string | null) {
  const daysInMonth = getDaysInMonth(month);
  if (!joiningDate) return monthlySalary;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joiningDate);
  if (!match) throw new RangeError("Joining date must use the YYYY-MM-DD format");
  const joiningMonth = `${match[1]}-${match[2]}`;
  const joiningDay = Number(match[3]);
  if (joiningDay < 1 || joiningDay > getDaysInMonth(joiningMonth)) {
    throw new RangeError("Joining date must be a valid calendar date");
  }
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const today = `${todayParts.find((part) => part.type === "year")?.value}-${todayParts.find((part) => part.type === "month")?.value}-${todayParts.find((part) => part.type === "day")?.value}`;
  if (joiningDate > today) return 0;
  if (joiningMonth > month) return 0;
  if (joiningMonth < month) return monthlySalary;
  return monthlySalary * (daysInMonth - joiningDay + 1) / daysInMonth;
}

export function calculateLeaveDeduction(
  monthlySalary: number,
  leaveAllowance: number,
  leaveDays: number,
  month: string,
  joiningDate?: string | null,
) {
  const salaryForMonth = calculateSalaryForMonth(monthlySalary, month, joiningDate);
  const unpaidLeaveDays = Math.max(leaveDays - leaveAllowance, 0);
  const leaveDeduction = unpaidLeaveDays * (monthlySalary / getDaysInMonth(month));
  return { salaryForMonth, unpaidLeaveDays, leaveDeduction };
}

export function calculateAdvanceCarryForward(
  netSalary: number,
  carryForwardIn: number,
  advancesPaid: number,
  paymentsPaid: number,
) {
  const totalPaid = advancesPaid + paymentsPaid;
  return {
    carryForwardDeduction: Math.min(carryForwardIn, netSalary),
    remainingSalary: Math.max(netSalary - carryForwardIn - totalPaid, 0),
    advanceBalance: Math.max(carryForwardIn + totalPaid - netSalary, 0),
  };
}

export function countPresentDays(attendance: Array<{ status: string }>) {
  return attendance.reduce(
    (presentDays, record) => presentDays + (record.status === "Present" ? 1 : record.status === "Half day" ? 0.5 : 0),
    0,
  );
}

export function latestAttendancePerDate<T extends { date: string; updatedAt?: Date | string; createdAt?: Date | string }>(
  attendance: T[],
) {
  const latestByDate = new Map<string, T>();
  const getTimestamp = (record: T) => {
    const value = record.updatedAt || record.createdAt;
    if (!value) return null;
    const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : null;
  };

  for (const record of attendance) {
    const current = latestByDate.get(record.date);
    if (!current) {
      latestByDate.set(record.date, record);
      continue;
    }

    const currentTimestamp = getTimestamp(current);
    const recordTimestamp = getTimestamp(record);
    if (recordTimestamp !== null && (currentTimestamp === null || recordTimestamp > currentTimestamp)) {
      latestByDate.set(record.date, record);
    }
  }
  return Array.from(latestByDate.values());
}

export function countDeductibleLeaveDays(
  attendance: LeaveAttendanceRecord[],
  closures: BranchClosureRecord[],
  fallbackBranchId?: string | null,
  joiningDate?: string | null,
) {
  const closedBranchDates = new Set(closures.map((closure) => `${closure.date}:${closure.branchId}`));
  return latestAttendancePerDate(attendance)
    .filter((record) => isAttendanceDateOnOrAfterJoiningDate(record.date, joiningDate))
    .reduce((leaveDays, record) => {
      const leaveUnits = record.status === "Half day"
        ? 0.5
        : ["Leave", "Absent"].includes(record.status)
          ? 1
          : 0;
      if (leaveUnits === 0) return leaveDays;
      const branchId = record.branchId || fallbackBranchId;
      return branchId && closedBranchDates.has(`${record.date}:${branchId}`)
        ? leaveDays
        : leaveDays + leaveUnits;
    }, 0);
}
