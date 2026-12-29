import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { getAttendanceAccessRole } from "@/lib/attendance";
import { connectToDatabase } from "@/lib/mongodb";
import { BranchClosure } from "@/models/BranchClosure";
import { AttendanceBranch } from "@/models/AttendanceBranch";

export const runtime = "nodejs";

function isValidDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
}

export async function GET(request: Request) {
  const role = await getAttendanceAccessRole();
  if (!role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const month = new URL(request.url).searchParams.get("month") || "";
  if (!/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5, 7)) < 1 || Number(month.slice(5, 7)) > 12) {
    return NextResponse.json({ error: "Month must use the YYYY-MM format" }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const closures = await BranchClosure.find({ date: new RegExp(`^${month}-`) })
      .sort({ date: 1 })
      .lean<Array<{ _id: Types.ObjectId; branchId: Types.ObjectId; date: string }>>();
    return NextResponse.json(closures.map((closure) => ({
      _id: String(closure._id),
      branchId: String(closure.branchId),
      date: closure.date,
    })));
  } catch (error) {
    console.error("Failed to load branch closures", error);
    return NextResponse.json({ error: "Unable to load branch closures" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const role = await getAttendanceAccessRole();
  if (!role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  try {
    const body = await request.json();
    const date = typeof body.date === "string" ? body.date : "";
    const branchId = typeof body.branchId === "string" ? body.branchId : "";
    if (!isValidDate(date) || !Types.ObjectId.isValid(branchId)) {
      return NextResponse.json({ error: "A valid date and branch are required" }, { status: 400 });
    }

    await connectToDatabase();
    if (!await AttendanceBranch.exists({ _id: branchId })) {
      return NextResponse.json({ error: "Selected branch was not found" }, { status: 404 });
    }
    const closure = await BranchClosure.findOneAndUpdate(
      { branchId, date },
      { $setOnInsert: { closedByRole: role } },
      { upsert: true, new: true, runValidators: true },
    ).lean<{ _id: Types.ObjectId; branchId: Types.ObjectId; date: string }>();
    if (!closure) throw new Error("Branch closure was not available after saving");
    return NextResponse.json({
      _id: String(closure._id),
      branchId: String(closure.branchId),
      date: closure.date,
    });
  } catch (error) {
    console.error("Failed to close branch for date", error);
    return NextResponse.json({ error: "Unable to close branch for date" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const role = await getAttendanceAccessRole();
  if (!role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const date = params.get("date") || "";
  const branchId = params.get("branchId") || "";
  if (!isValidDate(date) || !Types.ObjectId.isValid(branchId)) {
    return NextResponse.json({ error: "A valid date and branch are required" }, { status: 400 });
  }

  try {
    await connectToDatabase();
    const result = await BranchClosure.deleteOne({ branchId, date });
    if (result.deletedCount === 0) return NextResponse.json({ error: "Branch closure was not found" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Failed to reopen branch for date", error);
    return NextResponse.json({ error: "Unable to reopen branch for date" }, { status: 500 });
  }
}
