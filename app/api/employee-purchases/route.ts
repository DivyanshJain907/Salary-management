import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { requireAdminSession } from "@/lib/attendance";
import { connectToDatabase } from "@/lib/mongodb";
import { getIndiaAttendanceTime } from "@/lib/attendance-time";
import { EmployeePurchase } from "@/models/EmployeePurchase";
import { Employee } from "@/models/Employee";
import { PayrollRun } from "@/models/PayrollRun";
import { getEmployeePurchaseRemainingAmount } from "@/lib/employee-purchases";
import { createEmployeePurchaseWhatsappLink } from "@/lib/whatsapp";

export const runtime = "nodejs";

function isValidDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
}

function getNextMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, monthNumber, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function GET() {
  const denied = await requireAdminSession();
  if (denied) return denied;

  try {
    await connectToDatabase();
    const [purchases, payrollRuns] = await Promise.all([
      EmployeePurchase.find().sort({ purchaseDate: -1, createdAt: -1 }).limit(500).lean<Array<{
        _id: unknown;
        employeeId: unknown;
        employeeName: string;
        branchId?: unknown;
        description: string;
        amount: number;
        purchaseDate: string;
        deductionMonth: string;
        status: "Outstanding" | "Cancelled";
      }>>(),
      PayrollRun.find({ status: "Completed" })
        .select("month employeePurchaseDeductions")
        .lean<Array<{
          month: string;
          employeePurchaseDeductions?: Array<{ employeePurchaseId: unknown; amount: number }>;
        }>>(),
    ]);
    return NextResponse.json(purchases.map((purchase) => {
      const remainingAmount = purchase.status === "Outstanding"
        ? getEmployeePurchaseRemainingAmount(purchase, payrollRuns, "9999-12")
        : 0;
      return {
        _id: String(purchase._id),
        employeeId: String(purchase.employeeId),
        employeeName: purchase.employeeName,
        branchId: purchase.branchId ? String(purchase.branchId) : null,
        description: purchase.description,
        amount: purchase.amount,
        purchaseDate: purchase.purchaseDate,
        deductionMonth: purchase.deductionMonth,
        remainingAmount,
        status: purchase.status === "Cancelled" ? "Cancelled" : remainingAmount === 0 ? "Deducted" : "Outstanding",
      };
    }));
  } catch (error) {
    console.error("Failed to load employee purchases", error);
    return NextResponse.json({ error: "Unable to load employee purchases" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;

  try {
    const body = await request.json();
    const employeeId = typeof body.employeeId === "string" ? body.employeeId : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const purchaseDate = typeof body.purchaseDate === "string" ? body.purchaseDate : "";
    const amountValue = typeof body.amount === "string" || typeof body.amount === "number" ? String(body.amount).trim() : "";
    const amount = Number(amountValue);
    const today = getIndiaAttendanceTime().date;
    if (
      !Types.ObjectId.isValid(employeeId)
      || !description
      || description.length > 250
      || !isValidDate(purchaseDate)
      || purchaseDate > today
      || !/^\d+(?:\.\d{1,2})?$/.test(amountValue)
      || !Number.isFinite(amount)
      || amount <= 0
    ) {
      return NextResponse.json({ error: "Enter a valid employee, purchase description, date, and amount" }, { status: 400 });
    }

    await connectToDatabase();
    const employee = await Employee.findById(employeeId)
      .select("name phone whatsappOptIn primaryBranchId assignedBranchIds")
      .lean<{
        name: string;
        phone?: string;
        whatsappOptIn?: boolean;
        primaryBranchId?: Types.ObjectId | null;
        assignedBranchIds?: Types.ObjectId[];
      } | null>();
    if (!employee) return NextResponse.json({ error: "Employee not found" }, { status: 404 });

    let deductionMonth = today.slice(0, 7);
    for (let attempts = 0; attempts < 24 && await PayrollRun.exists({ month: deductionMonth }); attempts += 1) {
      deductionMonth = getNextMonth(deductionMonth);
    }
    if (await PayrollRun.exists({ month: deductionMonth })) {
      return NextResponse.json({ error: "Unable to find an upcoming payroll month for this purchase" }, { status: 409 });
    }

    const purchase = await EmployeePurchase.create({
      employeeId,
      employeeName: employee.name,
      branchId: employee.primaryBranchId || employee.assignedBranchIds?.[0] || null,
      description,
      amount,
      purchaseDate,
      deductionMonth,
    });
    const whatsappLink = createEmployeePurchaseWhatsappLink({
      employeeName: employee.name,
      phone: employee.phone,
      whatsappOptIn: employee.whatsappOptIn === true,
      description,
      amount,
      deductionMonth,
    });
    return NextResponse.json({
      _id: String(purchase._id),
      employeeId: String(purchase.employeeId),
      employeeName: purchase.employeeName,
      branchId: purchase.branchId ? String(purchase.branchId) : null,
      description: purchase.description,
      amount: purchase.amount,
      purchaseDate: purchase.purchaseDate,
      deductionMonth: purchase.deductionMonth,
      remainingAmount: purchase.amount,
      status: purchase.status,
      whatsappLink,
    }, { status: 201 });
  } catch (error) {
    console.error("Failed to create employee purchase", error);
    return NextResponse.json({ error: "Unable to record employee purchase" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;

  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "A valid purchase id is required" }, { status: 400 });
    }

    await connectToDatabase();
    const purchase = await EmployeePurchase.findById(id).select("_id").lean();
    if (!purchase) return NextResponse.json({ error: "Purchase not found" }, { status: 404 });

    const hasPayrollDeduction = await PayrollRun.exists({
      employeePurchaseDeductions: { $elemMatch: { employeePurchaseId: id } },
    });
    if (hasPayrollDeduction) {
      return NextResponse.json({ error: "A purchase already applied to payroll cannot be deleted" }, { status: 409 });
    }

    const result = await EmployeePurchase.deleteOne({ _id: id });
    if (result.deletedCount === 0) return NextResponse.json({ error: "Purchase not found" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Failed to delete employee purchase", error);
    return NextResponse.json({ error: "Unable to delete employee purchase" }, { status: 500 });
  }
}
