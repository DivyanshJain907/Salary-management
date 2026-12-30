"use client";

import { Camera, ChevronLeft, ChevronRight, Loader2, LogOut, MapPin } from "lucide-react";
import NextImage from "next/image";
import { useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { getFaceDescriptor, getFaceProcessingError } from "@/lib/browser-face";
import { getIndiaAttendanceTime, isAttendanceCutoffReached } from "@/lib/attendance-time";

type CaptureState = "idle" | "requesting" | "ready" | "failed";
type AttendanceHistoryRecord = { date: string; status: string; note?: string };
type SalarySummary = {
  month: string;
  salary: number;
  leaveDeduction: number;
  netSalary: number;
  totalAdvances: number;
  totalPayments: number;
  purchaseDeduction: number;
  purchaseBalance: number;
  carryForwardDeduction: number;
  remainingSalary: number;
  advanceBalance: number;
};
type EmployeePurchaseHistoryRecord = {
  _id: string;
  description: string;
  amount: number;
  purchaseDate: string;
  deductionMonth: string;
  remainingAmount: number;
  status: "Outstanding" | "Deducted" | "Cancelled";
};
type ShiftSchedule = { name: string; shiftStart: string; shiftEnd: string; timezone: string; weeklyOffDay: string | null };
type WebAuthnDeviceInfo = {
  status: "active" | "pending_approval" | "rejected" | "revoked" | "replaced";
  deviceName: string;
};

function formatShiftTime(time: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function getSalarySummaryItems(summary: SalarySummary): Array<[string, number]> {
  const items: Array<[string, number]> = [
    ["Monthly salary", summary.salary],
    ["Leave deduction", summary.leaveDeduction],
    ["After leave deduction", summary.netSalary],
    ["Advances this month", summary.totalAdvances],
    ["Payments received", summary.totalPayments],
    ["Employee purchases", summary.purchaseDeduction],
    ["Salary left", summary.remainingSalary],
    ["Prior balance adjustment", summary.carryForwardDeduction],
  ];
  if (summary.purchaseBalance > 0) {
    items.push(["Purchase balance carried forward", summary.purchaseBalance]);
  }
  if (summary.advanceBalance > 0) {
    items.push(["Outstanding advance balance", summary.advanceBalance]);
  }
  return items;
}

export default function EmployeeAttendancePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [locationState, setLocationState] = useState<CaptureState>("idle");
  const [cameraState, setCameraState] = useState<CaptureState>("idle");
  const [locationMessage, setLocationMessage] = useState("Location permission is required.");
  const [cameraMessage, setCameraMessage] = useState("Camera permission is required.");
  const [employeeMessage, setEmployeeMessage] = useState("Sign in with the employee ID and password provided by your administrator.");
  const [employeeName, setEmployeeName] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [loginEmployeeId, setLoginEmployeeId] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [selfie, setSelfie] = useState("");
  const [challenge, setChallenge] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [attendanceMessage, setAttendanceMessage] = useState("");
  const [whatsappLink, setWhatsappLink] = useState("");
  const [selfieDescriptor, setSelfieDescriptor] = useState<number[]>([]);
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceHistoryRecord[]>([]);
  const [attendanceHistoryAvailable, setAttendanceHistoryAvailable] = useState(true);
  const [salarySummary, setSalarySummary] = useState<SalarySummary | null>(null);
  const [employeePurchases, setEmployeePurchases] = useState<EmployeePurchaseHistoryRecord[]>([]);
  const [showSalaryDetails, setShowSalaryDetails] = useState(false);
  const [selectedAttendanceMonth, setSelectedAttendanceMonth] = useState(() => getIndiaAttendanceTime().date.slice(0, 7));
  const [canCheckIn, setCanCheckIn] = useState(false);
  const [canCheckOut, setCanCheckOut] = useState(false);
  const [shiftSchedule, setShiftSchedule] = useState<ShiftSchedule | null>(null);
  const [shiftStarted, setShiftStarted] = useState(false);
  const [cutoffReached, setCutoffReached] = useState(false);
  const [webAuthnDevice, setWebAuthnDevice] = useState<WebAuthnDeviceInfo | null>(null);
  const [hasWebAuthnDeviceHistory, setHasWebAuthnDeviceHistory] = useState(false);
  const [hasPendingWebAuthnDevice, setHasPendingWebAuthnDevice] = useState(false);
  const [registeringDevice, setRegisteringDevice] = useState(false);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (cameraState !== "ready" || !videoRef.current || !streamRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    void video.play().catch(() => {
      setCameraMessage("Camera stream started, but playback was blocked. Tap the preview or the Allow button again.");
    });
  }, [cameraState]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetch("/api/attendance/employee")
        .then(async (response) => {
          if (!response.ok) return;
          const result = await response.json();
          setAuthenticated(true);
          setEmployeeName(result.employee?.name || "");
          setAttendanceHistory(Array.isArray(result.attendanceHistory) ? result.attendanceHistory : []);
          setAttendanceHistoryAvailable(result.attendanceHistoryAvailable !== false);
          setSalarySummary(result.salarySummary || null);
          setEmployeePurchases(Array.isArray(result.employeePurchases) ? result.employeePurchases : []);
          setCanCheckIn(result.canCheckIn !== false);
          setCanCheckOut(result.canCheckOut === true);
          setShiftSchedule(result.branch ? {
            name: result.branch.name,
            shiftStart: result.branch.shiftStart,
            shiftEnd: result.branch.shiftEnd,
            timezone: result.branch.timezone,
            weeklyOffDay: result.branch.weeklyOffDay || null,
          } : null);
          setShiftStarted(result.shiftStarted === true);
          setCutoffReached(isAttendanceCutoffReached());
          setWebAuthnDevice(result.webAuthnDevice || null);
          setHasWebAuthnDeviceHistory(result.hasWebAuthnDeviceHistory === true);
          setHasPendingWebAuthnDevice(result.hasPendingWebAuthnDevice === true);
        })
        .catch(() => undefined);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let displayedDate = getIndiaAttendanceTime().date;
    let refreshedAfterCutoffDate = "";
    let lastStatusRefresh = Date.now();
    let refreshing = false;
    const refreshAttendanceStatus = async () => {
      const { date, hour, minute } = getIndiaAttendanceTime();
      const cutoffReached = hour > 11 || (hour === 11 && minute >= 59);
      const dayChanged = date !== displayedDate;
      const cutoffRefreshDue = cutoffReached && refreshedAfterCutoffDate !== date;
      const periodicRefreshDue = Date.now() - lastStatusRefresh >= 30_000;
      if ((!dayChanged && !cutoffRefreshDue && !periodicRefreshDue) || refreshing) return;
      refreshing = true;
      try {
        const response = await fetch(`/api/attendance/employee?month=${encodeURIComponent(selectedAttendanceMonth)}`);
        if (!response.ok) throw new Error("Unable to refresh today's attendance status");
        const result = await response.json();
        setAttendanceHistory(Array.isArray(result.attendanceHistory) ? result.attendanceHistory : []);
        setAttendanceHistoryAvailable(result.attendanceHistoryAvailable !== false);
        setSalarySummary(result.salarySummary || null);
        setEmployeePurchases(Array.isArray(result.employeePurchases) ? result.employeePurchases : []);
        setCanCheckIn(result.canCheckIn !== false);
        setCanCheckOut(result.canCheckOut === true);
        setShiftSchedule(result.branch ? {
          name: result.branch.name,
          shiftStart: result.branch.shiftStart,
          shiftEnd: result.branch.shiftEnd,
          timezone: result.branch.timezone,
          weeklyOffDay: result.branch.weeklyOffDay || null,
        } : null);
        setShiftStarted(result.shiftStarted === true);
        setWebAuthnDevice(result.webAuthnDevice || null);
        setHasWebAuthnDeviceHistory(result.hasWebAuthnDeviceHistory === true);
        setHasPendingWebAuthnDevice(result.hasPendingWebAuthnDevice === true);
        displayedDate = date;
        lastStatusRefresh = Date.now();
        if (cutoffReached) refreshedAfterCutoffDate = date;
      } finally {
        refreshing = false;
      }
    };
    const timer = window.setInterval(() => {
      setCutoffReached(isAttendanceCutoffReached());
      void refreshAttendanceStatus().catch(() => setEmployeeMessage("Unable to refresh today's attendance status."));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authenticated, selectedAttendanceMonth]);

  useEffect(() => {
    if (!authenticated) return;
    let current = true;
    fetch(`/api/attendance/employee?month=${encodeURIComponent(selectedAttendanceMonth)}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load attendance history");
        if (current) {
          setAttendanceHistory(Array.isArray(result.attendanceHistory) ? result.attendanceHistory : []);
          setSalarySummary(result.salarySummary || null);
          setEmployeePurchases(Array.isArray(result.employeePurchases) ? result.employeePurchases : []);
        }
      })
      .catch((error) => {
        if (current) setEmployeeMessage(error instanceof Error ? error.message : "Unable to load attendance history");
      });
    return () => { current = false; };
  }, [authenticated, selectedAttendanceMonth]);

  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginLoading(true);
    setEmployeeMessage("");
    try {
      const response = await fetch("/api/auth/employee/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: loginEmployeeId, password: loginPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to sign in");
      setAuthenticated(true);
      setEmployeeName(result.name);
      setLoginPassword("");
      try {
        const profileResponse = await fetch(`/api/attendance/employee?month=${encodeURIComponent(selectedAttendanceMonth)}`);
        if (!profileResponse.ok) throw new Error("Unable to load attendance history");
        const profile = await profileResponse.json();
        setAttendanceHistory(Array.isArray(profile.attendanceHistory) ? profile.attendanceHistory : []);
        setAttendanceHistoryAvailable(profile.attendanceHistoryAvailable !== false);
        setSalarySummary(profile.salarySummary || null);
        setEmployeePurchases(Array.isArray(profile.employeePurchases) ? profile.employeePurchases : []);
        setCanCheckIn(profile.canCheckIn !== false);
        setCanCheckOut(profile.canCheckOut === true);
        setShiftSchedule(profile.branch ? {
          name: profile.branch.name,
          shiftStart: profile.branch.shiftStart,
          shiftEnd: profile.branch.shiftEnd,
          timezone: profile.branch.timezone,
          weeklyOffDay: profile.branch.weeklyOffDay || null,
        } : null);
        setShiftStarted(profile.shiftStarted === true);
        setCutoffReached(isAttendanceCutoffReached());
        setWebAuthnDevice(profile.webAuthnDevice || null);
        setHasWebAuthnDeviceHistory(profile.hasWebAuthnDeviceHistory === true);
        setHasPendingWebAuthnDevice(profile.hasPendingWebAuthnDevice === true);
      } catch {
        setSalarySummary(null);
        setEmployeePurchases([]);
        setEmployeeMessage("Signed in, but attendance history could not be loaded.");
      }
    } catch (error) {
      setEmployeeMessage(error instanceof Error ? error.message : "Unable to sign in");
    } finally {
      setLoginLoading(false);
    }
  };

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setLocationState("failed");
      setLocationMessage("This browser does not support location services.");
      return;
    }
    setLocationState("requesting");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocationState("ready");
        setLocationMessage(`Location ready (accuracy ${Math.round(position.coords.accuracy)}m).`);
      },
      () => {
        setLocationState("failed");
        setLocationMessage("Location permission was denied or unavailable.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  };

  const requestCamera = async () => {
    if (!window.isSecureContext) {
      setCameraState("failed");
      setCameraMessage("Camera access requires HTTPS. Open this page on HTTPS or localhost.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState("failed");
      setCameraMessage("This browser or device does not support camera access.");
      return;
    }
    setCameraState("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        setCameraState("idle");
        setCameraMessage("Camera stopped unexpectedly. Allow camera access again.");
      });
      setCameraState("ready");
      setCameraMessage("Camera ready. A fresh capture will be required.");
    } catch {
      setCameraState("failed");
      setCameraMessage("Camera permission was denied or unavailable.");
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState("idle");
    setCameraMessage("Camera permission is required.");
  };

  const retakeSelfie = () => {
    setSelfie("");
    setSelfieDescriptor([]);
    setChallenge("");
    setAttendanceMessage("Camera is live. Capture a fresh selfie.");
  };

  const captureSelfie = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setAttendanceMessage("Camera preview is not ready yet. Wait for the live image, then capture again.");
      return;
    }
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 720;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const direction = Math.random() > 0.5 ? "turn head left" : "turn head right";
    setChallenge(direction);
    const imageData = canvas.toDataURL("image/jpeg", 0.85);
    setSelfie(imageData);
    setAttendanceMessage("Processing the fresh selfie...");
    void (async () => {
      try {
        const image = document.createElement("img");
        image.src = imageData;
        await image.decode();
        const descriptor = await getFaceDescriptor(image);
        if (!descriptor) {
          setSelfieDescriptor([]);
          setAttendanceMessage("No clear face was detected. Re-capture in better lighting.");
          return;
        }
        setSelfieDescriptor(descriptor);
        setAttendanceMessage("Fresh selfie captured. Face detected.");
      } catch (error) {
        setSelfieDescriptor([]);
        setAttendanceMessage(`Face processing failed: ${getFaceProcessingError(error)}. Check your connection and try again.`);
      }
    })();
  };

  const submitAttendance = async (eventType: "check_in" | "check_out") => {
    if (!selfie) {
      setAttendanceMessage("Capture a fresh selfie before submitting.");
      return;
    }
    if (!browserSupportsWebAuthn()) {
      setAttendanceMessage("This browser does not support passkey verification. Use a current Android or iPhone browser.");
      return;
    }
    if (webAuthnDevice?.status !== "active") {
      setAttendanceMessage("Register an approved passkey on this device before marking attendance.");
      return;
    }
    setSubmitting(true);
    setAttendanceMessage("Checking GPS and preparing passkey verification...");
    try {
      if (!(await platformAuthenticatorIsAvailable())) {
        throw new Error("No compatible passkey authenticator is available on this device.");
      }
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 });
      });
      const optionsResponse = await fetch("/api/attendance/webauthn/authentication-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType }),
      });
      const optionsResult = await optionsResponse.json();
      if (!optionsResponse.ok) throw new Error(optionsResult.error || "Unable to start passkey verification.");
      const webauthnResponse = await startAuthentication({ optionsJSON: optionsResult.options });
      const response = await fetch("/api/attendance/employee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
          selfie,
          challenge,
          selfieDescriptor,
          webauthnChallengeId: optionsResult.challengeId,
          webauthnResponse,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.reason || "Attendance could not be recorded");
      if (eventType === "check_in" && result.attendanceRecord?.date && result.attendanceRecord?.status) {
        const record: AttendanceHistoryRecord = {
          date: result.attendanceRecord.date,
          status: result.attendanceRecord.status === "Leave" ? "Absent" : result.attendanceRecord.status,
          note: result.attendanceRecord.note,
        };
        if (selectedAttendanceMonth === record.date.slice(0, 7)) {
          setAttendanceHistory((current) => [record, ...current.filter((item) => item.date !== record.date)]);
        }
      }
      if (eventType === "check_in") setCanCheckIn(false);
      setCanCheckOut(eventType === "check_in");
      setWhatsappLink(typeof result.whatsappLink === "string" ? result.whatsappLink : "");
      const whatsappMessage =
        result.whatsapp?.status === "sent"
          ? " WhatsApp confirmation sent."
          : result.whatsapp?.status === "failed"
            ? " WhatsApp confirmation could not be sent."
            : result.whatsapp?.reason === "not_configured"
              ? " WhatsApp confirmation is not configured."
              : result.whatsapp?.reason === "opt_out"
                ? " WhatsApp confirmation is disabled for this employee."
                : result.whatsapp?.reason === "phone_missing"
                  ? " WhatsApp confirmation could not be sent because the employee phone is missing."
                  : "";
      const autoAbsentMessage = result.attendanceRecord?.status === "Absent"
        && result.attendanceRecord?.note?.startsWith("Automatically marked absent at 11:59")
        ? " Today's attendance remains Absent because the 11:59 AM IST cutoff passed."
        : "";
      setAttendanceMessage(`${eventType === "check_in" ? "Check-in" : "Check-out"} verified.${autoAbsentMessage}${whatsappMessage}`);
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === "NotAllowedError";
      setAttendanceMessage(cancelled
        ? "Passkey verification was cancelled or timed out. Try again."
        : error instanceof Error ? error.message : "Attendance could not be recorded");
    } finally {
      setSubmitting(false);
    }
  };

  const registerDevice = async () => {
    if (!browserSupportsWebAuthn()) {
      setAttendanceMessage("This browser does not support passkeys. Use a current Android or iPhone browser.");
      return;
    }
    setRegisteringDevice(true);
    setAttendanceMessage("Preparing passkey registration...");
    try {
      if (!(await platformAuthenticatorIsAvailable())) {
        throw new Error("No compatible passkey authenticator is available on this device.");
      }
      const optionsResponse = await fetch("/api/attendance/webauthn/registration-options", { method: "POST" });
      const optionsResult = await optionsResponse.json();
      if (!optionsResponse.ok) throw new Error(optionsResult.error || "Unable to start passkey registration.");
      const credential = await startRegistration({ optionsJSON: optionsResult.options });
      const deviceName = /iPhone/i.test(navigator.userAgent)
        ? "iPhone"
        : /iPad/i.test(navigator.userAgent)
          ? "iPad"
          : /Android/i.test(navigator.userAgent)
            ? "Android device"
            : "Employee device";
      const response = await fetch("/api/attendance/webauthn/registration-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: optionsResult.challengeId, response: credential, deviceName }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Passkey registration failed.");
      if (result.status === "active") {
        setWebAuthnDevice({
          status: result.status,
          deviceName: result.deviceName,
        });
      }
      setHasPendingWebAuthnDevice(result.status === "pending_approval");
      setHasWebAuthnDeviceHistory(true);
      setAttendanceMessage(result.message);
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === "NotAllowedError";
      setAttendanceMessage(cancelled
        ? "Passkey registration was cancelled or timed out. Try again on the device you want to register."
        : error instanceof Error ? error.message : "Passkey registration failed.");
    } finally {
      setRegisteringDevice(false);
    }
  };

  const requestReplacementDevice = async () => {
    const confirmed = window.confirm(
      "Request admin approval to register this new device? You may need to wait for approval before using it for attendance.",
    );
    if (confirmed) await registerDevice();
  };

  const handleLostPhone = async () => {
    if (hasPendingWebAuthnDevice) {
      setAttendanceMessage("Your replacement-device request is waiting for admin approval.");
      return;
    }
    if (hasWebAuthnDeviceHistory) {
      await requestReplacementDevice();
      return;
    }
    await registerDevice();
  };

  const logout = async () => {
    await fetch("/api/auth/employee/logout", { method: "POST" });
    setAuthenticated(false);
    setEmployeeName("");
    setCanCheckIn(false);
    setCanCheckOut(false);
    setShiftSchedule(null);
    setSalarySummary(null);
    setEmployeePurchases([]);
    setShowSalaryDetails(false);
    setShiftStarted(false);
    setEmployeeMessage("Signed out. Sign in again when you are ready.");
  };

  const currentAttendanceDate = getIndiaAttendanceTime().date;
  const [calendarYearText, calendarMonthText] = selectedAttendanceMonth.split("-");
  const calendarYear = Number(calendarYearText);
  const calendarMonthIndex = Number(calendarMonthText) - 1;
  const calendarMonthStart = new Date(Date.UTC(calendarYear, calendarMonthIndex, 1));
  const calendarWeekdayOffset = calendarMonthStart.getUTCDay();
  const calendarDaysInMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + 1, 0)).getUTCDate();
  const attendanceByDate = new Map(attendanceHistory.map((record) => [record.date, record]));
  const currentAttendanceMonth = currentAttendanceDate.slice(0, 7);
  const selectedMonthDate = new Date(Date.UTC(calendarYear, calendarMonthIndex, 1));
  const canGoToNextMonth = selectedAttendanceMonth < currentAttendanceMonth;
  const changeAttendanceMonth = (amount: number) => {
    const nextMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + amount, 1));
    setSelectedAttendanceMonth(`${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  return (
    <main className="min-h-[100dvh] bg-slate-50 px-3 py-4 text-slate-900 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-lg">
        <div className="mb-6">
          <p className="text-sm font-medium text-blue-700">Jain Sales Corporation</p>
          <h1 className="mt-1 text-2xl font-semibold">Attendance</h1>
          <p className="mt-1 text-sm text-slate-500">
            {shiftSchedule
              ? `${shiftSchedule.name} · Shift: ${formatShiftTime(shiftSchedule.shiftStart)} - ${formatShiftTime(shiftSchedule.shiftEnd)} · ${shiftSchedule.timezone}`
              : authenticated ? "Shift schedule unavailable" : "Sign in to view your shift schedule"}
            {employeeName ? ` · ${employeeName}` : ""}
          </p>
        </div>

        {!authenticated ? <form onSubmit={login} className="mb-4 rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Employee sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use the existing employee ID and password provided by your administrator.</p>
          <label className="mt-4 block text-sm font-medium">Employee ID<input required value={loginEmployeeId} onChange={(event) => setLoginEmployeeId(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal outline-none focus:border-blue-500" placeholder="ID shown in the admin Employee dropdown" /><span className="mt-1 block text-xs font-normal text-slate-500">This is the Employee ID shown beside the employee name, not the employee&apos;s phone or name.</span></label>
          <label className="mt-3 block text-sm font-medium">Password<input required type="password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal outline-none focus:border-blue-500" /></label>
          {employeeMessage && <p className="mt-3 text-sm text-rose-600">{employeeMessage}</p>}
          <button disabled={loginLoading} className="mt-4 w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{loginLoading ? "Signing in..." : "Sign in"}</button>
        </form> : <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="min-w-32 flex-1"><strong>Signed in.</strong><p className="mt-1">{employeeName || "Employee account"}</p>{employeeMessage && <p className="mt-1 text-amber-800">{employeeMessage}</p>}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void handleLostPhone()} disabled={registeringDevice || hasPendingWebAuthnDevice} className="rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 disabled:cursor-not-allowed disabled:opacity-60">{hasPendingWebAuthnDevice ? "Request pending" : registeringDevice ? "Setting up..." : "Lost phone?"}</button>
            <button type="button" onClick={() => setShowSalaryDetails((shown) => !shown)} aria-expanded={showSalaryDetails} className="rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800">{showSalaryDetails ? "Hide salary" : "Salary detail"}</button>
            <button onClick={logout} className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1.5 text-xs font-medium text-emerald-800"><LogOut size={14} />Sign out</button>
          </div>
        </div>}

        {authenticated && showSalaryDetails && <section className="mb-4 rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Salary summary · {new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(selectedMonthDate)}</h2>
          {salarySummary?.month === selectedAttendanceMonth
            ? <>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {getSalarySummaryItems(salarySummary).map(([label, amount]) => (
                  <div key={label} className={`rounded-lg border p-3 ${label === "Salary left" ? "border-blue-200 bg-blue-50" : "bg-slate-50"}`}>
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{formatCurrency(amount)}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">Salary left is the month&apos;s salary after leave deductions, advances, payments, and any prior balance adjustment.</p>
            </>
            : !attendanceHistoryAvailable
              ? <p className="mt-2 text-sm text-amber-700">Salary summary is unavailable because this employee name is shared by multiple accounts. Ask an administrator to review the employee records.</p>
              : <p className="mt-2 text-sm text-slate-500">Loading salary summary...</p>}
        </section>}

        {authenticated && employeePurchases.length > 0 && <section className="mb-4 rounded-xl border bg-white p-5 shadow-sm">
          <h2 className="font-semibold">My purchases</h2>
          <p className="mt-1 text-sm text-slate-500">Purchases recorded by the administrator and their salary deduction status.</p>
          <div className="mt-3 space-y-3">
            {employeePurchases.map((purchase) => (
              <article key={purchase._id} className="rounded-lg border bg-slate-50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{purchase.description}</h3>
                    <p className="mt-1 text-xs text-slate-500">Purchase date: {purchase.purchaseDate} · Salary month: {purchase.deductionMonth}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${purchase.status === "Outstanding" ? "bg-amber-100 text-amber-800" : purchase.status === "Deducted" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>{purchase.status}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div><p className="text-xs text-slate-500">Purchase amount</p><p className="mt-1 font-semibold">{formatCurrency(purchase.amount)}</p></div>
                  <div><p className="text-xs text-slate-500">Outstanding</p><p className="mt-1 font-semibold">{formatCurrency(purchase.remainingAmount)}</p></div>
                </div>
              </article>
            ))}
          </div>
        </section>}

        <section className={`rounded-xl border bg-white p-5 shadow-sm ${authenticated ? "" : "pointer-events-none opacity-50"}`}>
          <h2 className="font-semibold">Today&apos;s verification</h2>
          <div className="mt-4 grid gap-3">
            <div className={`flex items-center gap-3 rounded-lg border p-3 text-sm ${locationState === "ready" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : locationState === "failed" ? "border-rose-200 bg-rose-50 text-rose-800" : "bg-slate-50 text-slate-600"}`}>
              <MapPin size={18} /> <span className="flex-1">{locationMessage}</span>
              <button onClick={requestLocation} disabled={locationState === "requesting"} className="rounded-md border bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-60">{locationState === "requesting" ? <Loader2 className="animate-spin" size={15} /> : "Allow"}</button>
            </div>

            <div className={`rounded-lg border p-3 text-sm ${cameraState === "ready" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : cameraState === "failed" ? "border-rose-200 bg-rose-50 text-rose-800" : "bg-slate-50 text-slate-600"}`}>
              <div className="flex items-center gap-3"><Camera size={18} /> <span className="flex-1">{cameraMessage}</span><button onClick={cameraState === "ready" ? stopCamera : requestCamera} disabled={cameraState === "requesting"} className="rounded-md border bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-60">{cameraState === "requesting" ? <Loader2 className="animate-spin" size={15} /> : cameraState === "ready" ? "Stop" : "Allow"}</button></div>
              {cameraState === "ready" && <div className="mt-4 overflow-hidden rounded-lg bg-slate-900">
                {selfie ? <NextImage src={selfie} alt="Captured employee selfie" width={720} height={540} unoptimized className="aspect-[4/3] w-full object-cover" /> : <video ref={videoRef} autoPlay muted playsInline onLoadedMetadata={(event) => void event.currentTarget.play().catch(() => undefined)} className="aspect-[4/3] w-full object-cover" />}
                <canvas ref={canvasRef} className="hidden" />
                {selfie
                  ? <button onClick={retakeSelfie} className="mt-3 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">Retake selfie</button>
                  : <button onClick={captureSelfie} className="mt-3 w-full rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white">Capture fresh selfie</button>}
              </div>}
            </div>
          </div>

          {attendanceMessage && <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">{attendanceMessage}</div>}
          {whatsappLink && <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="mt-3 flex min-h-11 items-center justify-center rounded-lg border border-emerald-600 px-4 py-3 text-sm font-semibold text-emerald-700">Open WhatsApp confirmation</a>}
          <div className="mt-4 grid grid-cols-2 gap-3">
            {!cutoffReached && shiftStarted && canCheckIn && <button onClick={() => submitAttendance("check_in")} disabled={!authenticated || !selfie || selfieDescriptor.length !== 128 || webAuthnDevice?.status !== "active" || submitting} className="rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{submitting ? "Submitting..." : "Check in"}</button>}
            {!cutoffReached && canCheckOut && <button onClick={() => submitAttendance("check_out")} disabled={!authenticated || !selfie || selfieDescriptor.length !== 128 || webAuthnDevice?.status !== "active" || submitting} className="rounded-lg border border-blue-600 px-4 py-3 text-sm font-semibold text-blue-700 disabled:opacity-50">Check out</button>}
          </div>
          {authenticated && !cutoffReached && !shiftStarted && <p className="mt-3 text-center text-sm text-slate-500">
            Check-in opens at {shiftSchedule ? `${formatShiftTime(shiftSchedule.shiftStart)} (${shiftSchedule.timezone})` : "your shift start"}.
          </p>}
          {!cutoffReached && shiftStarted && !canCheckIn && !canCheckOut && <p className="mt-3 text-center text-sm text-slate-500">Today&apos;s attendance check-in is complete.</p>}
          {cutoffReached && <p className="mt-3 text-center text-sm text-slate-500">Attendance closes at 11:59 AM IST. Contact an administrator for corrections.</p>}
        </section>
        {authenticated && <section className="mt-4 rounded-xl border bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">My attendance</h2>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => changeAttendanceMonth(-1)} aria-label="View previous month" className="rounded-md border p-1.5 text-slate-600 hover:bg-slate-50"><ChevronLeft size={17} /></button>
              <span className="min-w-28 text-center text-sm font-medium text-slate-500">{new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(selectedMonthDate)}</span>
              <button type="button" onClick={() => changeAttendanceMonth(1)} aria-label="View next month" disabled={!canGoToNextMonth} className="rounded-md border p-1.5 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight size={17} /></button>
            </div>
          </div>
          {!attendanceHistoryAvailable
            ? <p className="mt-3 text-sm text-slate-500">Attendance history is unavailable because this employee name is shared by multiple accounts. Ask an administrator to review the employee records.</p>
            : <>
              <div className="mt-4 grid grid-cols-7 gap-1.5 text-center sm:gap-2">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((weekday) => <div key={weekday} className="pb-1 text-xs font-semibold text-slate-500">{weekday}</div>)}
                {Array.from({ length: calendarWeekdayOffset }, (_, index) => <div key={`empty-${index}`} aria-hidden="true" />)}
                {Array.from({ length: calendarDaysInMonth }, (_, index) => {
                  const day = index + 1;
                  const date = `${calendarYearText}-${calendarMonthText}-${String(day).padStart(2, "0")}`;
                  const record = attendanceByDate.get(date);
                  const isToday = date === currentAttendanceDate;
                  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
                  const weekdayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weekday];
                  const isStoreClosed = shiftSchedule?.weeklyOffDay === weekdayName;
                  const present = record?.status === "Present";
                  const halfDay = record?.status === "Half day";
                  return <div
                    key={date}
                    aria-label={`${date}: ${record?.status || (isStoreClosed ? "Store closed" : "No record")}`}
                    title={record?.note || (isStoreClosed ? "Store closed" : undefined)}
                    className={`flex min-h-20 min-w-0 flex-col items-center rounded-lg border p-1 text-center sm:min-h-24 sm:p-2 ${
                      present
                        ? "border-emerald-200 bg-emerald-50"
                        : halfDay
                          ? "border-sky-200 bg-sky-50"
                        : record
                          ? "border-rose-200 bg-rose-50"
                          : isStoreClosed
                            ? "border-amber-200 bg-amber-50"
                          : "border-slate-100 bg-slate-50"
                    } ${isToday ? "ring-2 ring-blue-500 ring-offset-1" : ""}`}
                  >
                    <span className={`text-xs font-semibold ${isToday ? "text-blue-700" : "text-slate-700"}`}>{day}</span>
                    {record
                      ? <span className={`mt-1 text-[10px] font-semibold leading-tight sm:text-xs ${present ? "text-emerald-800" : halfDay ? "text-sky-800" : "text-rose-800"}`}>{record.status}</span>
                      : isStoreClosed
                        ? <span className="mt-1 text-[10px] font-semibold leading-tight text-amber-800 sm:text-xs">Store closed</span>
                        : <span className="mt-1 text-[10px] text-slate-300">—</span>}
                    {record && isStoreClosed && <span className="mt-1 text-[9px] font-medium text-amber-800">Store closed</span>}
                    {record?.note && <span className="mt-1 w-full truncate text-[9px] leading-tight text-slate-500">{record.note}</span>}
                  </div>;
                })}
              </div>
              {attendanceHistory.length === 0 && <p className="mt-3 text-center text-sm text-slate-500">No attendance records for this month yet.</p>}
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t pt-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-200" />Present</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-200" />Half day</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose-200" />Absent</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-200" />Store closed</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" />No record</span>
              </div>
            </>}
        </section>}
      </div>
    </main>
  );
}
