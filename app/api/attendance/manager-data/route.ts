import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { getAttendanceAccessRole } from "@/lib/attendance";
import { AttendanceBranch } from "@/models/AttendanceBranch";
import { Employee } from "@/models/Employee";

export const runtime = "nodejs";

export async function GET() {
  const role = await getAttendanceAccessRole();
  if (!role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  try {
    await connectToDatabase();
    const [employees, branches, branch] = await Promise.all([
      Employee.find({}).select("employeeId name role primaryBranchId assignedBranchIds joiningDate").sort({ name: 1 }).lean(),
      AttendanceBranch.find({ enabled: true }).select("name weeklyOffDay").sort({ name: 1 }).lean(),
      AttendanceBranch.findOne().select("weeklyOffDay").lean<{ weeklyOffDay?: string | null } | null>(),
    ]);

    return NextResponse.json({
      employees: employees.map((employee) => ({
        _id: String(employee._id),
        employeeId: employee.employeeId,
        name: employee.name,
        role: employee.role,
        primaryBranchId: employee.primaryBranchId ? String(employee.primaryBranchId) : null,
        assignedBranchIds: (employee.assignedBranchIds || []).map(String),
        joiningDate: employee.joiningDate || "",
      })),
      branches: branches.map((item) => ({ _id: String(item._id), name: item.name, weeklyOffDay: item.weeklyOffDay || null })),
      weeklyOffDay: branch?.weeklyOffDay || null,
    });
  } catch (error) {
    console.error("Failed to load attendance manager data", error);
    return NextResponse.json({ error: "Unable to load attendance manager data" }, { status: 500 });
  }
}
