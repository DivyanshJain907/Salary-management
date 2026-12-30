"use client";

import { CalendarDays, LogOut, Plus, RefreshCw, Save, X } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import InstallAppButton from "@/components/InstallAppButton";
import BranchClosureControl from "@/components/BranchClosureControl";
import type { BranchClosureRecord } from "@/lib/salary";

type Employee = { _id: string; employeeId?: string; name: string; role: string; primaryBranchId?: string | null; assignedBranchIds?: string[]; joiningDate?: string };
type Branch = { _id: string; name: string; weeklyOffDay?: string | null };
type AttendanceRecord = { _id: string; employeeName: string; date: string; status: string; note?: string; branchId?: string | null };
type AttendanceForm = { employeeName: string; date: string; status: "Present" | "Absent" | "Half day"; note: string; branchId: string | null };

function getAttendanceDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function getAttendanceMonth(date: Date) {
  return getAttendanceDate(date).slice(0, 7);
}

function getAttendanceWeekday(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

export default function AttendanceManagerPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [closures, setClosures] = useState<BranchClosureRecord[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [employeeName, setEmployeeName] = useState("");
  const selectedEmployee = employees.find((item) => item.name === employeeName);
  const selectedBranchId = selectedEmployee?.primaryBranchId || selectedEmployee?.assignedBranchIds?.[0] || null;
  const selectedBranch = branches.find((item) => item._id === selectedBranchId);
  const weeklyOffDay = selectedBranch?.weeklyOffDay || null;
  const [attendanceMonth, setAttendanceMonth] = useState(() => getAttendanceMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => getAttendanceDate(new Date()));
  const [loading, setLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [attendanceForm, setAttendanceForm] = useState<AttendanceForm>({
    employeeName: "",
    date: getAttendanceDate(new Date()),
    status: "Present",
    note: "",
    branchId: null,
  });
  const [editingAttendance, setEditingAttendance] = useState(false);
  const [showAttendanceForm, setShowAttendanceForm] = useState(false);

  useEffect(() => {
    fetch("/api/auth/attendance-manager")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to check attendance manager access");
        const result = await response.json();
        if (result.authenticated === true) setLoading(true);
        setAuthenticated(result.authenticated === true);
      })
      .catch(() => setLoginError("Unable to check access. Please refresh and try again."))
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let current = true;
    fetch("/api/attendance/manager-data")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load employees");
        if (!current) return;
        const nextEmployees: Employee[] = Array.isArray(result.employees) ? result.employees : [];
        setEmployees(nextEmployees);
        setBranches(Array.isArray(result.branches) ? result.branches : []);
        setEmployeeName((selected) => selected || nextEmployees[0]?.name || "");
      })
      .catch((caught) => {
        if (current) setError(caught instanceof Error ? caught.message : "Unable to load employees");
      });
    return () => { current = false; };
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) return;
    let current = true;
    fetch(`/api/attendance?month=${encodeURIComponent(attendanceMonth)}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load attendance");
        if (current) setAttendanceRecords(Array.isArray(result) ? result : []);
      })
      .catch((caught) => {
        if (current) setError(caught instanceof Error ? caught.message : "Unable to load attendance");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [attendanceMonth, authenticated, refreshVersion]);

  useEffect(() => {
    if (!authenticated) return;
    let current = true;
    fetch(`/api/branch-closures?month=${encodeURIComponent(attendanceMonth)}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load branch closures");
        if (current) setClosures(Array.isArray(result) ? result : []);
      })
      .catch((caught) => {
        if (current) setError(caught instanceof Error ? caught.message : "Unable to load branch closures");
      });
    return () => { current = false; };
  }, [attendanceMonth, authenticated, refreshVersion]);

  const changeClosureDate = (date: string) => {
    setSelectedDate(date);
    if (date.slice(0, 7) !== attendanceMonth) {
      setLoading(true);
      setAttendanceMonth(date.slice(0, 7));
    }
  };

  const attendanceCalendarDays = useMemo(() => {
    const [year, month] = attendanceMonth.split("-").map(Number);
    const firstDayOffset = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: firstDayOffset + daysInMonth }, (_, index) =>
      index < firstDayOffset ? "" : `${attendanceMonth}-${String(index - firstDayOffset + 1).padStart(2, "0")}`,
    );
  }, [attendanceMonth]);

  const attendanceByDate = useMemo(() => {
    const recordsByDate = new Map<string, AttendanceRecord>();
    const joiningDate = employees.find((employee) => employee.name === employeeName)?.joiningDate;
    for (const record of attendanceRecords) {
      if (
        record.employeeName === employeeName
        && record.date.startsWith(attendanceMonth)
        && (!joiningDate || record.date >= joiningDate)
        && !recordsByDate.has(record.date)
      ) {
        recordsByDate.set(record.date, record);
      }
    }
    return recordsByDate;
  }, [attendanceMonth, attendanceRecords, employeeName, employees]);
  const selectedAttendanceRecord = attendanceByDate.get(selectedDate);
  const selectedDateIsWeeklyOff = Boolean(weeklyOffDay && getAttendanceWeekday(selectedDate) === weeklyOffDay);
  const selectedDateIsStoreClosure = closures.some(
    (closure) => closure.date === selectedDate && closure.branchId === selectedBranchId,
  );

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError("");
    try {
      const response = await fetch("/api/auth/attendance-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to sign in");
      setPassword("");
      setLoading(true);
      setAuthenticated(true);
    } catch (caught) {
      setLoginError(caught instanceof Error ? caught.message : "Unable to sign in");
    }
  };

  const logout = async () => {
    const response = await fetch("/api/auth/attendance-manager", { method: "DELETE" });
    if (!response.ok) {
      setError("Unable to sign out. Please try again.");
      return;
    }
    setAuthenticated(false);
    setEmployees([]);
    setAttendanceRecords([]);
    setEmployeeName("");
    setLoading(false);
  };

  const openAttendanceForm = (record?: AttendanceRecord) => {
    if (!employeeName) {
      setError("Select an employee before recording attendance.");
      return;
    }
    const date = record?.date || selectedDate || getAttendanceDate(new Date());
    const existingRecord = record || attendanceRecords.find((item) => item.employeeName === employeeName && item.date === date);
    const employee = employees.find((item) => item.name === employeeName);
    setAttendanceForm({
      employeeName: existingRecord?.employeeName || employeeName,
      date,
      status: existingRecord?.status === "Half day" ? "Half day" : existingRecord?.status === "Present" ? "Present" : existingRecord ? "Absent" : "Present",
      note: existingRecord?.note || "",
      branchId: existingRecord ? existingRecord.branchId || null : employee?.primaryBranchId || branches[0]?._id || null,
    });
    setEditingAttendance(Boolean(existingRecord));
    setShowAttendanceForm(true);
    setError("");
  };

  const saveAttendance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-attendance-manager-action": "true" },
        body: JSON.stringify(attendanceForm),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to record attendance");
      setAttendanceRecords((current) => [
        result,
        ...current.filter((record) => !(
          record.employeeName === result.employeeName
          && record.date === result.date
          && (record.branchId || null) === (result.branchId || null)
        )),
      ]);
      setSelectedDate(result.date);
      setShowAttendanceForm(false);
      setEditingAttendance(false);
      setMessage(result.notificationWarning || (editingAttendance ? "Attendance updated." : "Attendance recorded."));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to record attendance");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">Checking access...</main>;
  }

  if (!authenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <form onSubmit={login} className="w-full max-w-sm rounded-xl border bg-white p-6 shadow-sm">
          <CalendarDays size={28} className="text-blue-600" />
          <h1 className="mt-4 text-xl font-semibold">Attendance manager</h1>
          <p className="mt-1 text-sm text-slate-500">Sign in to record employee attendance.</p>
          <label className="mt-6 block text-sm font-medium text-slate-700">
            Password
            <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" />
          </label>
          {loginError && <p role="alert" className="mt-2 text-sm text-rose-600">{loginError}</p>}
          <button className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Sign in</button>
          <div className="mt-4 flex justify-center"><InstallAppButton /></div>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-3 py-4 text-slate-900 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="text-sm font-medium text-blue-700">Jain Sales Corporation</p>
            <h1 className="mt-1 text-2xl font-semibold">Attendance &amp; leave</h1>
            <p className="mt-1 text-sm text-slate-500">Select an employee and click a date to view attendance details.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setError(""); setLoading(true); setRefreshVersion((current) => current + 1); }} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"><RefreshCw size={15} />Refresh</button>
            <InstallAppButton />
            <button type="button" onClick={() => void logout()} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"><LogOut size={15} />Sign out</button>
          </div>
        </header>

        {(error || message) && <div role={error ? "alert" : "status"} className={`mb-4 rounded-lg border px-4 py-3 text-sm ${error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{error || message}</div>}

        <div className="mb-6">
          <BranchClosureControl
            branches={branches}
            date={selectedDate}
            closures={closures}
            onDateChange={changeClosureDate}
            onClosuresChange={setClosures}
          />
        </div>

        <section className="rounded-xl border bg-white shadow-sm shadow-slate-100">
          <div className="flex flex-col justify-between gap-4 border-b p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row">
              <select aria-label="Select employee" value={employeeName} onChange={(event) => { setEmployeeName(event.target.value); setSelectedDate(`${attendanceMonth}-01`); }} className="rounded-lg border bg-white px-3 py-2 text-sm outline-none">
                <option value="">Select employee</option>
                {employees.map((employee) => <option key={employee._id} value={employee.name}>{employee.name}</option>)}
              </select>
              <input aria-label="Select attendance month" type="month" value={attendanceMonth} onChange={(event) => { if (!event.target.value) return; setError(""); setLoading(true); setAttendanceMonth(event.target.value); setSelectedDate(`${event.target.value}-01`); }} className="rounded-lg border bg-white px-3 py-2 text-sm outline-none" />
            </div>
            <button type="button" onClick={() => openAttendanceForm()} disabled={!employeeName} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={16} />Record attendance</button>
          </div>

          <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]">
            <div className="rounded-xl border p-3 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{new Date(`${attendanceMonth}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Present</span>
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-sky-400" />Half day</span>
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-rose-500" />Absent / Leave</span>
                  {weeklyOffDay && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-300" />Weekly Off</span>}
                  {closures.some((closure) => closure.branchId === selectedBranchId) && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-lg bg-amber-300" />Store Closed</span>}
                </div>
              </div>
              {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading attendance...</p> : (
                <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-500 sm:gap-2">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="py-2">{day}</div>)}
                  {attendanceCalendarDays.map((date, index) => {
                    if (!date) return <div key={`empty-${index}`} className="min-h-12 sm:min-h-16" />;
                    const record = attendanceByDate.get(date);
                    const isWeeklyOff = weeklyOffDay !== null && getAttendanceWeekday(date) === weeklyOffDay;
                    const isStoreClosure = closures.some(
                      (closure) => closure.date === date && closure.branchId === selectedBranchId,
                    );
                    const isStoreClosed = isWeeklyOff || isStoreClosure;
                    const tone = record?.status === "Present"
                      ? isStoreClosed ? "bg-amber-100 text-amber-900 hover:bg-amber-200" : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                      : record?.status === "Half day"
                        ? isStoreClosed ? "bg-amber-100 text-amber-900 hover:bg-amber-200" : "bg-sky-100 text-sky-900 hover:bg-sky-200"
                      : record?.status === "Absent" || record?.status === "Leave"
                        ? isStoreClosed ? "bg-amber-100 text-amber-900 hover:bg-amber-200" : "bg-rose-100 text-rose-800 hover:bg-rose-200"
                        : isStoreClosed
                          ? "bg-amber-100 text-amber-900 hover:bg-amber-200"
                          : "bg-slate-50 text-slate-700 hover:bg-blue-50";
                    const closureLabel = isWeeklyOff && isStoreClosure
                      ? "Weekly Off · Store Closed"
                      : isWeeklyOff
                        ? "Weekly Off"
                        : isStoreClosure
                          ? "Store Closed"
                          : "";
                    return <button key={date} type="button" aria-label={`${date}${closureLabel ? `, ${closureLabel}` : ""}${record ? `, ${record.status}` : ""}`} onClick={() => setSelectedDate(date)} className={`min-h-12 rounded-lg border p-1 text-sm transition sm:min-h-16 sm:p-2 ${tone} ${selectedDate === date ? "ring-2 ring-blue-500 ring-offset-1" : "border-transparent"}`}><span className="block">{Number(date.slice(-2))}</span>{closureLabel && <span className="mt-1 block truncate text-[9px] font-semibold sm:text-[10px]">{closureLabel}</span>}{record && <span className="block truncate text-[9px] font-semibold sm:text-[10px]">{record.status}</span>}</button>;
                  })}
                </div>
              )}
              {!loading && employeeName && attendanceByDate.size === 0 && <p className="mt-3 text-center text-sm text-slate-500">No attendance records for {employeeName} this month.</p>}
              {!employees.length && !loading && <p className="mt-3 text-center text-sm text-slate-500">No employees found.</p>}
            </div>

            <aside className="rounded-xl border bg-slate-50 p-4 sm:p-5">
              <h2 className="font-semibold">{new Date(`${selectedDate}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</h2>
              {employeeName ? <p className="mt-1 text-sm text-slate-500">{employeeName}</p> : <p className="mt-1 text-sm text-slate-500">Choose an employee to see their calendar.</p>}
              {(selectedDateIsWeeklyOff || selectedDateIsStoreClosure) && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold text-amber-900">{selectedDateIsWeeklyOff && selectedDateIsStoreClosure ? "Weekly Off · Store Closed" : selectedDateIsWeeklyOff ? "Weekly Off" : "Store Closed"}</p><p className="mt-1 text-sm text-amber-800">{selectedBranch?.name || "This store"} is closed; absence that day will not reduce salary.</p></div>}
              {selectedAttendanceRecord
                ? <div className="mt-4 rounded-lg border bg-white p-4">
                  <p className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${selectedAttendanceRecord.status === "Present" ? "bg-emerald-100 text-emerald-800" : selectedAttendanceRecord.status === "Half day" ? "bg-sky-100 text-sky-900" : "bg-rose-100 text-rose-800"}`}>{selectedAttendanceRecord.status}</p>
                  <p className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-400">Reason / note</p>
                  <p className="mt-1 text-sm text-slate-700">{selectedAttendanceRecord.note || "No reason or note was recorded."}</p>
                  <button type="button" onClick={() => openAttendanceForm(selectedAttendanceRecord)} className="mt-4 rounded-lg border px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50">Edit attendance</button>
                </div>
                : <div className="mt-4 rounded-lg border border-dashed bg-white p-4 text-sm text-slate-500">
                  <p>{selectedDateIsWeeklyOff || selectedDateIsStoreClosure ? "No attendance record for this store closure." : "No attendance record for this date."}</p>
                  <button type="button" disabled={!employeeName} onClick={() => openAttendanceForm()} className="mt-3 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">{selectedDateIsWeeklyOff || selectedDateIsStoreClosure ? "Record exception" : "Record for this date"}</button>
                </div>}
            </aside>
          </div>
        </section>

        {showAttendanceForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form onSubmit={saveAttendance} role="dialog" aria-modal="true" aria-labelledby="attendance-form-title" className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b p-5"><div><h2 id="attendance-form-title" className="text-lg font-semibold">{editingAttendance ? "Edit attendance" : "Record attendance"}</h2><p className="mt-1 text-sm text-slate-500">Record attendance for the selected employee and date.</p></div><button type="button" onClick={() => setShowAttendanceForm(false)} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
            <div className="grid gap-4 p-5">
              <label className="block text-sm font-medium text-slate-700">Employee<select required disabled={editingAttendance} value={attendanceForm.employeeName} onChange={(event) => setAttendanceForm({ ...attendanceForm, employeeName: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500 disabled:bg-slate-100">{employees.map((employee) => <option key={employee._id} value={employee.name}>{employee.name}</option>)}</select></label>
              <label className="block text-sm font-medium text-slate-700">Date<input required disabled={editingAttendance} type="date" value={attendanceForm.date} onChange={(event) => setAttendanceForm({ ...attendanceForm, date: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500 disabled:bg-slate-100" /></label>
              <div>
                <p className="text-sm font-medium text-slate-700">Status</p>
                <div role="group" aria-label="Attendance status" className="mt-1 flex flex-wrap gap-2">
                  {(["Present", "Absent", "Half day"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={attendanceForm.status === status}
                      onClick={() => setAttendanceForm({ ...attendanceForm, status })}
                      className={`rounded-lg border px-3 py-2 text-sm font-medium ${attendanceForm.status === status ? status === "Half day" ? "border-sky-400 bg-sky-100 text-sky-900" : "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-sm font-medium text-slate-700">Reason / note<input value={attendanceForm.note} onChange={(event) => setAttendanceForm({ ...attendanceForm, note: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label>
            </div>
            <div className="flex justify-end gap-3 border-t p-5"><button type="button" onClick={() => setShowAttendanceForm(false)} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700">Cancel</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Save size={16} />{saving ? "Saving..." : "Save attendance"}</button></div>
          </form>
        </div>}
      </div>
    </main>
  );
}
