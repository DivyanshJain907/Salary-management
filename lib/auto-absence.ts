import { connectToDatabase } from "@/lib/mongodb";
import { AttendanceBranch } from "@/models/AttendanceBranch";
import { Attendance } from "@/models/Attendance";
import { Employee } from "@/models/Employee";

type AutoAbsenceResult = {
  attendanceDate: string;
  markedAbsent: number;
  alreadyRecorded: number;
  skippedDuplicateNames: number;
  skippedWeeklyOff: boolean;
};

const completedRuns = new Map<string, Promise<AutoAbsenceResult>>();

function getIndiaDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    hour: Number(part("hour")),
    minute: Number(part("minute")),
  };
}

export function getAttendanceDateInIndia(date = new Date()) {
  return getIndiaDateParts(date).date;
}

export function isAutoAbsenceCutoffReached(date = new Date()) {
  const { hour, minute } = getIndiaDateParts(date);
  return hour > 11 || (hour === 11 && minute >= 59);
}

function isDuplicateKeyError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function createMissingAbsences(attendanceDate: string, now: Date): Promise<AutoAbsenceResult> {
  await connectToDatabase();
  const branch = await AttendanceBranch.findOne().select("weeklyOffDay").lean<{ weeklyOffDay?: string | null } | null>();
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(now);
  if (branch?.weeklyOffDay === weekday) {
    return {
      attendanceDate,
      markedAbsent: 0,
      alreadyRecorded: 0,
      skippedDuplicateNames: 0,
      skippedWeeklyOff: true,
    };
  }

  const employees = await Employee.find().select("name").lean<Array<{ name: string }>>();
  const nameCounts = new Map<string, number>();
  for (const employee of employees) {
    const name = employee.name.trim();
    nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }

  const skippedDuplicateNames = [...nameCounts.values()].filter((count) => count > 1).length;
  let markedAbsent = 0;
  let alreadyRecorded = 0;

  for (const [employeeName, count] of nameCounts) {
    if (count > 1) continue;
    try {
      const result = await Attendance.updateOne(
        { employeeName, date: attendanceDate },
        {
          $setOnInsert: {
            status: "Absent",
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

  return { attendanceDate, markedAbsent, alreadyRecorded, skippedDuplicateNames, skippedWeeklyOff: false };
}

export async function ensureMissingEmployeesAreAbsent(now = new Date()) {
  const { date: attendanceDate } = getIndiaDateParts(now);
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
