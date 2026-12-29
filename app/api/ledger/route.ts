import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Employee } from "@/models/Employee";
import { Advance } from "@/models/Advance";
import { Attendance } from "@/models/Attendance";
import { Payment } from "@/models/Payment";
import { getDatePrefixFilter, getRequestedMonth } from "@/lib/month-filter";
import { requireAdminSession } from "@/lib/attendance";
import {
  calculateLeaveDeduction,
  calculateAdvanceCarryForward,
  countDeductibleLeaveDays,
  countPresentDays,
  isAttendanceDateOnOrAfterJoiningDate,
  latestAttendancePerDate,
} from "@/lib/salary";
import { BranchClosure } from "@/models/BranchClosure";
import { PayrollRun } from "@/models/PayrollRun";

export const runtime = "nodejs";

type CarryForwardRun = {
  employeeCarryForwards?: Array<{ employeeId: unknown; balance: number }>;
};

function getCurrentPayrollMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

export async function GET(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;
  try {
    const { month, valid } = getRequestedMonth(request);
    if (!valid) {
      return NextResponse.json({ error: "Month must use the YYYY-MM format" }, { status: 400 });
    }
    const payrollMonth = month || getCurrentPayrollMonth();

    await connectToDatabase();
    const branchId = new URL(request.url).searchParams.get("branchId");
    const attendanceFilter: Record<string, unknown> = getDatePrefixFilter(payrollMonth);
    if (branchId) attendanceFilter.branchId = branchId;
    const [employees, advances, payments, attendance, closures, previousRun] = await Promise.all([
      Employee.find().select("name salary totalLeaveAllowance primaryBranchId joiningDate").lean(),
      Advance.find(getDatePrefixFilter(payrollMonth)).select("employeeName amount date purpose method status").sort({ date: -1 }).lean(),
      Payment.find(getDatePrefixFilter(payrollMonth)).select("employeeName amount date method status").sort({ date: -1 }).lean(),
      Attendance.find(attendanceFilter).sort({ date: -1, updatedAt: -1, createdAt: -1 }).select("employeeName date status branchId updatedAt createdAt").lean<Array<{
        employeeName: string;
        date: string;
        status: string;
        branchId?: unknown;
        updatedAt?: Date | string;
        createdAt?: Date | string;
      }>>(),
      BranchClosure.find({ date: new RegExp(`^${payrollMonth}-`) }).select("date branchId").lean<Array<{
        date: string;
        branchId: unknown;
      }>>(),
      PayrollRun.findOne({ month: { $lt: payrollMonth }, status: "Completed" })
        .sort({ month: -1 })
        .select("employeeCarryForwards")
        .lean<CarryForwardRun>(),
    ]);

    const names = new Set([
      ...employees.map((employee) => employee.name),
      ...advances.map((advance) => advance.employeeName),
      ...payments.map((payment) => payment.employeeName),
    ]);
    const ledger = Array.from(names).map((name) => {
      const employee = employees.find((item) => item.name === name);
      const employeeAdvances = advances.filter((item) => item.employeeName === name);
      const employeePayments = payments.filter((item) => item.employeeName === name);
      const monthAttendance = latestAttendancePerDate(
        attendance.filter((item) =>
          item.employeeName === name
          && item.date.startsWith(payrollMonth)
          && isAttendanceDateOnOrAfterJoiningDate(item.date, employee?.joiningDate)),
      );
      const presentDays = countPresentDays(monthAttendance);
      const leaveDays = countDeductibleLeaveDays(
        monthAttendance.map((record) => ({ ...record, branchId: record.branchId ? String(record.branchId) : null })),
        closures.map((closure) => ({ date: closure.date, branchId: String(closure.branchId) })),
        employee?.primaryBranchId ? String(employee.primaryBranchId) : null,
        employee?.joiningDate,
      );
      const { salaryForMonth, unpaidLeaveDays, leaveDeduction } = calculateLeaveDeduction(
        employee?.salary || 0,
        employee?.totalLeaveAllowance || 0,
        leaveDays,
        payrollMonth,
        employee?.joiningDate,
      );
      const netSalary = Math.max(salaryForMonth - leaveDeduction, 0);
      const totalAdvances = employeeAdvances.reduce((total, item) => total + item.amount, 0);
      const totalPayments = employeePayments.reduce((total, item) => total + item.amount, 0);
      const carryForwardIn = previousRun?.employeeCarryForwards?.find(
        (carry: { employeeId: unknown }) => String(carry.employeeId) === String(employee?._id),
      )?.balance || 0;
      const carry = calculateAdvanceCarryForward(netSalary, carryForwardIn, totalAdvances, totalPayments);
      return {
        employeeName: name,
        salary: salaryForMonth,
        leaveAllowance: employee?.totalLeaveAllowance || 0,
        attendanceMonth: payrollMonth,
        presentDays,
        totalAttendanceDays: monthAttendance.length,
        leaveDays,
        unpaidLeaveDays,
        leaveDeduction,
        netSalary,
        totalAdvances,
        totalPayments,
        carryForwardDeduction: carry.carryForwardDeduction,
        advanceBalance: carry.advanceBalance,
        remainingSalary: carry.remainingSalary,
        transactions: [
          ...employeeAdvances.map((item) => ({ type: "Advance", amount: item.amount, date: item.date, description: `${item.purpose} (${item.method || "Cash"})`, status: item.status })),
          ...employeePayments.map((item) => ({ type: "Payment", amount: item.amount, date: item.date, description: item.method, status: item.status })),
        ].sort((a, b) => b.date.localeCompare(a.date)),
      };
    });

    return NextResponse.json(ledger);
  } catch (error) {
    console.error("Failed to load employee ledger", error);
    return NextResponse.json({ error: "Unable to load employee ledger" }, { status: 500 });
  }
}
