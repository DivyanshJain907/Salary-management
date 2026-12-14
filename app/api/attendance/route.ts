import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { authCookieName, isValidAuthToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { getDatePrefixFilter, getRequestedMonth } from "@/lib/month-filter";
import { Attendance } from "@/models/Attendance";
import { getAttendanceAccessRole } from "@/lib/attendance";
import { Employee } from "@/models/Employee";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const role = await getAttendanceAccessRole();
  if (!role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { month, valid } = getRequestedMonth(request);
  if (!valid) return NextResponse.json({ error: "Month must use the YYYY-MM format" }, { status: 400 });
  if (role === "manager" && !month) {
    return NextResponse.json({ error: "A month is required to load attendance" }, { status: 400 });
  }
  try {
    await connectToDatabase();
    const query = Attendance.find(month ? getDatePrefixFilter(month) : {}).sort({ date: -1, createdAt: -1 });
    if (!month) query.limit(100);
    const records = await query.lean();
    return NextResponse.json(records);
  } catch (error) {
    console.error("Failed to load attendance", error);
    return NextResponse.json({ error: "Unable to load attendance" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const role = await getAttendanceAccessRole();
  if (!role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  try {
    const body = await request.json();
    const employeeName = typeof body.employeeName === "string" ? body.employeeName.trim() : "";
    const date = typeof body.date === "string" ? body.date : "";
    const requestedStatus = body.status;
    const status = requestedStatus === "Leave" ? "Absent" : requestedStatus;
    const note = typeof body.note === "string" ? body.note.trim() : "";

    if (!employeeName || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !["Present", "Absent"].includes(status)) {
      return NextResponse.json({ error: "Employee, date, and status must be Present or Absent" }, { status: 400 });
    }

    await connectToDatabase();
    if (role === "manager" && !await Employee.exists({ name: employeeName })) {
      return NextResponse.json({ error: "Select an existing employee" }, { status: 400 });
    }
    const filter = { employeeName, date };
    let created = false;
    try {
      const update = await Attendance.updateOne(
        filter,
        { $set: { status, note } },
        { upsert: true, runValidators: true },
      );
      created = update.upsertedCount > 0;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
      const update = await Attendance.updateOne(filter, { $set: { status, note } }, { runValidators: true });
      if (update.matchedCount === 0) throw error;
    }
    const record = await Attendance.findOne(filter).lean();
    if (!record) throw new Error("Attendance record was not available after saving");
    return NextResponse.json(record, { status: created ? 201 : 200 });
  } catch (error: unknown) {
    console.error("Failed to record attendance", error);
    return NextResponse.json({ error: "Unable to record attendance" }, { status: 500 });
  }
}

export async function PATCH() {
  const cookieStore = await cookies();
  if (!isValidAuthToken(cookieStore.get(authCookieName)?.value)) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const result = await Attendance.updateMany({ status: "Leave" }, { $set: { status: "Absent" } });
    return NextResponse.json({ migratedRecords: result.modifiedCount });
  } catch (error) {
    console.error("Failed to normalize legacy attendance statuses", error);
    return NextResponse.json({ error: "Unable to update attendance statuses" }, { status: 500 });
  }
}
