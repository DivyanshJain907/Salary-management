import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { getIndiaAttendanceTime } from "@/lib/attendance-time";
import { requireAdminSession } from "@/lib/attendance";
import { Attendance } from "@/models/Attendance";
import { AttendanceBranch } from "@/models/AttendanceBranch";

export const runtime = "nodejs";

export async function GET() {
  const denied = await requireAdminSession();
  if (denied) return denied;

  try {
    await connectToDatabase();
    const date = getIndiaAttendanceTime().date;
    const [branches, attendance] = await Promise.all([
      AttendanceBranch.find().select("name enabled").sort({ createdAt: 1 }).lean(),
      Attendance.find({ date, status: "Present" }).select("employeeName branchId branchName").lean(),
    ]);

    const summaries = branches.map((branch) => ({
      branchId: String(branch._id),
      name: branch.name,
      presentCount: 0,
      employees: new Set<string>(),
    }));
    const summariesById = new Map(summaries.map((branch) => [branch.branchId, branch]));
    const defaultBranchId = String(branches.find((branch) => branch.enabled)?._id || branches[0]?._id || "");
    const totalPresentEmployees = new Set<string>();

    for (const record of attendance) {
      const employeeName = record.employeeName.trim();
      if (!employeeName) continue;
      const branchId = record.branchId ? String(record.branchId) : defaultBranchId;
      let summary = summariesById.get(branchId);
      if (!summary) {
        summary = {
          branchId: branchId || "unassigned",
          name: record.branchName || "Unassigned / legacy",
          presentCount: 0,
          employees: new Set<string>(),
        };
        summaries.push(summary);
        summariesById.set(summary.branchId, summary);
      }
      summary.employees.add(employeeName);
      summary.presentCount = summary.employees.size;
      totalPresentEmployees.add(employeeName);
    }

    return NextResponse.json({
      date,
      totalPresent: totalPresentEmployees.size,
      branches: summaries.map(({ employees, ...branch }) => ({
        ...branch,
        employeeNames: [...employees].sort((left, right) => left.localeCompare(right)),
      })),
    });
  } catch (error) {
    console.error("Failed to load today's attendance summary", error);
    return NextResponse.json({ error: "Unable to load today's attendance summary" }, { status: 500 });
  }
}
