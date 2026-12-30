import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { employeeAuthCookieName, getEmployeeIdFromAuthToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { AttendanceBranch } from "@/models/AttendanceBranch";
import { AttendanceEvent } from "@/models/AttendanceEvent";
import { Attendance, ensureAttendanceIndexes } from "@/models/Attendance";
import { Employee } from "@/models/Employee";
import { Advance } from "@/models/Advance";
import { Payment } from "@/models/Payment";
import { PayrollRun } from "@/models/PayrollRun";
import { BranchClosure } from "@/models/BranchClosure";
import { EmployeePurchase } from "@/models/EmployeePurchase";
import { AttendanceVerification } from "@/models/AttendanceVerification";
import { FaceEnrollment } from "@/models/FaceEnrollment";
import { WebAuthnDevice } from "@/models/WebAuthnDevice";
import { haversineDistanceMeters } from "@/lib/attendance";
import { ensureMissingEmployeesAreAbsent } from "@/lib/auto-absence";
import { faceVerificationProvider } from "@/lib/attendance-verification";
import { isAuthenticationResponse, requireWebAuthnRequestOrigin, verifyDeviceAuthentication } from "@/lib/webauthn";
import { randomUUID } from "crypto";
import { Types } from "mongoose";
import { sendVerifiedAttendanceWhatsapp } from "@/lib/whatsapp";
import { getIndiaAttendanceTime, hasShiftStarted, isAttendanceCutoffReached } from "@/lib/attendance-time";
import { getDatePrefixFilter, getRequestedMonth } from "@/lib/month-filter";
import {
  calculateAdvanceCarryForward,
  calculateLeaveDeduction,
  countDeductibleLeaveDays,
  latestAttendancePerDate,
} from "@/lib/salary";
import { getEmployeePurchaseRemainingAmount } from "@/lib/employee-purchases";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const employeeId = getEmployeeIdFromAuthToken(cookieStore.get(employeeAuthCookieName)?.value);
  if (!employeeId) return NextResponse.json({ error: "Employee authentication required" }, { status: 401 });
  const { month, valid } = getRequestedMonth(request);
  if (!valid) return NextResponse.json({ error: "Month must use the YYYY-MM format" }, { status: 400 });
  await connectToDatabase();
  await ensureMissingEmployeesAreAbsent();
  const [employee, events, devices] = await Promise.all([
    Employee.findById(employeeId).select("name role employeeId salary totalLeaveAllowance primaryBranchId assignedBranchIds joiningDate").lean<{
      _id: Types.ObjectId;
      name: string;
      role?: string;
      employeeId?: string;
      salary?: number;
      totalLeaveAllowance?: number;
      primaryBranchId?: Types.ObjectId | null;
      assignedBranchIds?: Types.ObjectId[];
      joiningDate?: string;
    } | null>(),
    AttendanceEvent.find({ employeeId }).sort({ occurredAt: -1 }).limit(20).lean(),
    WebAuthnDevice.find({ employeeId })
      .select("status deviceName credentialDeviceType credentialBackedUp createdAt approvedAt")
      .sort({ createdAt: -1 })
      .lean(),
  ]);
  const assignedBranchIds = (employee?.assignedBranchIds || []).map(String);
  const preferredBranchId = employee?.primaryBranchId
    ? String(employee.primaryBranchId)
    : assignedBranchIds[0] || null;
  if (!employee || !preferredBranchId || !Types.ObjectId.isValid(preferredBranchId)) {
    return NextResponse.json({ error: "This employee is not assigned to a store. Contact an administrator." }, { status: 409 });
  }
  const branchFilter: Record<string, unknown> = { enabled: true };
  if (preferredBranchId && Types.ObjectId.isValid(preferredBranchId)) branchFilter._id = preferredBranchId;
  const branch = await AttendanceBranch.findOne(branchFilter)
    .lean<{ _id: Types.ObjectId; name: string; shiftStart: string; shiftEnd: string; timezone: string; weeklyOffDay?: string | null } | null>();
  const attendanceDate = getIndiaAttendanceTime().date;
  const hasJoined = Boolean(employee && (!employee.joiningDate || attendanceDate >= employee.joiningDate));
  const attendanceHistoryMonth = month || attendanceDate.slice(0, 7);
  const attendanceDayStart = new Date(`${attendanceDate}T00:00:00+05:30`);
  const attendanceHistoryDateFilter: Record<string, unknown> = { $regex: `^${attendanceHistoryMonth}` };
  if (employee?.joiningDate) attendanceHistoryDateFilter.$gte = employee.joiningDate;
  const [attendanceHistoryAvailable, latestVerifiedAttendanceEvent] = await Promise.all([
    employee
      ? Employee.countDocuments({ name: employee.name }).then((count) => count === 1)
      : Promise.resolve(false),
    AttendanceEvent.findOne({
      employeeId,
      eventType: { $in: ["check_in", "check_out"] },
      status: "verified",
      occurredAt: { $gte: attendanceDayStart },
      ...(branch ? { branchId: branch._id } : {}),
    }).sort({ occurredAt: -1 }).select("eventType").lean<{ eventType: string } | null>(),
  ]);
  const adminMarkedPresent = attendanceHistoryAvailable && employee
    ? Boolean(await Attendance.exists({
      employeeName: employee.name,
      date: attendanceDate,
      status: "Present",
      ...(branch ? { branchId: branch._id } : {}),
    }))
    : false;
  const attendanceHistory = attendanceHistoryAvailable && employee
    ? await Attendance.find({
      employeeName: employee.name,
      date: attendanceHistoryDateFilter,
    }).sort({ date: -1 }).limit(31).lean()
    : [];
  const [purchaseRecords, completedRuns] = await Promise.all([
    EmployeePurchase.find({ employeeId: employee._id })
      .sort({ purchaseDate: -1, createdAt: -1 })
      .lean<Array<{
        _id: unknown;
        description: string;
        amount: number;
        purchaseDate: string;
        deductionMonth: string;
        status: "Outstanding" | "Cancelled";
      }>>(),
    PayrollRun.find({ status: "Completed" })
      .sort({ month: -1 })
      .select("month employeeCarryForwards employeePurchaseDeductions")
      .lean<Array<{
        month: string;
        employeeCarryForwards?: Array<{ employeeId: unknown; balance: number }>;
        employeePurchaseDeductions?: Array<{ employeePurchaseId: unknown; employeeId: unknown; amount: number }>;
      }>>(),
  ]);
  const employeePurchases = purchaseRecords.map((purchase) => {
    const remainingAmount = purchase.status === "Outstanding"
      ? getEmployeePurchaseRemainingAmount(purchase, completedRuns, "9999-12")
      : 0;
    return {
      _id: String(purchase._id),
      description: purchase.description,
      amount: purchase.amount,
      purchaseDate: purchase.purchaseDate,
      deductionMonth: purchase.deductionMonth,
      remainingAmount,
      status: purchase.status === "Cancelled" ? "Cancelled" : remainingAmount === 0 ? "Deducted" : "Outstanding",
    };
  });
  let salarySummary = null;
  if (attendanceHistoryAvailable && employee) {
    const [monthAttendance, advances, payments, closures] = await Promise.all([
      Attendance.find({ employeeName: employee.name, ...getDatePrefixFilter(attendanceHistoryMonth) })
        .sort({ date: -1, updatedAt: -1, createdAt: -1 })
        .lean<Array<{ date: string; status: string; branchId?: unknown; updatedAt?: Date | string; createdAt?: Date | string }>>(),
      Advance.find({ employeeName: employee.name, ...getDatePrefixFilter(attendanceHistoryMonth) })
        .select("amount")
        .lean<Array<{ amount: number }>>(),
      Payment.find({ employeeName: employee.name, status: "Completed", ...getDatePrefixFilter(attendanceHistoryMonth) })
        .select("amount")
        .lean<Array<{ amount: number }>>(),
      BranchClosure.find({ date: new RegExp(`^${attendanceHistoryMonth}-`) })
        .select("date branchId")
        .lean<Array<{ date: string; branchId: unknown }>>(),
    ]);
    const monthCompletedRuns = completedRuns.filter((run) => run.month <= attendanceHistoryMonth);
    const latestMonthAttendance = latestAttendancePerDate(
      monthAttendance.filter((record) => !employee.joiningDate || record.date >= employee.joiningDate),
    );
    const leaveDays = countDeductibleLeaveDays(
      latestMonthAttendance.map((record) => ({
        ...record,
        branchId: record.branchId ? String(record.branchId) : null,
      })),
      closures.map((closure) => ({ date: closure.date, branchId: String(closure.branchId) })),
      employee.primaryBranchId ? String(employee.primaryBranchId) : preferredBranchId,
      employee.joiningDate,
    );
    const { salaryForMonth, leaveDeduction } = calculateLeaveDeduction(
      employee.salary || 0,
      employee.totalLeaveAllowance || 0,
      leaveDays,
      attendanceHistoryMonth,
      employee.joiningDate,
    );
    const netSalary = Math.max(salaryForMonth - leaveDeduction, 0);
    const totalAdvances = advances.reduce((total, advance) => total + advance.amount, 0);
    const totalPayments = payments.reduce((total, payment) => total + payment.amount, 0);
    const previousRun = monthCompletedRuns.find((run) => run.month < attendanceHistoryMonth);
    const carryForwardIn = previousRun?.employeeCarryForwards?.find(
      (carry) => String(carry.employeeId) === String(employee._id),
    )?.balance || 0;
    const carry = calculateAdvanceCarryForward(netSalary, carryForwardIn, totalAdvances, totalPayments);
    const purchaseDeductedThisMonth = monthCompletedRuns
      .filter((run) => run.month === attendanceHistoryMonth)
      .flatMap((run) => run.employeePurchaseDeductions || [])
      .filter((deduction) => String(deduction.employeeId) === String(employee._id))
      .reduce((total, deduction) => total + deduction.amount, 0);
    const eligiblePurchases = purchaseRecords.filter(
      (purchase) => purchase.status === "Outstanding" && purchase.deductionMonth <= attendanceHistoryMonth,
    );
    const remainingPurchaseBalance = eligiblePurchases.reduce(
      (total, purchase) => total + getEmployeePurchaseRemainingAmount(purchase, monthCompletedRuns, attendanceHistoryMonth),
      0,
    );
    const pendingPurchaseDeduction = Math.min(
      Math.max(carry.remainingSalary - purchaseDeductedThisMonth, 0),
      remainingPurchaseBalance,
    );
    salarySummary = {
      month: attendanceHistoryMonth,
      salary: salaryForMonth,
      leaveDeduction,
      netSalary,
      totalAdvances,
      totalPayments,
      purchaseDeduction: purchaseDeductedThisMonth + pendingPurchaseDeduction,
      purchaseBalance: remainingPurchaseBalance,
      carryForwardDeduction: carry.carryForwardDeduction,
      remainingSalary: Math.max(carry.remainingSalary - purchaseDeductedThisMonth - pendingPurchaseDeduction, 0),
      advanceBalance: carry.advanceBalance,
    };
  }
  const shiftStarted = !branch || hasShiftStarted(branch.shiftStart, branch.shiftEnd, branch.timezone);
  return NextResponse.json({
    employeeId,
    employee,
    branch,
    employeePurchases,
    events,
    webAuthnDevice: devices.find((device) => device.status === "active")
      || devices.find((device) => device.status === "pending_approval")
      || devices[0]
      || null,
    hasWebAuthnDeviceHistory: devices.length > 0,
    hasPendingWebAuthnDevice: devices.some((device) => device.status === "pending_approval"),
    shiftStarted,
    canCheckIn: hasJoined && shiftStarted && !latestVerifiedAttendanceEvent && !adminMarkedPresent,
    canCheckOut: latestVerifiedAttendanceEvent
      ? latestVerifiedAttendanceEvent.eventType === "check_in"
      : adminMarkedPresent,
    attendanceHistoryAvailable,
    salarySummary,
    attendanceHistory: attendanceHistory.map((record) => ({
      ...record,
      status: record.status === "Leave" ? "Absent" : record.status,
    })),
  });
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const employeeId = getEmployeeIdFromAuthToken(cookieStore.get(employeeAuthCookieName)?.value);
  if (!employeeId) {
    return NextResponse.json({ error: "Employee authentication required" }, { status: 401 });
  }
  const originError = requireWebAuthnRequestOrigin(request);
  if (originError) return originError;
  if (isAttendanceCutoffReached()) {
    return NextResponse.json({ error: "Employee attendance closes at 11:59 AM IST. Contact an administrator to update today's attendance." }, { status: 403 });
  }
  try {
    await connectToDatabase();
    await ensureAttendanceIndexes();
    const employee = await Employee.findById(employeeId)
      .select("name phone whatsappOptIn primaryBranchId assignedBranchIds joiningDate")
      .lean<{ name: string; phone?: string; whatsappOptIn?: boolean; primaryBranchId?: Types.ObjectId | null; assignedBranchIds?: Types.ObjectId[]; joiningDate?: string } | null>();
    if (!employee) return NextResponse.json({ error: "Employee record not found" }, { status: 404 });
    const attendanceDate = getIndiaAttendanceTime().date;
    if (employee.joiningDate && attendanceDate < employee.joiningDate) {
      return NextResponse.json({ error: "Attendance is not available before the employee's joining date" }, { status: 403 });
    }
    const body = await request.json();
    const eventType = body.eventType === "check_out" ? "check_out" : "check_in";
    const assignedBranchIds = (employee.assignedBranchIds || []).map(String);
    const assignedBranchId = employee.primaryBranchId
      ? String(employee.primaryBranchId)
      : assignedBranchIds[0] || null;
    if (eventType === "check_in") {
      const branchFilter: Record<string, unknown> = { enabled: true };
      if (assignedBranchId && Types.ObjectId.isValid(assignedBranchId)) branchFilter._id = assignedBranchId;
      const branch = await AttendanceBranch.findOne(branchFilter)
        .select("shiftStart shiftEnd timezone")
        .lean<{ shiftStart: string; shiftEnd: string; timezone: string } | null>();
      if (branch && !hasShiftStarted(branch.shiftStart, branch.shiftEnd, branch.timezone)) {
        return NextResponse.json(
          { error: `Check-in is available starting at ${branch.shiftStart} (${branch.timezone}).` },
          { status: 403 },
        );
      }
    }
    const attendanceDayStart = new Date(`${attendanceDate}T00:00:00+05:30`);
    const [latestVerifiedAttendanceEvent, uniqueEmployeeName] = await Promise.all([
      AttendanceEvent.findOne({
        employeeId,
        eventType: { $in: ["check_in", "check_out"] },
        status: "verified",
        occurredAt: { $gte: attendanceDayStart },
        ...(assignedBranchId && Types.ObjectId.isValid(assignedBranchId) ? { branchId: assignedBranchId } : {}),
      }).sort({ occurredAt: -1 }).select("eventType").lean<{ eventType: string } | null>(),
      Employee.countDocuments({ name: employee.name }).then((count) => count === 1),
    ]);
    const adminMarkedPresent = uniqueEmployeeName && await Attendance.exists({
      employeeName: employee.name,
      date: attendanceDate,
      status: "Present",
      ...(assignedBranchId && Types.ObjectId.isValid(assignedBranchId) ? { branchId: assignedBranchId } : {}),
    });
    if (eventType === "check_in" && (latestVerifiedAttendanceEvent || adminMarkedPresent)) {
      return NextResponse.json({ error: "A verified check-in has already been recorded today." }, { status: 409 });
    }
    if (eventType === "check_out" && (
      latestVerifiedAttendanceEvent
        ? latestVerifiedAttendanceEvent.eventType !== "check_in"
        : !adminMarkedPresent
    )) {
      return NextResponse.json({ error: "A verified check-in is required before checking out." }, { status: 409 });
    }
    const challengeId = typeof body.webauthnChallengeId === "string" ? body.webauthnChallengeId : "";
    const webAuthnResponse = body.webauthnResponse;
    const webAuthnResult = Types.ObjectId.isValid(challengeId) && isAuthenticationResponse(webAuthnResponse)
      ? await verifyDeviceAuthentication(
        employeeId,
        challengeId,
        eventType,
        webAuthnResponse,
        request,
      )
      : { verified: false as const, reason: "Complete passkey verification before submitting attendance." };
    if (!webAuthnResult.verified) {
      await AttendanceVerification.create({
        sessionId: randomUUID(),
        employeeId,
        eventType,
        status: "failed",
        provider: "webauthn",
        faceMatchStatus: "not_run",
        livenessStatus: "not_run",
        webauthnStatus: "failed",
        webauthnReason: webAuthnResult.reason,
        reason: webAuthnResult.reason,
      });
      return NextResponse.json({ error: webAuthnResult.reason }, { status: 422 });
    }
    const webAuthnAudit = {
      webauthnStatus: "verified" as const,
      webauthnDeviceId: webAuthnResult.deviceId,
      webauthnVerifiedAt: webAuthnResult.verifiedAt,
      webauthnReason: "Passkey signature verified",
    };
    const latitude = typeof body.latitude === "number" ? body.latitude : NaN;
    const longitude = typeof body.longitude === "number" ? body.longitude : NaN;
    const accuracyMeters = typeof body.accuracyMeters === "number" ? body.accuracyMeters : null;
    const selfie = typeof body.selfie === "string" ? body.selfie : "";
    const challenge = typeof body.challenge === "string" ? body.challenge : "";
    const selfieDescriptor = Array.isArray(body.selfieDescriptor)
      ? body.selfieDescriptor.map(Number).filter(Number.isFinite)
      : [];
    if (selfieDescriptor.length !== 128) return NextResponse.json({ error: "No usable face was detected in the selfie" }, { status: 400 });
    const selfieMatch = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(selfie);
    if (!selfieMatch) return NextResponse.json({ error: "A fresh selfie capture is required" }, { status: 400 });
    const selfieBuffer = Buffer.from(selfieMatch[2], "base64");
    if (selfieBuffer.length < 10_000 || selfieBuffer.length > 5 * 1024 * 1024) return NextResponse.json({ error: "Selfie image is missing or too large" }, { status: 400 });

    const branchFilter: Record<string, unknown> = { enabled: true };
    if (assignedBranchId && Types.ObjectId.isValid(assignedBranchId)) branchFilter._id = assignedBranchId;
    const branch = await AttendanceBranch.findOne(branchFilter).lean<{
      _id: Types.ObjectId;
      name: string;
      latitude: number | null;
      longitude: number | null;
      radiusMeters: number;
    } | null>();
    if (!branch) return NextResponse.json({ error: "No enabled attendance branch is configured" }, { status: 400 });

    let locationStatus: "verified" | "outside_geofence" | "unavailable" | "inaccurate" | "not_configured";
    let distanceMeters: number | null = null;
    if (branch.latitude === null || branch.longitude === null) {
      locationStatus = "not_configured";
    } else if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      locationStatus = "unavailable";
    } else if (accuracyMeters !== null && accuracyMeters > 100) {
      locationStatus = "inaccurate";
    } else {
      distanceMeters = haversineDistanceMeters(latitude, longitude, branch.latitude, branch.longitude);
      locationStatus = distanceMeters <= branch.radiusMeters ? "verified" : "outside_geofence";
    }

    if (locationStatus !== "verified") {
      const failureReason = locationStatus === "outside_geofence"
        ? `Outside branch geofence (${Math.round(distanceMeters || 0)}m)`
        : `Location ${locationStatus}`;
      const verification = await AttendanceVerification.create({
        sessionId: randomUUID(),
        employeeId,
        eventType,
        status: "failed",
        provider: "backend-gps",
        faceMatchStatus: "not_run",
        livenessStatus: "not_run",
        ...webAuthnAudit,
        reason: failureReason,
      });
      await AttendanceEvent.create({
        employeeId,
        employeeName: employee.name,
        branchId: branch._id,
        eventType,
        status: "failed",
        occurredAt: new Date(),
        latitude: Number.isFinite(latitude) ? latitude : null,
        longitude: Number.isFinite(longitude) ? longitude : null,
        accuracyMeters,
        distanceMeters,
        locationStatus,
        ...webAuthnAudit,
        verificationId: verification._id,
        failureReason,
      });
      return NextResponse.json({ status: "failed", locationStatus, distanceMeters, error: failureReason }, { status: 422 });
    }

    const enrollment = await FaceEnrollment.findOne({ employeeId, status: "active" }).select("+referenceImage referenceImageMimeType +referenceDescriptor").lean<{ referenceImage?: Buffer; referenceImageMimeType?: string; referenceDescriptor?: number[] }>();
    if (!enrollment?.referenceImage || !enrollment.referenceDescriptor || enrollment.referenceDescriptor.length !== 128) {
      const verification = await AttendanceVerification.create({
        sessionId: randomUUID(),
        employeeId,
        eventType,
        status: "manual_review",
        provider: "unconfigured",
        faceMatchStatus: "not_run",
        livenessStatus: "not_run",
        ...webAuthnAudit,
        reason: "Active approved employee reference photo is missing",
      });
      await AttendanceEvent.create({
        employeeId,
        employeeName: employee.name,
        branchId: branch._id,
        eventType,
        status: "manual_review",
        occurredAt: new Date(),
        latitude,
        longitude,
        accuracyMeters,
        distanceMeters,
        locationStatus,
        ...webAuthnAudit,
        verificationId: verification._id,
        failureReason: verification.reason,
      });
      return NextResponse.json({ status: "manual_review", error: verification.reason }, { status: 422 });
    }

    const referenceImage = `data:${enrollment.referenceImageMimeType || "image/jpeg"};base64,${enrollment.referenceImage.toString("base64")}`;
    const verificationSessionId = randomUUID();
    const result = await faceVerificationProvider.verify({
      employeeId,
      eventType,
      sessionId: verificationSessionId,
      selfie,
      challenge,
      referenceImage,
      selfieDescriptor,
      referenceDescriptor: enrollment.referenceDescriptor,
    });
    const verifiedAt = new Date();
    if (result.status === "verified" && isAttendanceCutoffReached(verifiedAt)) {
      return NextResponse.json({ error: "Employee attendance closes at 11:59 AM IST. Contact an administrator to update today's attendance." }, { status: 403 });
    }
    if (result.status === "verified" && eventType === "check_in") {
      const existingCheckIn = await AttendanceEvent.exists({
        employeeId,
        eventType: "check_in",
        status: "verified",
        occurredAt: { $gte: attendanceDayStart },
        ...(assignedBranchId && Types.ObjectId.isValid(assignedBranchId) ? { branchId: assignedBranchId } : {}),
      });
      if (existingCheckIn) {
        return NextResponse.json({ error: "A verified check-in has already been recorded today." }, { status: 409 });
      }
    }
    const verification = await AttendanceVerification.create({
      sessionId: verificationSessionId,
      employeeId,
      eventType,
      status: result.status,
      provider: result.provider,
      faceMatchStatus: result.faceMatchStatus,
      livenessStatus: result.livenessStatus,
      ...webAuthnAudit,
      challenge,
      reason: result.reason,
    });
    await AttendanceEvent.create({
      employeeId,
      employeeName: employee.name,
      branchId: branch._id,
      eventType,
      status: result.status,
      occurredAt: verifiedAt,
      latitude,
      longitude,
      accuracyMeters,
      distanceMeters,
      locationStatus,
      webauthnStatus: webAuthnAudit.webauthnStatus,
      webauthnDeviceId: webAuthnAudit.webauthnDeviceId,
      webauthnVerifiedAt: webAuthnAudit.webauthnVerifiedAt,
      verificationId: verification._id,
      failureReason: result.reason,
    });
    if (result.status !== "verified") return NextResponse.json({ status: result.status, reason: result.reason }, { status: 422 });
    let whatsappStatus: Awaited<ReturnType<typeof sendVerifiedAttendanceWhatsapp>> = { status: "skipped", reason: "not_configured" };
    let whatsappLink: string | undefined;
    let attendanceRecord: { date: string; status: string; note?: string } | null = null;
    if (eventType === "check_in") {
      const checkedInAt = verifiedAt;
      const checkedInTime = checkedInAt.toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
      });

      let savedAttendance;
      try {
        savedAttendance = await Attendance.findOneAndUpdate(
          {
            employeeName: employee.name,
            date: attendanceDate,
            ...(branch._id ? { branchId: branch._id } : {}),
            status: { $nin: ["Absent", "Half day"] },
          },
          {
            $set: {
              status: "Present",
              branchId: branch._id,
              branchName: branch.name,
              note: `GPS and face verified check-in at ${checkedInTime} IST`,
            },
          },
          { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
        );
      } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
        savedAttendance = await Attendance.findOne({
          employeeName: employee.name,
          date: attendanceDate,
          ...(branch._id ? { branchId: branch._id } : {}),
        });
      }
      if (!savedAttendance) throw new Error("Attendance record could not be loaded after check-in");
      attendanceRecord = {
        date: savedAttendance.date,
        status: savedAttendance.status,
        note: savedAttendance.note,
      };

      if (employee) {
        whatsappStatus = await sendVerifiedAttendanceWhatsapp({
          employeeName: employee.name,
          phone: employee.phone,
          whatsappOptIn: employee.whatsappOptIn === true,
          eventType,
          occurredAt: checkedInAt,
          attendanceStatus: attendanceRecord.status === "Present" ? "Present" : attendanceRecord.status === "Half day" ? "Half day" : "Absent",
        });
        if (whatsappStatus.status === "skipped" && whatsappStatus.reason === "not_configured" && employee.whatsappOptIn === true) {
          const digits = (employee.phone || "").replace(/\D/g, "");
          if (digits) {
            const to = digits.length === 10 ? `91${digits}` : digits;
            const time = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
            const message = `Jain Sales Corporation\n\nDear ${employee.name},\n\nYour Check-in was successfully verified at ${time}.\n\nStatus: ${attendanceRecord.status.toUpperCase()}\n\nRegards,\nJain Sales Corporation`;
            whatsappLink = `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
          }
        }
      }
    }
    return NextResponse.json({
      status: "verified",
      distanceMeters,
      verificationId: verification._id,
      whatsapp: whatsappStatus,
      whatsappLink,
      attendanceRecord,
    });
  } catch (error) {
    console.error("Failed to record attendance", error);
    return NextResponse.json({ error: "Unable to record attendance" }, { status: 500 });
  }
}
