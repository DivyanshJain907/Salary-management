import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { authCookieName, isValidAuthToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { getDatePrefixFilter, getRequestedMonth } from "@/lib/month-filter";
import { Attendance, ensureAttendanceIndexes } from "@/models/Attendance";
import { getAttendanceAccessRole, isAttendanceManagerSession } from "@/lib/attendance";
import { Employee } from "@/models/Employee";
import { AdminNotification } from "@/models/AdminNotification";
import { AttendanceBranch } from "@/models/AttendanceBranch";
import { Types } from "mongoose";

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
    await ensureAttendanceIndexes();
    const branchId = new URL(request.url).searchParams.get("branchId");
    const filter: Record<string, unknown> = month ? getDatePrefixFilter(month) : {};
    if (branchId && Types.ObjectId.isValid(branchId)) filter.branchId = branchId;
    const query = Attendance.find(filter).sort({ date: -1, updatedAt: -1, createdAt: -1 });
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
  const managerAction = role === "manager"
    || (request.headers.get("x-attendance-manager-action") === "true" && await isAttendanceManagerSession());
  try {
    const body = await request.json();
    const employeeName = typeof body.employeeName === "string" ? body.employeeName.trim() : "";
    const date = typeof body.date === "string" ? body.date : "";
    const requestedStatus = body.status;
    const status = requestedStatus === "Leave" ? "Absent" : requestedStatus;
    const note = typeof body.note === "string" ? body.note.trim() : "";
    const hasBranchId = Object.prototype.hasOwnProperty.call(body, "branchId");
    const requestedBranchId = typeof body.branchId === "string" && Types.ObjectId.isValid(body.branchId) ? body.branchId : null;

    if (!employeeName || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !["Present", "Absent", "Half day"].includes(status)) {
      return NextResponse.json({ error: "Employee, date, and status must be Present, Absent, or Half day" }, { status: 400 });
    }
    if (hasBranchId && body.branchId !== null && body.branchId !== "" && !requestedBranchId) {
      return NextResponse.json({ error: "Selected branch is invalid" }, { status: 400 });
    }

    await connectToDatabase();
    await ensureAttendanceIndexes();
    const employee = await Employee.findOne({ name: employeeName }).select("primaryBranchId assignedBranchIds joiningDate").lean<{
      primaryBranchId?: unknown;
      assignedBranchIds?: unknown[];
      joiningDate?: string;
    } | null>();
    if (managerAction && !employee) {
      return NextResponse.json({ error: "Select an existing employee" }, { status: 400 });
    }
    if (employee?.joiningDate && date < employee.joiningDate) {
      return NextResponse.json({ error: "Attendance cannot be recorded before the employee's joining date" }, { status: 400 });
    }
    const employeeBranchId = employee?.primaryBranchId
      ? String(employee.primaryBranchId)
      : (employee?.assignedBranchIds || []).map(String)[0] || null;
    if (employee && !employeeBranchId) {
      return NextResponse.json({ error: "This employee is not assigned to a store. Select a store assignment before recording attendance." }, { status: 409 });
    }
    const existingRecord = hasBranchId
      ? null
      : await Attendance.findOne({ employeeName, date })
        .sort({ updatedAt: -1, createdAt: -1 })
        .select("branchId")
        .lean<{ branchId?: unknown } | null>();
    const resolvedBranchId = hasBranchId
      ? requestedBranchId
      : existingRecord
        ? existingRecord.branchId ? String(existingRecord.branchId) : null
        : employeeBranchId;
    let branch: { _id: Types.ObjectId; name: string; enabled: boolean } | null = null;
    if (resolvedBranchId) {
      branch = await AttendanceBranch.findById(resolvedBranchId).select("name enabled").lean<{ _id: Types.ObjectId; name: string; enabled: boolean } | null>();
      if (!branch) return NextResponse.json({ error: "Selected branch was not found" }, { status: 400 });
    }
    const filter: Record<string, unknown> = { employeeName, date, branchId: resolvedBranchId };
    const previousRecord = managerAction
      ? await Attendance.findOne(filter).select("status note").lean<{ status: string; note?: string } | null>()
      : null;
    const shouldNotify = managerAction && (
      !previousRecord
      || previousRecord.status !== status
      || (previousRecord.note || "") !== note
    );
    let created = false;
    const attendanceFields = {
      status,
      note,
      branchId: resolvedBranchId,
      branchName: branch?.name || "",
    };
    try {
      const update = await Attendance.updateOne(
        filter,
        { $set: attendanceFields },
        { upsert: true, runValidators: true },
      );
      created = update.upsertedCount > 0;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
      const update = await Attendance.updateOne(filter, { $set: attendanceFields }, { runValidators: true });
      if (update.matchedCount === 0) throw error;
    }
    const record = await Attendance.findOne(filter).lean();
    if (!record) throw new Error("Attendance record was not available after saving");
    if (shouldNotify) {
      const noteChanged = (previousRecord?.note || "") !== note;
      const changeDescription = previousRecord
        ? `${employeeName} on ${date}: ${previousRecord.status} to ${status}${noteChanged ? " (note updated)" : ""}`
        : `${employeeName} on ${date}: ${status}`;
      try {
        await AdminNotification.create({
          title: previousRecord ? "Attendance updated by manager" : "Attendance recorded by manager",
          message: changeDescription,
        });
      } catch (error) {
        console.error("Failed to create attendance manager notification", error);
        return NextResponse.json({
          ...record,
          notificationWarning: "Attendance was saved, but the admin notification could not be created.",
        }, { status: created ? 201 : 200 });
      }
    }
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
