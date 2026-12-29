import { connectToDatabase } from "@/lib/mongodb";
import { AttendanceBranch } from "@/models/AttendanceBranch";
import { Attendance, ensureAttendanceIndexes } from "@/models/Attendance";
import { Employee } from "@/models/Employee";
import { BranchClosure } from "@/models/BranchClosure";
import { getIndiaAttendanceTime, isAttendanceCutoffReached } from "@/lib/attendance-time";
import { isAttendanceDateOnOrAfterJoiningDate } from "@/lib/salary";

type AutoAbsenceResult = {
  attendanceDate: string;
  markedAbsent: number;
  alreadyRecorded: number;
  skippedDuplicateNames: number;
  skippedWeeklyOff: boolean;
};

const completedRuns = new Map<string, Promise<AutoAbsenceResult>>();

export function getAttendanceDateInIndia(date = new Date()) {
  return getIndiaAttendanceTime(date).date;
}

export function isAutoAbsenceCutoffReached(date = new Date()) {
  return isAttendanceCutoffReached(date);
}

function isDuplicateKeyError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function createMissingAbsences(attendanceDate: string, now: Date): Promise<AutoAbsenceResult> {
  await connectToDatabase();
  await ensureAttendanceIndexes();
  const branches = await AttendanceBranch.find({ enabled: true }).select("_id name weeklyOffDay").lean<Array<{ _id: unknown; name: string; weeklyOffDay?: string | null }>>();
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(now);
  if (branches.length === 0) return { attendanceDate, markedAbsent: 0, alreadyRecorded: 0, skippedDuplicateNames: 0, skippedWeeklyOff: true };

  const employees = await Employee.find().select("name primaryBranchId assignedBranchIds joiningDate").lean<Array<{
    name: string;
    primaryBranchId?: unknown;
    assignedBranchIds?: unknown[];
    joiningDate?: string;
  }>>();
  const closures = await BranchClosure.find({ date: attendanceDate }).select("branchId").lean();
  const closedBranchIds = new Set(closures.map((closure) => String(closure.branchId)));
  const nameCounts = new Map<string, number>();
  for (const employee of employees) {
    const name = employee.name.trim();
    nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }

  const skippedDuplicateNames = [...nameCounts.values()].filter((count) => count > 1).length;
  let markedAbsent = 0;
  let alreadyRecorded = 0;
  let skippedWeeklyOff = true;

  for (const branch of branches) {
    if (branch.weeklyOffDay === weekday) continue;
    skippedWeeklyOff = false;
    if (closedBranchIds.has(String(branch._id))) continue;
    for (const employee of employees) {
      const employeeName = employee.name.trim();
      if (
        !employeeName
        || (nameCounts.get(employeeName) || 0) > 1
        || !isAttendanceDateOnOrAfterJoiningDate(attendanceDate, employee.joiningDate)
      ) continue;
      const branchId = String(branch._id);
      const primaryBranchId = employee.primaryBranchId ? String(employee.primaryBranchId) : "";
      const assignedIds = (employee.assignedBranchIds || []).map(String);
      const matchesBranch = assignedIds.length
        ? assignedIds.includes(branchId)
        : (primaryBranchId ? primaryBranchId === branchId : branches[0] && branchId === String(branches[0]._id));
      if (!matchesBranch) continue;
      try {
        const result = await Attendance.updateOne(
          { employeeName, branchId: branch._id, date: attendanceDate },
          {
            $setOnInsert: {
              status: "Absent",
              branchName: branch.name,
              note: "Automatically marked absent at 11:59 AM IST",
            },
          },
          { upsert: true, runValidators: true, timestamps: false },
        );
        if (result.upsertedCount > 0) markedAbsent += 1;
        else alreadyRecorded += 1;
      } catch (error) {
        if (!isDuplicateKeyError(error)) throw error;
        alreadyRecorded += 1;
      }
    }
  }

  return { attendanceDate, markedAbsent, alreadyRecorded, skippedDuplicateNames, skippedWeeklyOff };
}

export async function ensureMissingEmployeesAreAbsent(now = new Date()) {
  const { date: attendanceDate } = getIndiaAttendanceTime(now);
  if (!isAutoAbsenceCutoffReached(now)) return null;

  const running = completedRuns.get(attendanceDate);
  if (running) return running;

  const run = createMissingAbsences(attendanceDate, now);
  completedRuns.set(attendanceDate, run);
  try {
    return await run;
  } catch (error) {
    completedRuns.delete(attendanceDate);
    throw error;
  }
}
