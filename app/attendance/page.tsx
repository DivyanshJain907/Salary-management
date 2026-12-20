"use client";

import { AlertTriangle, ArrowLeft, CheckCircle2, KeyRound, MapPin, Navigation, Pencil, RefreshCw, Save, ShieldCheck, Smartphone, Upload } from "lucide-react";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { getFaceDescriptor, getFaceProcessingError } from "@/lib/browser-face";

type Branch = {
  _id?: string;
  name: string;
  timezone: string;
  weeklyOffDay: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  shiftStart: string;
  shiftEnd: string;
  gracePeriodMinutes: number | null;
  halfDayAfterMinutes: number | null;
  checkoutLivenessRequired: boolean;
  enabled: boolean;
};

type Verification = {
  _id: string;
  employeeId: string;
  employeeName?: string;
  eventType: string;
  status: string;
  provider?: string;
  faceMatchStatus?: string;
  livenessStatus?: string;
  webauthnStatus?: string;
  webauthnReason?: string;
  webauthnVerifiedAt?: string | null;
  reason?: string;
  createdAt: string;
};

type AttendanceEventRecord = {
  _id: string;
  employeeId: string;
  employeeName?: string;
  eventType: string;
  status: string;
  occurredAt: string;
  verificationId?: string | null;
  failureReason?: string;
  locationStatus: string;
  webauthnStatus?: string;
  webauthnReason?: string;
  webauthnVerifiedAt?: string | null;
};

type Employee = { _id: string; employeeId?: string; name: string; role: string };

type Enrollment = {
  _id: string;
  employeeId: string;
  status: "pending_consent" | "pending_approval" | "active" | "rejected" | "revoked";
  consentAt: string | null;
  approvedAt: string | null;
  referenceImageMimeType: string;
  referenceImageSize: number;
};

type RegisteredDevice = {
  _id: string;
  employeeId: string;
  status: "active" | "pending_approval" | "rejected" | "revoked" | "replaced";
  deviceName: string;
  credentialDeviceType: "singleDevice" | "multiDevice";
  credentialBackedUp: boolean;
  approvedAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
};

const emptyBranch: Branch = {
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

export default function AttendancePage() {
  const [branch, setBranch] = useState<Branch>(emptyBranch);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [editingBranch, setEditingBranch] = useState(false);
  const [branchBeforeEdit, setBranchBeforeEdit] = useState<Branch>(emptyBranch);
  const [verifications, setVerifications] = useState<Verification[]>([]);
  const [showAllVerificationRecords, setShowAllVerificationRecords] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [credentialEmployeeId, setCredentialEmployeeId] = useState("");
  const [credentialPassword, setCredentialPassword] = useState("");
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [registeredDevices, setRegisteredDevices] = useState<RegisteredDevice[]>([]);
  const [updatingDeviceId, setUpdatingDeviceId] = useState("");
  const [enrollmentEmployeeId, setEnrollmentEmployeeId] = useState("");
  const [enrollmentImage, setEnrollmentImage] = useState("");
  const [enrollmentImageName, setEnrollmentImageName] = useState("");
  const [enrollmentConsent, setEnrollmentConsent] = useState(false);
  const [enrollmentDescriptor, setEnrollmentDescriptor] = useState<number[]>([]);
  const [processingEnrollmentImage, setProcessingEnrollmentImage] = useState(false);
  const [savingEnrollment, setSavingEnrollment] = useState(false);
  const [deletingEnrollmentEmployeeId, setDeletingEnrollmentEmployeeId] = useState("");
  const [locationLoading, setLocationLoading] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      const [branchResponse, branchListResponse, verificationResponse, eventsResponse, employeesResponse, enrollmentResponse, deviceResponse] = await Promise.all([
        fetch("/api/attendance/branches"),
        fetch("/api/attendance/branches?all=true"),
        fetch("/api/attendance/verifications"),
        fetch("/api/attendance/events"),
        fetch("/api/employees"),
        fetch("/api/attendance/enrollment"),
        fetch("/api/attendance/devices"),
      ]);
      const branchResult = await branchResponse.json();
      const branchListResult = await branchListResponse.json();
      const verificationResult = await verificationResponse.json();
      const eventsResult = await eventsResponse.json();
      const employeesResult = await employeesResponse.json();
      const enrollmentResult = await enrollmentResponse.json();
      const deviceResult = await deviceResponse.json();
      if (!branchResponse.ok) throw new Error(branchResult.error || "Unable to load branch settings");
      if (!branchListResponse.ok) throw new Error(branchListResult.error || "Unable to load branches");
      if (!verificationResponse.ok) throw new Error(verificationResult.error || "Unable to load verification attempts");
      if (!eventsResponse.ok) throw new Error(eventsResult.error || "Unable to load attendance events");
      const verificationById = new Map<string, Verification>(
        (verificationResult as Verification[]).map((verification) => [verification._id, verification]),
      );
      const linkedVerificationIds = new Set<string>();
      const attendanceAttempts: Verification[] = (eventsResult as AttendanceEventRecord[]).map((event) => {
        const verificationId = event.verificationId ? String(event.verificationId) : "";
        const verification = verificationById.get(verificationId);
        if (verification) linkedVerificationIds.add(verificationId);
        return {
          _id: event._id,
          employeeId: event.employeeId,
          employeeName: event.employeeName,
          eventType: event.eventType,
          status: event.status,
          provider: verification?.provider || (event.locationStatus !== "verified" ? "backend-gps" : undefined),
          faceMatchStatus: verification?.faceMatchStatus || "not_run",
          livenessStatus: verification?.livenessStatus || "not_run",
          webauthnStatus: verification?.webauthnStatus || event.webauthnStatus || "not_run",
          webauthnReason: verification?.webauthnReason || event.webauthnReason || "",
          webauthnVerifiedAt: verification?.webauthnVerifiedAt || event.webauthnVerifiedAt || null,
          reason: verification?.reason || event.failureReason || "",
          createdAt: event.occurredAt,
        };
      });
      for (const verification of verificationResult as Verification[]) {
        if (!linkedVerificationIds.has(verification._id)) attendanceAttempts.push(verification);
      }
      attendanceAttempts.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      setBranch({ ...emptyBranch, ...branchResult });
      setBranches(Array.isArray(branchListResult) ? branchListResult : []);
      setBranchBeforeEdit({ ...emptyBranch, ...branchResult });
      setEditingBranch(!branchResult._id);
      setVerifications(attendanceAttempts);
      setEmployees(employeesResponse.ok ? employeesResult : []);
      setEnrollments(enrollmentResponse.ok ? enrollmentResult : []);
      setRegisteredDevices(deviceResponse.ok ? deviceResult : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load attendance module");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const counts = useMemo(() => ({
    total: verifications.length,
    pending: verifications.filter((item) => ["manual_review", "inconclusive"].includes(item.status)).length,
    failed: verifications.filter((item) => item.status === "failed").length,
    unavailable: verifications.filter((item) => item.status === "service_unavailable").length,
  }), [verifications]);
  const visibleVerifications = showAllVerificationRecords ? verifications : verifications.slice(0, 3);

  const mapUrl = useMemo(() => {
    if (branch.latitude === null || branch.longitude === null) return "https://www.google.com/maps?q=India&z=5&output=embed";
    return `https://www.google.com/maps?q=${branch.latitude},${branch.longitude}&z=17&output=embed`;
  }, [branch.latitude, branch.longitude]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("This browser does not support location services.");
      return;
    }
    setLocationLoading(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setBranch({ ...branch, latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocationLoading(false);
      },
      () => {
        setError("Location permission was denied or unavailable.");
        setLocationLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  };

  const selectEnrollmentImage = (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Select a JPEG, PNG, or WebP reference photo.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const originalData = typeof reader.result === "string" ? reader.result : "";
      if (!originalData) return;
      setEnrollmentImageName(file.name);
      setEnrollmentDescriptor([]);
      setProcessingEnrollmentImage(true);
      setError("");
      try {
        const sourceImage = new Image();
        sourceImage.src = originalData;
        await sourceImage.decode();

        const scale = Math.min(1, 1600 / Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(sourceImage.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(sourceImage.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Unable to prepare image");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(sourceImage, 0, 0, canvas.width, canvas.height);

        let imageData = canvas.toDataURL("image/jpeg", 0.82);
        if (imageData.length > 6.7 * 1024 * 1024) {
          imageData = canvas.toDataURL("image/jpeg", 0.68);
        }
        if (imageData.length > 6.7 * 1024 * 1024) {
          setError("Reference photo is too large even after compression. Choose a smaller image.");
          setEnrollmentImage("");
          return;
        }

        setEnrollmentImage(imageData);
        const image = new Image();
        image.src = imageData;
        await image.decode();
        const descriptor = await getFaceDescriptor(image);
        if (!descriptor) {
          setEnrollmentDescriptor([]);
          setError("No clear face was detected. Use a well-lit front-facing photo.");
          return;
        }
        setEnrollmentDescriptor(descriptor);
      } catch (error) {
        setEnrollmentDescriptor([]);
        setError(`Face processing failed: ${getFaceProcessingError(error)}.`);
      } finally {
        setProcessingEnrollmentImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const saveEnrollment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingEnrollment(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/attendance/enrollment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: enrollmentEmployeeId, image: enrollmentImage, descriptor: enrollmentDescriptor, consent: enrollmentConsent }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save reference photo");
      setEnrollments((current) => [result, ...current.filter((item) => item.employeeId !== result.employeeId)]);
      setEnrollmentImage("");
      setEnrollmentImageName("");
      setEnrollmentDescriptor([]);
      setEnrollmentConsent(false);
      setMessage("Reference photo saved and waiting for authorized approval.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save reference photo");
    } finally {
      setSavingEnrollment(false);
    }
  };

  const approveEnrollment = async (employeeId: string, approved: boolean) => {
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/attendance/enrollment", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId, approved }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update enrollment");
      setEnrollments((current) => current.map((item) => item.employeeId === employeeId ? result : item));
      setMessage(approved ? "Enrollment approved." : "Enrollment rejected.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update enrollment");
    }
  };

  const updateDevice = async (deviceId: string, action: "approve" | "reject" | "revoke") => {
    setMessage("");
    setError("");
    setUpdatingDeviceId(deviceId);
    try {
      const response = await fetch("/api/attendance/devices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update registered device");
      setMessage(action === "approve" ? "Replacement device approved; the previous device is now inactive." : action === "reject" ? "Device request rejected." : "Device revoked.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update registered device");
    } finally {
      setUpdatingDeviceId("");
    }
  };

  const deleteRegisteredDevice = async (device: RegisteredDevice) => {
    const employeeName = employees.find((employee) => employee._id === device.employeeId)?.name || device.employeeId;
    const confirmed = window.confirm(
      `Permanently delete the historical passkey record for ${employeeName} · ${device.deviceName}? This does not erase the passkey from the employee's device.`,
    );
    if (!confirmed) return;

    setMessage("");
    setError("");
    setUpdatingDeviceId(device._id);
    try {
      const response = await fetch("/api/attendance/devices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: device._id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete historical device");
      setMessage("Historical device record deleted.");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to delete historical device");
    } finally {
      setUpdatingDeviceId("");
    }
  };

  const deleteEnrollment = async (item: Enrollment) => {
    const employeeName = employees.find((employee) => employee._id === item.employeeId)?.name || item.employeeId;
    const confirmed = window.confirm(
      `Delete the enrollment for ${employeeName}? This permanently removes the stored reference photo and face data. If active, face attendance checks will stop until a new photo is approved.`,
    );
    if (!confirmed) return;

    setDeletingEnrollmentEmployeeId(item.employeeId);
    setMessage("");
    setError("");
    try {
      const response = await fetch(`/api/attendance/enrollment?employeeId=${encodeURIComponent(item.employeeId)}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete enrollment");
      setEnrollments((current) => current.filter((enrollment) => enrollment.employeeId !== item.employeeId));
      setMessage(`Enrollment deleted for ${employeeName}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to delete enrollment");
    } finally {
      setDeletingEnrollmentEmployeeId("");
    }
  };

  const saveBranch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/attendance/branches", {
        method: branch._id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(branch),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save branch settings");
      setBranch({ ...emptyBranch, ...result });
      setBranchBeforeEdit({ ...emptyBranch, ...result });
      setEditingBranch(false);
      setMessage("Attendance branch settings saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save branch settings");
    } finally {
      setSaving(false);
    }
  };

  const saveCredentials = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingCredentials(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/employees/credentials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: credentialEmployeeId, password: credentialPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to configure employee access");
      setCredentialPassword("");
      setMessage(`Employee access configured for ${result.name}. Share the employee ID and password securely.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to configure employee access");
    } finally {
      setSavingCredentials(false);
    }
  };

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-neutral-50 text-sm text-neutral-500"><div className="rounded-xl border border-neutral-200 bg-white px-6 py-5">Loading attendance controls...</div></main>;

  return (
    <main className="min-h-screen bg-neutral-50 px-4 py-5 text-neutral-900 sm:px-7 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-neutral-600 transition hover:text-black"><ArrowLeft size={16} />Back to payroll</Link>
            <span className="hidden h-4 w-px bg-neutral-300 sm:block" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Admin workspace</span>
          </div>
          <button onClick={() => void refresh()} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100"><RefreshCw size={15} />Refresh</button>
        </div>

        <section className="mb-7 grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-neutral-500">Attendance</p>
            <h1 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">Manage attendance</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">Configure branch rules, verify employee check-ins, and manage face enrollment. Payroll calculations remain unchanged.</p>
          </div>
          <div className="min-w-56 rounded-xl border border-neutral-200 bg-white px-4 py-3">
            {branches.length > 0 && <select value={branch._id || ""} onChange={async (event) => {
              const id = event.target.value;
              const response = await fetch(`/api/attendance/branches?id=${encodeURIComponent(id)}`);
              if (!response.ok) return;
              const result = await response.json();
              setBranch({ ...emptyBranch, ...result });
              setBranchBeforeEdit({ ...emptyBranch, ...result });
              setEditingBranch(false);
            }} className="mb-3 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"><option value="">Select store</option>{branches.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select>}
            <button type="button" onClick={() => { setBranch({ ...emptyBranch, name: "New store" }); setBranchBeforeEdit(emptyBranch); setEditingBranch(true); }} className="mb-3 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700">+ Add store</button>
            <div className="flex items-center gap-2 text-xs font-medium text-neutral-600"><span className={`h-2 w-2 rounded-full ${branch.latitude !== null && branch.longitude !== null ? "bg-neutral-900" : "bg-neutral-400"}`} />{branch.latitude !== null && branch.longitude !== null ? "GPS configured" : "Location setup required"}</div>
            <p className="mt-2 truncate text-sm font-semibold text-neutral-900">{branch.name || "Main branch"}</p>
            <p className="mt-1 text-xs text-neutral-500">{branch.radiusMeters} m geofence <span className="mx-1.5 text-neutral-300">·</span>{branch.timezone}</p>
          </div>
        </section>

        {(error || message) && <div role={error ? "alert" : "status"} className="mb-5 flex items-start gap-3 rounded-xl border border-neutral-300 bg-white px-4 py-3.5 text-sm text-neutral-700"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700">{error ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}</span><p className="pt-0.5">{error || message}</p></div>}

        <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Verification attempts", value: counts.total, icon: <ShieldCheck size={18} /> },
            { label: "Manual review", value: counts.pending, icon: <AlertTriangle size={18} /> },
            { label: "Failed checks", value: counts.failed, icon: <AlertTriangle size={18} /> },
            { label: "Service unavailable", value: counts.unavailable, icon: <RefreshCw size={18} /> },
          ].map(({ label, value, icon }) => <div key={label} className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-4 sm:px-5"><div><p className="text-xs font-medium text-neutral-500 sm:text-sm">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950">{value}</p></div><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700">{icon}</div></div>)}
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <form onSubmit={saveBranch} className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-3 border-b border-neutral-200 pb-4"><div className="flex items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800"><MapPin size={19} /></div><div><h2 className="text-base font-semibold text-neutral-900">Branch and shift</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Set your branch geofence and attendance schedule.</p></div></div>{branch._id && (editingBranch ? <button type="button" onClick={() => { setBranch(branchBeforeEdit); setEditingBranch(false); }} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100">Cancel</button> : <button type="button" onClick={() => { setBranchBeforeEdit(branch); setEditingBranch(true); }} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 transition hover:bg-neutral-100"><Pencil size={13} />Edit settings</button>)}</div>
            <fieldset disabled={!editingBranch} className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-neutral-600 sm:col-span-2">Branch name<input value={branch.name} onChange={(event) => setBranch({ ...branch, name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:opacity-70" /></label>
              <label className="text-xs font-semibold text-neutral-600">Latitude<input type="number" step="any" value={branch.latitude ?? ""} onChange={(event) => setBranch({ ...branch, latitude: event.target.value === "" ? null : Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:opacity-70" placeholder="Required to enable GPS" /></label>
              <label className="text-xs font-semibold text-neutral-600">Longitude<input type="number" step="any" value={branch.longitude ?? ""} onChange={(event) => setBranch({ ...branch, longitude: event.target.value === "" ? null : Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:opacity-70" placeholder="Required to enable GPS" /></label>
              <label className="text-xs font-semibold text-neutral-600">Radius (metres)<input type="number" min="1" value={branch.radiusMeters} onChange={(event) => setBranch({ ...branch, radiusMeters: Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:opacity-70" /></label>
              <label className="text-xs font-semibold text-neutral-600">Timezone<input value={branch.timezone} onChange={(event) => setBranch({ ...branch, timezone: event.target.value })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:opacity-70" /></label>
              <label className="text-xs font-semibold text-neutral-600">Weekly store closure<select value={branch.weeklyOffDay || ""} onChange={(event) => setBranch({ ...branch, weeklyOffDay: event.target.value || null })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:opacity-70"><option value="">Not configured</option>{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day) => <option key={day} value={day}>{day}</option>)}</select><span className="mt-1 block text-xs font-normal text-neutral-500">The automatic absence job skips this weekday.</span></label>
              <div className="sm:col-span-2">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-3"><p className="text-xs font-semibold text-neutral-600">Branch location</p><button type="button" onClick={useCurrentLocation} disabled={locationLoading} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-60"><Navigation size={14} />{locationLoading ? "Getting location..." : "Use my location"}</button></div>
                <iframe title="Google Map branch location" src={mapUrl} className="h-52 w-full rounded-xl border border-neutral-300 bg-neutral-100 sm:h-56" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
                <p className="mt-2 text-xs leading-5 text-neutral-500">Use your current coordinates or enter the administrator-verified branch location manually.</p>
              </div>
              <label className="text-xs font-semibold text-neutral-600">Shift start<input type="time" value={branch.shiftStart} onChange={(event) => setBranch({ ...branch, shiftStart: event.target.value })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200" /></label>
              <label className="text-xs font-semibold text-neutral-600">Shift end<input type="time" value={branch.shiftEnd} onChange={(event) => setBranch({ ...branch, shiftEnd: event.target.value })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200" /></label>
              <label className="text-xs font-semibold text-neutral-600">Grace period (minutes)<input type="number" min="0" value={branch.gracePeriodMinutes ?? ""} onChange={(event) => setBranch({ ...branch, gracePeriodMinutes: event.target.value === "" ? null : Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200" placeholder="Configure policy" /></label>
              <label className="text-xs font-semibold text-neutral-600">Half-day threshold (minutes)<input type="number" min="0" value={branch.halfDayAfterMinutes ?? ""} onChange={(event) => setBranch({ ...branch, halfDayAfterMinutes: event.target.value === "" ? null : Number(event.target.value) })} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200" placeholder="Configure policy" /></label>
            </fieldset>
            {editingBranch && <><label className="mt-5 flex items-center gap-2 text-sm text-neutral-700"><input type="checkbox" checked={branch.checkoutLivenessRequired} onChange={(event) => setBranch({ ...branch, checkoutLivenessRequired: event.target.checked })} className="h-4 w-4 rounded border-neutral-300 text-neutral-900 focus:ring-neutral-500" />Require liveness at check-out</label><button disabled={saving} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-700 disabled:opacity-60"><Save size={16} />{saving ? "Saving..." : "Save settings"}</button></>}
          </form>

          <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3 border-b border-neutral-200 pb-4"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800"><ShieldCheck size={19} /></div><div><h2 className="text-base font-semibold text-neutral-900">Verification review</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Review recent face verification outcomes and exceptions.</p></div></div>
            {verifications.length === 0 ? <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-5 py-10 text-center"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-500"><ShieldCheck size={20} /></div><p className="mt-4 text-sm font-semibold text-neutral-800">No verification activity yet</p><p className="mt-1 text-xs text-neutral-500">New employee attendance checks will appear here.</p></div> : <><div className="overflow-x-auto"><table className="w-full min-w-[440px] text-left text-sm"><thead><tr className="border-b border-neutral-200 text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-500"><th className="pb-3 pr-3">Employee</th><th className="pb-3 pr-3">Event</th><th className="pb-3 pr-3">Status</th><th className="pb-3">Created</th></tr></thead><tbody>{visibleVerifications.map((item) => { const employee = employees.find((entry) => entry._id === item.employeeId); return <tr key={item._id} className="border-b border-neutral-100 last:border-0"><td className="py-4 pr-3"><p className="font-semibold text-neutral-800">{employee?.name || item.employeeName || "Employee record unavailable"}</p><p className="mt-1 text-xs text-neutral-500">{employee?.employeeId || item.employeeId}</p></td><td className="py-4 pr-3 capitalize text-neutral-700">{item.eventType.replace("_", " ")}</td><td className="py-4 pr-3"><span className="inline-flex items-center gap-1.5 rounded-md bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-700">{item.status === "verified" ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}{item.status.replace("_", " ")}</span>{item.webauthnStatus && <p className="mt-1 text-xs text-neutral-500">Passkey: {item.webauthnStatus}{item.webauthnVerifiedAt ? ` · ${new Date(item.webauthnVerifiedAt).toLocaleString("en-IN")}` : ""}</p>}{item.webauthnReason && item.webauthnStatus !== "verified" && <p className="mt-1 max-w-48 text-xs text-neutral-500">{item.webauthnReason}</p>}{item.reason && <p className="mt-1 max-w-48 text-xs text-neutral-500">{item.reason}</p>}</td><td className="py-4 text-xs text-neutral-500">{new Date(item.createdAt).toLocaleString("en-IN")}</td></tr>; })}</tbody></table></div>{verifications.length > 3 && <div className="mt-4 flex justify-center border-t border-neutral-200 pt-4"><button type="button" aria-expanded={showAllVerificationRecords} onClick={() => setShowAllVerificationRecords((current) => !current)} className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100">{showAllVerificationRecords ? "Show less" : `View more (${verifications.length - 3})`}</button></div>}</>}
          </section>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <form onSubmit={saveEnrollment} className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3 border-b border-neutral-200 pb-4"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800"><Upload size={19} /></div><div><h2 className="text-base font-semibold text-neutral-900">Employee reference photo</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Submit a clear reference image for review. It stays inactive until approved.</p></div></div>
            <label className="block text-xs font-semibold text-neutral-600">Employee<select required value={enrollmentEmployeeId} onChange={(event) => setEnrollmentEmployeeId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200"><option value="">Select employee</option>{employees.map((employee) => <option key={employee._id} value={employee._id}>{employee.name} · {employee.employeeId || employee._id}</option>)}</select></label>
            <label className="mt-5 block text-xs font-semibold text-neutral-600">Reference image<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => selectEnrollmentImage(event.target.files?.[0])} className="mt-1.5 block w-full rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-3 py-3 text-sm font-normal text-neutral-600 file:mr-3 file:rounded-md file:border-0 file:bg-neutral-200 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-neutral-800 hover:file:bg-neutral-300" /><span className="mt-2 block text-xs font-normal leading-5 text-neutral-500">{processingEnrollmentImage ? "Processing face and generating descriptor..." : enrollmentDescriptor.length === 128 ? "Face detected and ready for approval." : enrollmentImageName || "JPEG, PNG, or WebP, up to 5 MB"}</span></label>
            <label className="mt-5 flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-xs leading-5 text-neutral-700"><input required type="checkbox" checked={enrollmentConsent} onChange={(event) => setEnrollmentConsent(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-neutral-900" />I confirm that the employee received the privacy notice and gave explicit consent.</label>
            <button disabled={savingEnrollment || processingEnrollmentImage || !enrollmentImage || enrollmentDescriptor.length !== 128} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-700 disabled:opacity-60"><Upload size={16} />{savingEnrollment ? "Saving..." : processingEnrollmentImage ? "Processing..." : "Save for approval"}</button>
          </form>

          <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
            <div className="mb-5 flex items-start gap-3 border-b border-neutral-200 pb-4"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800"><CheckCircle2 size={19} /></div><div><h2 className="text-base font-semibold text-neutral-900">Enrollment approvals</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Reference photos require authorized approval before use.</p></div></div>
            {enrollments.length === 0 ? <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-5 py-10 text-center"><div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-500"><Upload size={19} /></div><p className="mt-4 text-sm font-semibold text-neutral-800">Nothing to approve</p><p className="mt-1 text-xs text-neutral-500">Submitted reference photos will appear here.</p></div> : <div className="space-y-2.5">{enrollments.map((item) => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-3.5"><div className="min-w-0"><p className="truncate text-sm font-semibold text-neutral-800">{employees.find((employee) => employee._id === item.employeeId)?.name || item.employeeId}</p><p className="mt-1 text-xs capitalize text-neutral-500">{item.status.replace("_", " ")}</p></div><div className="flex shrink-0 flex-wrap items-center gap-2">{item.status === "pending_approval" ? <><button type="button" onClick={() => approveEnrollment(item.employeeId, true)} className="rounded-md bg-neutral-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-neutral-700">Approve</button><button type="button" onClick={() => approveEnrollment(item.employeeId, false)} className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100">Reject</button></> : <span className="rounded-md bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-600">{item.approvedAt ? "Approved" : "Inactive"}</span>}<button type="button" disabled={deletingEnrollmentEmployeeId === item.employeeId} onClick={() => void deleteEnrollment(item)} className="rounded-md border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50">{deletingEnrollmentEmployeeId === item.employeeId ? "Deleting..." : "Delete"}</button></div></div>)}</div>}
          </section>
        </div>

        <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-5 flex items-start gap-3 border-b border-neutral-200 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800"><Smartphone size={19} /></div>
            <div><h2 className="text-base font-semibold text-neutral-900">Employee passkey devices</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Approve replacement devices, reject requests, revoke active credentials, or delete historical records.</p></div>
          </div>
          {registeredDevices.length === 0
            ? <p className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-5 py-8 text-center text-sm text-neutral-500">No passkey devices have been registered.</p>
            : <div className="space-y-2.5">{registeredDevices.map((device) => {
              const employeeName = employees.find((employee) => employee._id === device.employeeId)?.name || device.employeeId;
              return <div key={device._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 p-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-neutral-800">{employeeName} · {device.deviceName}</p>
                  <p className="mt-1 text-xs capitalize text-neutral-500">{device.status.replace("_", " ")} · {device.credentialDeviceType === "multiDevice" || device.credentialBackedUp ? "may sync across devices" : "device-bound credential"}</p>
                  <p className="mt-1 text-xs text-neutral-500">Registered {new Date(device.createdAt).toLocaleString("en-IN")}{device.lastUsedAt ? ` · Last used ${new Date(device.lastUsedAt).toLocaleString("en-IN")}` : ""}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {device.status === "pending_approval" && <>
                    <button type="button" disabled={updatingDeviceId === device._id} onClick={() => void updateDevice(device._id, "approve")} className="rounded-md bg-neutral-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">Approve</button>
                    <button type="button" disabled={updatingDeviceId === device._id} onClick={() => void updateDevice(device._id, "reject")} className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 disabled:opacity-60">Reject</button>
                  </>}
                  {device.status === "active" && <button type="button" disabled={updatingDeviceId === device._id} onClick={() => void updateDevice(device._id, "revoke")} className="rounded-md border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-60">Revoke</button>}
                  {["replaced", "rejected", "revoked"].includes(device.status) && <button type="button" disabled={updatingDeviceId === device._id} onClick={() => void deleteRegisteredDevice(device)} className="rounded-md border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-60">{updatingDeviceId === device._id ? "Deleting..." : "Delete"}</button>}
                </div>
              </div>;
            })}</div>}
        </section>

        <form onSubmit={saveCredentials} className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-5 flex items-start gap-3 border-b border-neutral-200 pb-4"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800"><KeyRound size={19} /></div><div><h2 className="text-base font-semibold text-neutral-900">Provision employee access</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Set access on the existing employee account; no duplicate account is created.</p></div></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-neutral-600">Employee<select required value={credentialEmployeeId} onChange={(event) => setCredentialEmployeeId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200"><option value="">Select employee</option>{employees.map((employee) => <option key={employee._id} value={employee._id}>{employee.name} · Employee ID: {employee.employeeId || employee._id}</option>)}</select></label>
            <label className="text-xs font-semibold text-neutral-600">Temporary password<input required minLength={8} type="password" value={credentialPassword} onChange={(event) => setCredentialPassword(event.target.value)} className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm font-normal text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-700 focus:ring-2 focus:ring-neutral-200" placeholder="At least 8 characters" /></label>
          </div>
          <button disabled={savingCredentials} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-700 disabled:opacity-60"><KeyRound size={16} />{savingCredentials ? "Saving..." : "Set employee password"}</button>
        </form>

        <div className="mt-5 flex items-start gap-3 rounded-xl border border-neutral-300 bg-white p-4 text-sm text-neutral-700 sm:p-5"><div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700"><ShieldCheck size={17} /></div><p className="text-xs leading-5 sm:text-sm"><strong className="font-semibold text-neutral-900">Automatic face matching:</strong> after a reference photo is approved, employee selfie descriptors are compared with that employee&apos;s stored reference. The default acceptance threshold is configurable through <code className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs">FACE_MATCH_THRESHOLD</code>. Liveness remains a separate optional control and is currently not-run.</p></div>
      </div>
    </main>
  );
}
