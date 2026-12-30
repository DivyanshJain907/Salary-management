import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { createEmployeeAuthToken, employeeAuthCookieName, getEmployeeSessionSeconds, verifyEmployeePassword } from "@/lib/auth";
import { Employee } from "@/models/Employee";
import { Types } from "mongoose";
import { AttendanceBranch } from "@/models/AttendanceBranch";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const employeeId = typeof body.employeeId === "string" ? body.employeeId.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!employeeId || !password) {
      return NextResponse.json({ error: "Employee ID and password are required" }, { status: 400 });
    }

    await connectToDatabase();
    const employeeLookup = Types.ObjectId.isValid(employeeId)
      ? { $or: [{ employeeId }, { _id: new Types.ObjectId(employeeId) }] }
      : { employeeId };
    const employee = await Employee.findOne(employeeLookup).select("+passwordHash name primaryBranchId assignedBranchIds").lean<{
      _id: Types.ObjectId;
      name: string;
      passwordHash?: string;
      primaryBranchId?: Types.ObjectId | null;
      assignedBranchIds?: Types.ObjectId[];
    }>();
    if (!employee?.passwordHash || !(await verifyEmployeePassword(password, employee.passwordHash))) {
      return NextResponse.json({ error: "Invalid employee ID or password" }, { status: 401 });
    }
    const assignedBranchId = employee.primaryBranchId
      ? String(employee.primaryBranchId)
      : employee.assignedBranchIds?.[0]
        ? String(employee.assignedBranchIds[0])
        : null;
    if (!assignedBranchId || !Types.ObjectId.isValid(assignedBranchId)) {
      return NextResponse.json({ error: "This employee is not assigned to a store. Contact an administrator." }, { status: 409 });
    }
    const branchExists = await AttendanceBranch.exists({ _id: assignedBranchId, enabled: true });
    if (!branchExists) {
      return NextResponse.json({ error: "Your assigned store is unavailable. Contact an administrator." }, { status: 409 });
    }

    const response = NextResponse.json({ authenticated: true, role: "employee", employeeId: String(employee._id), name: employee.name });
    response.cookies.set(employeeAuthCookieName, createEmployeeAuthToken(String(employee._id)), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: getEmployeeSessionSeconds(),
      path: "/",
    });
    return response;
  } catch (error) {
    console.error("Employee login failed", error);
    return NextResponse.json({ error: "Unable to log in" }, { status: 500 });
  }
}
