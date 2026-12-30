import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { AttendanceBranch, weeklyOffDays } from "@/models/AttendanceBranch";
import { requireAdminSession, validCoordinate } from "@/lib/attendance";
import { Types } from "mongoose";
import { Employee } from "@/models/Employee";

export const runtime = "nodejs";

const defaultBranch = {
  name: "Main branch",
  timezone: "Asia/Kolkata",
  weeklyOffDay: null,
  latitude: null,
  longitude: null,
  radiusMeters: 50,
  shiftStart: "10:00",
  shiftEnd: "19:00",
  gracePeriodMinutes: null,
  halfDayAfterMinutes: null,
  checkoutLivenessRequired: false,
  enabled: true,
};

export async function GET(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;
  try {
    await connectToDatabase();
    const params = new URL(request.url).searchParams;
    const branchId = params.get("id");
    if (params.get("all") === "true") {
      const existingBranches = await AttendanceBranch.countDocuments();
      if (existingBranches === 0) {
        await AttendanceBranch.create(defaultBranch);
      }
      const branches = await AttendanceBranch.find().sort({ createdAt: 1 }).lean();
      return NextResponse.json(branches);
    }
    if (branchId && Types.ObjectId.isValid(branchId)) {
      const branch = await AttendanceBranch.findById(branchId).lean();
      if (!branch) return NextResponse.json({ error: "Branch not found" }, { status: 404 });
      return NextResponse.json(branch);
    }
    const branch = await AttendanceBranch.findOneAndUpdate({}, { $setOnInsert: defaultBranch }, { upsert: true, new: true }).lean();
    return NextResponse.json(branch);
  } catch (error) {
    console.error("Failed to load attendance branch", error);
    return NextResponse.json({ error: "Unable to load attendance branch" }, { status: 500 });
  }
}

export async function POST(request: Request) {
    const denied = await requireAdminSession();
    if (denied) return denied;
    try {
      const body = await request.json();
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) return NextResponse.json({ error: "Branch name is required" }, { status: 400 });
      await connectToDatabase();
      const branch = await AttendanceBranch.create({
        name,
        timezone: typeof body.timezone === "string" ? body.timezone.trim() : "Asia/Kolkata",
        weeklyOffDay: body.weeklyOffDay || null,
        latitude: body.latitude === null || body.latitude === "" ? null : Number(body.latitude),
        longitude: body.longitude === null || body.longitude === "" ? null : Number(body.longitude),
        radiusMeters: Number(body.radiusMeters) || 50,
        shiftStart: typeof body.shiftStart === "string" ? body.shiftStart : "10:00",
        shiftEnd: typeof body.shiftEnd === "string" ? body.shiftEnd : "19:00",
        gracePeriodMinutes: body.gracePeriodMinutes === null || body.gracePeriodMinutes === "" ? null : Number(body.gracePeriodMinutes),
        halfDayAfterMinutes: body.halfDayAfterMinutes === null || body.halfDayAfterMinutes === "" ? null : Number(body.halfDayAfterMinutes),
        checkoutLivenessRequired: body.checkoutLivenessRequired === true,
        enabled: body.enabled !== false,
      });
      return NextResponse.json(branch, { status: 201 });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === 11000) {
        return NextResponse.json({ error: "A branch with this name already exists" }, { status: 409 });
      }
      console.error("Failed to create attendance branch", error);
      return NextResponse.json({ error: "Unable to create attendance branch" }, { status: 500 });
    }
}

export async function PUT(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;
  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const timezone = typeof body.timezone === "string" ? body.timezone.trim() : "";
    const weeklyOffDay = body.weeklyOffDay === null || body.weeklyOffDay === "" ? null : body.weeklyOffDay;
    const latitude = body.latitude === null || body.latitude === "" ? null : Number(body.latitude);
    const longitude = body.longitude === null || body.longitude === "" ? null : Number(body.longitude);
    const radiusMeters = Number(body.radiusMeters);
    const shiftStart = typeof body.shiftStart === "string" ? body.shiftStart : "";
    const shiftEnd = typeof body.shiftEnd === "string" ? body.shiftEnd : "";
    const gracePeriodMinutes = body.gracePeriodMinutes === null || body.gracePeriodMinutes === "" ? null : Number(body.gracePeriodMinutes);
    const halfDayAfterMinutes = body.halfDayAfterMinutes === null || body.halfDayAfterMinutes === "" ? null : Number(body.halfDayAfterMinutes);

    if (!name || !timezone || (weeklyOffDay !== null && !weeklyOffDays.some((day) => day === weeklyOffDay)) || (latitude !== null && !validCoordinate(latitude, -90, 90)) || (longitude !== null && !validCoordinate(longitude, -180, 180)) || (latitude === null) !== (longitude === null) || !Number.isFinite(radiusMeters) || radiusMeters <= 0 || !/^\d{2}:\d{2}$/.test(shiftStart) || !/^\d{2}:\d{2}$/.test(shiftEnd) || (gracePeriodMinutes !== null && (!Number.isInteger(gracePeriodMinutes) || gracePeriodMinutes < 0)) || (halfDayAfterMinutes !== null && (!Number.isInteger(halfDayAfterMinutes) || halfDayAfterMinutes < 0))) {
      return NextResponse.json({ error: "Enter valid branch, coordinate, radius, shift, and policy values" }, { status: 400 });
    }

    await connectToDatabase();
    const branchId = typeof body._id === "string" && Types.ObjectId.isValid(body._id) ? body._id : null;
    const branch = await AttendanceBranch.findOneAndUpdate(
      branchId ? { _id: branchId } : {},
      { name, timezone, weeklyOffDay, latitude, longitude, radiusMeters, shiftStart, shiftEnd, gracePeriodMinutes, halfDayAfterMinutes, checkoutLivenessRequired: body.checkoutLivenessRequired === true, enabled: body.enabled !== false },
      { upsert: true, new: true, runValidators: true },
    ).lean();
    return NextResponse.json(branch);
  } catch (error) {
    console.error("Failed to save attendance branch", error);
    return NextResponse.json({ error: "Unable to save attendance branch" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const denied = await requireAdminSession();
  if (denied) return denied;
  try {
    const branchId = new URL(request.url).searchParams.get("id");
    if (!branchId || !Types.ObjectId.isValid(branchId)) {
      return NextResponse.json({ error: "A valid branch id is required" }, { status: 400 });
    }
    await connectToDatabase();
    const branchCount = await AttendanceBranch.countDocuments();
    if (branchCount <= 1) return NextResponse.json({ error: "At least one attendance branch must remain" }, { status: 409 });
    const branch = await AttendanceBranch.findById(branchId).select("name").lean<{ name: string } | null>();
    if (!branch) return NextResponse.json({ error: "Branch not found" }, { status: 404 });
    const assignedEmployees = await Employee.countDocuments({
      $or: [{ primaryBranchId: branchId }, { assignedBranchIds: branchId }],
    });
    if (assignedEmployees > 0) {
      return NextResponse.json({
        error: "This store has assigned employees. Reassign or remove those employees before deleting the store.",
      }, { status: 409 });
    }
    await AttendanceBranch.deleteOne({ _id: branchId });
    await Employee.updateMany(
      { assignedBranchIds: branchId },
      { $pull: { assignedBranchIds: branchId } },
    );
    await Employee.updateMany(
      { primaryBranchId: branchId },
      { $unset: { primaryBranchId: "" } },
    );
    return NextResponse.json({ deleted: true, name: branch.name });
  } catch (error) {
    console.error("Failed to delete attendance branch", error);
    return NextResponse.json({ error: "Unable to delete attendance branch" }, { status: 500 });
  }
}
