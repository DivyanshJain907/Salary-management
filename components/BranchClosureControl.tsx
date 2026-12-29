"use client";

import { useEffect, useState } from "react";
import type { BranchClosureRecord } from "@/lib/salary";

type Branch = { _id: string; name: string };

type Props = {
  branches: Branch[];
  date: string;
  closures: BranchClosureRecord[];
  onDateChange: (date: string) => void;
  onClosuresChange: (closures: BranchClosureRecord[]) => void;
};

export default function BranchClosureControl({
  branches,
  date,
  closures,
  onDateChange,
  onClosuresChange,
}: Props) {
  const [branchId, setBranchId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [storedClosures, setStoredClosures] = useState<BranchClosureRecord[]>([]);
  const [loadedMonth, setLoadedMonth] = useState("");
  const closureMonth = date.slice(0, 7);

  const activeBranchId = branches.some((branch) => branch._id === branchId)
    ? branchId
    : branches[0]?._id || "";

  useEffect(() => {
    let current = true;
    fetch(`/api/branch-closures?month=${encodeURIComponent(closureMonth)}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load branch closures");
        if (current) {
          setStoredClosures(Array.isArray(result) ? result : []);
          setLoadedMonth(closureMonth);
          setError("");
        }
      })
      .catch((caught) => {
        if (current) setError(caught instanceof Error ? caught.message : "Unable to load branch closures");
      });
    return () => { current = false; };
  }, [closureMonth]);

  const closureExists = loadedMonth === closureMonth
    && storedClosures.some((closure) => closure.date === date && closure.branchId === activeBranchId);

  const updateClosure = async () => {
    setSaving(true);
    setError("");
    try {
      const response = closureExists
        ? await fetch(`/api/branch-closures?date=${encodeURIComponent(date)}&branchId=${encodeURIComponent(activeBranchId)}`, { method: "DELETE" })
        : await fetch("/api/branch-closures", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date, branchId: activeBranchId }),
        });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update branch closure");
      setStoredClosures(closureExists
        ? storedClosures.filter((closure) => closure.date !== date || closure.branchId !== activeBranchId)
        : [...storedClosures.filter((closure) => closure.date !== date || closure.branchId !== activeBranchId), { date, branchId: activeBranchId }]);
      onClosuresChange(closureExists
        ? closures.filter((closure) => closure.date !== date || closure.branchId !== activeBranchId)
        : [...closures.filter((closure) => closure.date !== date || closure.branchId !== activeBranchId), { date, branchId: activeBranchId }]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update branch closure");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border bg-white p-5 shadow-sm shadow-slate-100">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h3 className="font-semibold">Emergency store closure</h3>
          <p className="mt-1 text-xs text-slate-500">A closed branch day will not count as leave for salary deductions.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-500">
            Date
            <input
              aria-label="Select store closure date"
              type="date"
              required
              value={date}
              onChange={(event) => onDateChange(event.target.value)}
              className="mt-1 block rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none"
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Branch
            <select
              aria-label="Select branch to close"
              required
              value={activeBranchId}
              onChange={(event) => setBranchId(event.target.value)}
              disabled={branches.length === 0}
              className="mt-1 block min-w-40 rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none disabled:bg-slate-100"
            >
              {branches.length === 0
                ? <option value="">No branches available</option>
                : branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void updateClosure()}
            disabled={saving || loadedMonth !== closureMonth || !date || !activeBranchId}
            aria-pressed={closureExists}
            className={`rounded-lg border px-4 py-2 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${closureExists ? "border-emerald-400 bg-emerald-100 !text-emerald-950 ring-2 ring-emerald-300 hover:bg-emerald-200" : "border-rose-400 bg-rose-100 !text-rose-950 hover:bg-rose-200"}`}
          >
            {saving ? "Saving..." : closureExists ? "Reopen branch" : "Close branch"}
          </button>
        </div>
      </div>
      {closureExists && <p className="mt-3 text-sm font-medium text-rose-700">{branches.find((branch) => branch._id === activeBranchId)?.name} is marked closed on {date}; absence that day will not reduce salary.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
    </section>
  );
}
