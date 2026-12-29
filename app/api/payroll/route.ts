import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Attendance } from "@/models/Attendance";
import { Advance } from "@/models/Advance";
import { Employee } from "@/models/Employee";
import { Payment } from "@/models/Payment";
import { PayrollRun } from "@/models/PayrollRun";
import { requireAdminSession } from "@/lib/attendance";
import { calculateAdvanceCarryForward, calculateLeaveDeduction, countDeductibleLeaveDays } from "@/lib/salary";
import { BranchClosure } from "@/models/BranchClosure";

export const runtime = "nodejs";

const validMonth = /^\d{4}-\d{2}$/;
const validMethods = ["Bank transfer", "UPI", "Cash"] as const;

type CarryForwardRun = {
  employeeCarryForwards?: Array<{ employeeId: unknown; balance: number }>;
};

export async function POST(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;
  let runId: unknown;
  const createdPaymentIds: unknown[] = [];

  try {
    const body = await request.json();
    const month = typeof body.month === "string" ? body.month : "";
    const paymentMethod = body.paymentMethod;
    const branchId = typeof body.branchId === "string" ? body.branchId : "";

    if (!validMonth.test(month) || !validMethods.includes(paymentMethod)) {
      return NextResponse.json({ error: "A valid payroll month and payment method are required" }, { status: 400 });
    }

    await connectToDatabase();
    const existingRun = await PayrollRun.findOne({ month }).select("_id").lean().exec();
    if (existingRun) {
      return NextResponse.json({ error: `A payroll run already exists for ${month}` }, { status: 409 });
    }

    const employeeFilter = branchId ? { $or: [{ primaryBranchId: branchId }, { assignedBranchIds: branchId }] } : {};
    const attendanceFilter: Record<string, unknown> = { date: new RegExp(`^${month}-`), status: { $in: ["Leave", "Absent", "Half day"] } };
    if (branchId) attendanceFilter.branchId = branchId;
    const advanceFilter: Record<string, unknown> = { date: new RegExp(`^${month}-`) };
    const paymentFilter: Record<string, unknown> = { date: new RegExp(`^${month}-`), status: "Completed" };
    if (branchId) {
      advanceFilter.branchId = branchId;
      paymentFilter.branchId = branchId;
    }
    const [employees, attendance, advances, payments, closures, previousRun] = await Promise.all([
      Employee.find(employeeFilter).lean(),
      Attendance.find(attendanceFilter).sort({ date: -1, updatedAt: -1, createdAt: -1 }).lean<Array<{
        employeeName: string;
        date: string;
        status: string;
        branchId?: unknown;
        updatedAt?: Date | string;
        createdAt?: Date | string;
      }>>(),
      Advance.find(advanceFilter).lean(),
      Payment.find(paymentFilter).lean(),
      BranchClosure.find({ date: new RegExp(`^${month}-`) }).select("date branchId").lean<Array<{
        date: string;
        branchId: unknown;
      }>>(),
      PayrollRun.findOne({ month: { $lt: month }, status: "Completed" })
        .sort({ month: -1 })
        .select("employeeCarryForwards")
        .lean<CarryForwardRun>(),
    ]);

    if (employees.length === 0) {
      return NextResponse.json({ error: "Add at least one employee before creating a payroll run" }, { status: 400 });
    }

    const paymentDate = new Date().toISOString().slice(0, 10);
    const calculations = employees.map((employee) => {
      const employeeAttendance = attendance.filter((record) => record.employeeName === employee.name);
      const leaveDays = countDeductibleLeaveDays(
        employeeAttendance.map((record) => ({ ...record, branchId: record.branchId ? String(record.branchId) : null })),
        closures.map((closure) => ({ date: closure.date, branchId: String(closure.branchId) })),
        employee.primaryBranchId ? String(employee.primaryBranchId) : null,
        employee.joiningDate,
      );
      const { salaryForMonth, leaveDeduction } = calculateLeaveDeduction(
        employee.salary || 0,
        employee.totalLeaveAllowance || 0,
        leaveDays,
        month,
        employee.joiningDate,
      );
      const netSalary = Math.max(salaryForMonth - leaveDeduction, 0);
      const alreadyPaid = payments
        .filter((payment) => payment.employeeName === employee.name)
        .reduce((total, payment) => total + payment.amount, 0);
      const employeeAdvances = advances
        .filter((advance) => advance.employeeName === employee.name)
        .reduce((total, advance) => total + advance.amount, 0);
      const carryForwardIn = previousRun?.employeeCarryForwards?.find(
        (carry: { employeeId: unknown }) => String(carry.employeeId) === String(employee._id),
      )?.balance || 0;
      const carry = calculateAdvanceCarryForward(netSalary, carryForwardIn, employeeAdvances, alreadyPaid);

      return {
        employee,
        salaryForMonth,
        leaveDeduction,
        employeeAdvances,
        carryForwardOut: carry.advanceBalance,
        payable: carry.remainingSalary,
      };
    });

    const grossSalary = calculations.reduce((total, calculation) => total + calculation.salaryForMonth, 0);
    const leaveDeduction = calculations.reduce((total, calculation) => total + calculation.leaveDeduction, 0);
    const advancesPaid = calculations.reduce((total, calculation) => total + calculation.employeeAdvances, 0);
    const totalPayable = calculations.reduce((total, calculation) => total + calculation.payable, 0);

    const run = await PayrollRun.create({
      month,
      paymentMethod,
      employeeCount: employees.length,
      grossSalary,
      leaveDeduction,
      advancesPaid,
      totalPayable,
      employeeCarryForwards: calculations.map((calculation) => ({
        employeeId: calculation.employee._id,
        employeeName: calculation.employee.name,
        balance: calculation.carryForwardOut,
      })),
      status: "Processing",
    });
    runId = run._id;

    const paymentDocuments = calculations
      .filter((calculation) => calculation.payable > 0)
      .map((calculation) => ({
        employeeName: calculation.employee.name,
        branchId: branchId || null,
        amount: calculation.payable,
        date: paymentDate,
        method: paymentMethod,
        reference: `Payroll run ${month}`,
        payrollMonth: month,
        status: "Completed" as const,
      }));

    const createdPayments = paymentDocuments.length ? await Payment.insertMany(paymentDocuments) : [];
    createdPaymentIds.push(...createdPayments.map((payment) => payment._id));
    await PayrollRun.updateOne({ _id: run._id }, { $set: { status: "Completed" } });

    return NextResponse.json({
      run: { ...run.toObject(), status: "Completed" },
      payments: createdPayments,
    }, { status: 201 });
  } catch (error: unknown) {
    if (runId) {
      await Payment.deleteMany({ _id: { $in: createdPaymentIds } }).catch((cleanupError) => {
        console.error("Failed to clean up payroll payments", cleanupError);
      });
      await PayrollRun.deleteOne({ _id: runId }).catch((cleanupError) => {
        console.error("Failed to clean up payroll run", cleanupError);
      });
    }
    if (error instanceof Error && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "A payroll run already exists for this month" }, { status: 409 });
    }
    console.error("Failed to create payroll run", error);
    return NextResponse.json({ error: "Unable to create payroll run" }, { status: 500 });
  }
}
