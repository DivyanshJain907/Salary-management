"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

type Employee = { _id: string; name: string; employeeId?: string; phone?: string; whatsappOptIn?: boolean };
type Purchase = {
  _id: string;
  employeeName: string;
  description: string;
  amount: number;
  purchaseDate: string;
  deductionMonth: string;
  remainingAmount: number;
  status: "Outstanding" | "Deducted" | "Cancelled";
};

function getToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export default function EmployeePurchases() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(getToday);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingPurchaseId, setDeletingPurchaseId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [whatsappLink, setWhatsappLink] = useState("");
  const [purchaseActionError, setPurchaseActionError] = useState("");
  const [purchaseActionMessage, setPurchaseActionMessage] = useState("");

  const loadData = async () => {
    setError("");
    try {
      const [employeesResponse, purchasesResponse] = await Promise.all([
        fetch("/api/employees"),
        fetch("/api/employee-purchases"),
      ]);
      const [employeesResult, purchasesResult] = await Promise.all([
        employeesResponse.json(),
        purchasesResponse.json(),
      ]);
      if (!employeesResponse.ok) throw new Error(employeesResult.error || "Unable to load employees");
      if (!purchasesResponse.ok) throw new Error(purchasesResult.error || "Unable to load purchases");
      setEmployees(Array.isArray(employeesResult) ? employeesResult : []);
      setPurchases(Array.isArray(purchasesResult) ? purchasesResult : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load employee purchases");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const savePurchase = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const selectedEmployee = employees.find((employee) => employee._id === employeeId);
    const whatsappWindow = selectedEmployee?.whatsappOptIn && selectedEmployee.phone
      ? window.open("about:blank", "_blank")
      : null;
    if (whatsappWindow) whatsappWindow.opener = null;
    setSaving(true);
    setError("");
    setMessage("");
    setWhatsappLink("");
    setPurchaseActionError("");
    setPurchaseActionMessage("");
    try {
      const response = await fetch("/api/employee-purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId, description, amount, purchaseDate }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to record employee purchase");
      setDescription("");
      setAmount("");
      const link = typeof result.whatsappLink === "string" ? result.whatsappLink : "";
      setWhatsappLink(link);
      if (link && whatsappWindow && !whatsappWindow.closed) {
        whatsappWindow.location.href = link;
        setMessage(`${result.employeeName}'s purchase is scheduled for ${result.deductionMonth}. WhatsApp draft opened; review it and tap Send.`);
      } else if (link) {
        setMessage(`${result.employeeName}'s purchase is scheduled for ${result.deductionMonth}. Use the link below to open the WhatsApp draft.`);
      } else {
        whatsappWindow?.close();
        const reason = selectedEmployee?.whatsappOptIn
          ? "no phone number is available"
          : "the employee has not opted in";
        setMessage(`${result.employeeName}'s purchase is scheduled for ${result.deductionMonth}. WhatsApp draft not opened because ${reason}.`);
      }
      await loadData();
    } catch (caught) {
      whatsappWindow?.close();
      setError(caught instanceof Error ? caught.message : "Unable to record employee purchase");
    } finally {
      setSaving(false);
    }
  };

  const deletePurchase = async (purchase: Purchase) => {
    if (!window.confirm(`Delete ${purchase.description} for ${purchase.employeeName}?`)) return;
    setDeletingPurchaseId(purchase._id);
    setPurchaseActionError("");
    setPurchaseActionMessage("");
    try {
      const response = await fetch(`/api/employee-purchases?id=${encodeURIComponent(purchase._id)}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete employee purchase");
      setPurchases((current) => current.filter((item) => item._id !== purchase._id));
      setPurchaseActionMessage("Purchase deleted.");
    } catch (caught) {
      setPurchaseActionError(caught instanceof Error ? caught.message : "Unable to delete employee purchase");
    } finally {
      setDeletingPurchaseId("");
    }
  };

  return (
    <section className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-8">
      <div>
        <h2 className="text-2xl font-semibold">Employee purchases</h2>
        <p className="mt-1 text-sm text-slate-500">Record crockery purchases and deduct the outstanding amount from the next salary. These are sales, not business expenses.</p>
      </div>
      <form onSubmit={savePurchase} className="rounded-xl border bg-white p-5 shadow-sm sm:p-6">
        <h3 className="font-semibold">Record a purchase</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-medium text-slate-700">
            Employee
            <select required value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500">
              <option value="">Select employee</option>
              {employees.map((employee) => <option key={employee._id} value={employee._id}>{employee.name}{employee.employeeId ? ` (${employee.employeeId})` : ""}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Amount
            <input required min="0.01" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Purchase date
            <input required max={getToday()} type="date" value={purchaseDate} onChange={(event) => setPurchaseDate(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Items / receipt details
            <input required maxLength={250} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Crockery items or receipt number" className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" />
          </label>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
        {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
        {whatsappLink && <a href={whatsappLink} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-medium text-green-700 underline">Open WhatsApp to send confirmation</a>}
        <button type="submit" disabled={saving || !employees.length} className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {saving ? "Saving..." : "Record purchase"}
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="border-b p-5"><h3 className="font-semibold">Purchase history</h3><p className="mt-1 text-xs text-slate-500">Outstanding balances carry forward if the next salary cannot cover the full purchase. Purchases already applied to payroll cannot be deleted.</p></div>
        {purchaseActionError && <p role="alert" className="border-b px-5 py-3 text-sm text-rose-700">{purchaseActionError}</p>}
        {purchaseActionMessage && <p role="status" className="border-b px-5 py-3 text-sm text-emerald-700">{purchaseActionMessage}</p>}
        {error && !purchases.length && <p role="alert" className="p-5 text-sm text-rose-700">{error}</p>}
        {loading ? <p className="p-8 text-center text-sm text-slate-500">Loading purchases...</p> : purchases.length
          ? <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Purchase</th><th className="px-5 py-3">Date</th><th className="px-5 py-3">Next salary</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Outstanding</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Action</th></tr></thead>
              <tbody className="divide-y">{purchases.map((purchase) => <tr key={purchase._id}>
                <td className="px-5 py-3 font-medium">{purchase.employeeName}</td>
                <td className="px-5 py-3 text-slate-600">{purchase.description}</td>
                <td className="px-5 py-3 text-slate-500">{purchase.purchaseDate}</td>
                <td className="px-5 py-3 text-slate-500">{purchase.deductionMonth}</td>
                <td className="px-5 py-3">{formatCurrency(purchase.amount)}</td>
                <td className="px-5 py-3 font-medium">{formatCurrency(purchase.remainingAmount)}</td>
                <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${purchase.status === "Outstanding" ? "bg-amber-50 text-amber-700" : purchase.status === "Deducted" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{purchase.status}</span></td>
                <td className="px-5 py-3"><button type="button" onClick={() => void deletePurchase(purchase)} disabled={Boolean(deletingPurchaseId) || purchase.status !== "Outstanding" || purchase.remainingAmount !== purchase.amount} title={purchase.status === "Outstanding" && purchase.remainingAmount === purchase.amount ? "Delete purchase" : "Only purchases with no payroll deductions can be deleted"} aria-label={`Delete purchase ${purchase.description} for ${purchase.employeeName}`} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 size={14} />{deletingPurchaseId === purchase._id ? "Deleting..." : "Delete"}</button></td>
              </tr>)}</tbody>
            </table>
          </div>
          : <p className="p-8 text-center text-sm text-slate-500">No employee purchases recorded yet.</p>}
      </div>
    </section>
  );
}
