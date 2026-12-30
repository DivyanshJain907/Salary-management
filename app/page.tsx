"use client";

import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  Download,
  FileText,
  LayoutDashboard,
  Menu,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  Settings,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import InstallAppButton from "@/components/InstallAppButton";
import BranchClosureControl from "@/components/BranchClosureControl";
import EmployeePurchases from "@/components/EmployeePurchases";
import { calculateLeaveDeduction, countDeductibleLeaveDays, countPresentDays, type BranchClosureRecord } from "@/lib/salary";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Employee = {
  _id?: string;
  employeeId?: string;
  name: string;
  role: string;
  phone?: string;
  whatsappOptIn?: boolean;
  salary?: number;
  joiningDate?: string;
  totalLeaveAllowance?: number;
  primaryBranchId?: string | null;
  assignedBranchIds?: string[];
  leaveDays?: number;
  unpaidLeaveDays?: number;
  leaveDeduction?: number;
  salaryForMonth?: number;
  adjustedSalary?: number;
  amount: string;
  status: string;
  initials: string;
  color: string;
};
type AttendanceFormData = {
  employeeName: string;
  date: string;
  status: "Present" | "Absent" | "Half day";
  note: string;
  branchId: string | null;
};
type SalaryBalance = { employeeName: string; remainingSalary: number };
type DashboardCarryForward = { employeeName: string; carryForwardDeduction: number; purchaseDeduction?: number };
type TodayPresenceSummary = {
  date: string;
  totalPresent: number;
  branches: Array<{ branchId: string; name: string; presentCount: number; employeeNames: string[] }>;
};
type AdminNotification = { _id: string; title: string; message: string; createdAt: string; readAt: string | null };
type ReportPeriodData = {
  payments: Array<{ employeeName: string; amount: number; date: string; method: string; status: string }>;
  advances: Array<{ employeeName: string; amount: number; date: string; purpose: string; method: string; status: string }>;
  attendance: Array<{ employeeName: string; date: string; status: string }>;
  expenses: Array<{ category: string; amount: number; date: string; description: string; status: string }>;
  ledger: Array<{
    employeeName: string;
    salary: number;
    presentDays: number;
    leaveDays: number;
    unpaidLeaveDays: number;
    leaveDeduction: number;
    netSalary: number;
    totalAdvances: number;
    totalPayments: number;
    purchaseDeduction: number;
    totalPurchaseBalance: number;
    remainingSalary: number;
  }>;
};
type ReportSearchResult = {
  category: string;
  month: string;
  employeeName: string;
  description: string;
  amount: number | null;
  date: string;
  status: string;
  searchText: string;
};
const getReportSearchText = (values: Array<string | number | null | undefined>) => values
  .flatMap((value) => value === null || value === undefined
    ? []
    : typeof value === "number"
      ? [String(value), value.toLocaleString("en-IN")]
      : [value])
  .join(" ")
  .toLowerCase();
const getAttendanceDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const getAttendanceMonth = (date: Date) => getAttendanceDate(date).slice(0, 7);
const getPreviousPayrollMonth = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const previousMonth = new Date(Date.UTC(year, monthNumber - 2, 1));
  return `${previousMonth.getUTCFullYear()}-${String(previousMonth.getUTCMonth() + 1).padStart(2, "0")}`;
};
const getAttendanceWeekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
const navGroups = [
  { label: "MAIN", items: [{ label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "PEOPLE",
    items: [
      { label: "All employees", icon: Users },
      { label: "Attendance & leave", icon: CalendarDays },
      { label: "Today's presence", icon: Users },
    ],
  },
  {
    label: "PAYROLL",
    items: [
      { label: "Advances", icon: WalletCards },
      { label: "Employee purchases", icon: ReceiptIndianRupee },
      { label: "Payments", icon: CreditCard },
      { label: "Employee ledger", icon: FileText },
    ],
  },
  {
    label: "FINANCIALS",
    items: [
      { label: "Staff expenses", icon: CircleDollarSign },
      { label: "Reports & analytics", icon: BarChart },
    ],
  },
];

function StatCard({ title, value, description, icon: Icon, tone }: { title: string; value: string; description: string; icon: typeof Users; tone: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-500 via-indigo-400 to-violet-400 opacity-80" />
      <div className="flex items-center">
        <div className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ring-black/5 ${tone}`}><Icon size={20} /></div>
      </div>
      <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-2 text-xs text-slate-500">{description}</p>
    </div>
  );
}

export default function Home() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [active, setActive] = useState("Dashboard");
  const [selectedDashboardMonth, setSelectedDashboardMonth] = useState(() => getAttendanceMonth(new Date()));
  const [dashboardPayments, setDashboardPayments] = useState<Array<{ employeeName: string; amount: number; date: string; method: string; status: string }>>([]);
  const [dashboardAdvances, setDashboardAdvances] = useState<Array<{ employeeName: string; amount: number; date: string; purpose: string; method: string; status: string }>>([]);
  const [dashboardCarryForwards, setDashboardCarryForwards] = useState<DashboardCarryForward[]>([]);
  const [dashboardAttendance, setDashboardAttendance] = useState<Array<{ employeeName: string; date: string; status: string; branchId?: string | null }>>([]);
  const [dashboardClosures, setDashboardClosures] = useState<BranchClosureRecord[]>([]);
  const [closureDate, setClosureDate] = useState(() => getAttendanceDate(new Date()));
  const [dashboardExpenses, setDashboardExpenses] = useState<Array<{ category: string; amount: number; date: string; description: string; status: string }>>([]);
  const [loadedDashboardMonth, setLoadedDashboardMonth] = useState("");
  const [dashboardErrorMonth, setDashboardErrorMonth] = useState("");
  const [dashboardRefreshVersion, setDashboardRefreshVersion] = useState(0);
  const dashboardLoading = selectedDashboardMonth !== loadedDashboardMonth && selectedDashboardMonth !== dashboardErrorMonth;
  const [selectedReportMonth, setSelectedReportMonth] = useState(() => getAttendanceMonth(new Date()));
  const [reportPeriod, setReportPeriod] = useState<ReportPeriodData | null>(null);
  const [previousReportPeriod, setPreviousReportPeriod] = useState<ReportPeriodData | null>(null);
  const [reportRefreshVersion, setReportRefreshVersion] = useState(0);
  const [loadedReportKey, setLoadedReportKey] = useState("");
  const [reportErrorKey, setReportErrorKey] = useState("");
  const [query, setQuery] = useState("");
  const [showPayroll, setShowPayroll] = useState(false);
  const [payrollPaymentMethod, setPayrollPaymentMethod] = useState("Bank transfer");
  const [savingPayroll, setSavingPayroll] = useState(false);
  const [panel, setPanel] = useState<string | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [storedEmployees, setStoredEmployees] = useState<Employee[]>([]);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [employeeForm, setEmployeeForm] = useState({ employeeId: "", name: "", role: "", phone: "", salary: "", joiningDate: "", totalLeaveAllowance: "", whatsappOptIn: false, primaryBranchId: "" });
  const [branches, setBranches] = useState<Array<{ _id: string; name: string; weeklyOffDay?: string | null }>>([]);
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [showAttendanceForm, setShowAttendanceForm] = useState(false);
  const [editingAttendance, setEditingAttendance] = useState(false);
  const [attendanceForm, setAttendanceForm] = useState<AttendanceFormData>({ employeeName: "", date: new Date().toISOString().slice(0, 10), status: "Present", note: "", branchId: null });
  const [attendanceRecords, setAttendanceRecords] = useState<Array<{ _id: string; employeeName: string; date: string; status: string; note?: string; branchId?: string | null }>>([]);
  const [attendanceClosures, setAttendanceClosures] = useState<BranchClosureRecord[]>([]);
  const [todayPresence, setTodayPresence] = useState<TodayPresenceSummary | null>(null);
  const [todayPresenceLoading, setTodayPresenceLoading] = useState(false);
  const [todayPresenceError, setTodayPresenceError] = useState("");
  const [todayPresenceRefresh, setTodayPresenceRefresh] = useState(0);
  const [attendanceEmployeeName, setAttendanceEmployeeName] = useState("");
  const attendanceSelectedEmployee = storedEmployees.find((employee) => employee.name === attendanceEmployeeName);
  const attendanceSelectedBranchId = attendanceSelectedEmployee?.primaryBranchId || attendanceSelectedEmployee?.assignedBranchIds?.[0] || null;
  const attendanceSelectedBranch = branches.find((branch) => branch._id === attendanceSelectedBranchId);
  const weeklyOffDay = attendanceSelectedBranch?.weeklyOffDay || null;
  const [attendanceCalendarMonth, setAttendanceCalendarMonth] = useState(() => getAttendanceMonth(new Date()));
  const [selectedAttendanceDate, setSelectedAttendanceDate] = useState(() => getAttendanceDate(new Date()));
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [showAdvanceForm, setShowAdvanceForm] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({ employeeName: "", amount: "", date: new Date().toISOString().slice(0, 10), purpose: "", method: "Cash" });
  const [advanceRecords, setAdvanceRecords] = useState<Array<{ _id: string; employeeName: string; amount: number; date: string; purpose: string; method: string; status: string }>>([]);
  const [selectedAdvanceEmployee, setSelectedAdvanceEmployee] = useState("");
  const [savingAdvance, setSavingAdvance] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ employeeName: "", amount: "", date: new Date().toISOString().slice(0, 10), method: "Bank transfer", reference: "" });
  const [paymentRecords, setPaymentRecords] = useState<Array<{ _id: string; employeeName: string; amount: number; date: string; method: string; reference?: string; status: string }>>([]);
  const [selectedPaymentEmployee, setSelectedPaymentEmployee] = useState("");
  const [selectedPaymentMonth, setSelectedPaymentMonth] = useState(() => getAttendanceMonth(new Date()));
  const [currentPaymentBalances, setCurrentPaymentBalances] = useState<SalaryBalance[]>([]);
  const [previousPaymentBalances, setPreviousPaymentBalances] = useState<SalaryBalance[]>([]);
  const [loadedPaymentBalanceMonth, setLoadedPaymentBalanceMonth] = useState("");
  const [loadedPaymentBalanceVersion, setLoadedPaymentBalanceVersion] = useState(-1);
  const [paymentBalanceErrorKey, setPaymentBalanceErrorKey] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [ledgerRecords, setLedgerRecords] = useState<Array<{ employeeName: string; salary: number; leaveAllowance: number; attendanceMonth: string; presentDays: number; totalAttendanceDays: number; leaveDays: number; unpaidLeaveDays: number; leaveDeduction: number; netSalary: number; totalAdvances: number; totalPayments: number; totalPurchaseBalance: number; purchaseDeduction: number; carryForwardDeduction: number; advanceBalance: number; remainingSalary: number; transactions: Array<{ type: string; amount: number; date: string; description: string; status: string }> }>>([]);
  const [payrollClosures, setPayrollClosures] = useState<BranchClosureRecord[]>([]);
  const [selectedLedgerEmployee, setSelectedLedgerEmployee] = useState("");
  const [selectedLedgerMonth, setSelectedLedgerMonth] = useState(() => getAttendanceMonth(new Date()));
  const [loadedLedgerMonth, setLoadedLedgerMonth] = useState("");
  const [ledgerErrorMonth, setLedgerErrorMonth] = useState("");
  const loadingLedger = selectedLedgerMonth !== loadedLedgerMonth && selectedLedgerMonth !== ledgerErrorMonth;
  const paymentBalanceKey = `${selectedPaymentMonth}:${dashboardRefreshVersion}`;
  const paymentBalanceLoading = paymentBalanceErrorKey !== paymentBalanceKey
    && (selectedPaymentMonth !== loadedPaymentBalanceMonth || dashboardRefreshVersion !== loadedPaymentBalanceVersion);
  const paymentBalanceError = paymentBalanceErrorKey === paymentBalanceKey;
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<{ _id: string; category: string; amount: number; date: string; description: string; status: string } | null>(null);
  const [expenseForm, setExpenseForm] = useState({ category: "Travel", amount: "", date: new Date().toISOString().slice(0, 10), description: "", status: "Pending" });
  const [expenseRecords, setExpenseRecords] = useState<Array<{ _id: string; category: string; amount: number; date: string; description: string; status: string }>>([]);
  const [savingExpense, setSavingExpense] = useState(false);
  const [auditLogs, setAuditLogs] = useState<Array<{ _id: string; action: string; entity: string; details: string; actor: string; createdAt: string }>>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationError, setNotificationError] = useState("");
  const [settingsForm, setSettingsForm] = useState({ companyName: "Jain Sales Corporation", adminEmail: "", currency: "INR", payrollDay: "30" });
  const [savingSettings, setSavingSettings] = useState(false);
  const totalAmount = (records: Array<{ amount: number }>) => records.reduce((sum, record) => sum + record.amount, 0);
  const payrollMonth = getAttendanceMonth(new Date());
  const previousPaymentMonth = getPreviousPayrollMonth(selectedPaymentMonth);
  const previousReportMonth = getPreviousPayrollMonth(selectedReportMonth);
  const reportKey = `${selectedReportMonth}:${reportRefreshVersion}:${dashboardRefreshVersion}`;
  const reportLoading = loadedReportKey !== reportKey && reportErrorKey !== reportKey;
  const reportError = reportErrorKey === reportKey;
  const allEmployees = useMemo(() => storedEmployees.map((employee) => {
    const paid = paymentRecords.filter((payment) => payment.employeeName === employee.name).reduce((total, payment) => total + payment.amount, 0);
    const advances = advanceRecords.filter((advance) => advance.employeeName === employee.name).reduce((total, advance) => total + advance.amount, 0);
    const employeeAttendance = attendanceRecords.filter((record) => record.employeeName === employee.name && record.date.startsWith(payrollMonth));
    const leaveDays = countDeductibleLeaveDays(
      employeeAttendance,
      payrollClosures,
      employee.primaryBranchId || branches[0]?._id,
      employee.joiningDate,
    );
    const { salaryForMonth, unpaidLeaveDays, leaveDeduction } = calculateLeaveDeduction(
      employee.salary || 0,
      employee.totalLeaveAllowance || 0,
      leaveDays,
      payrollMonth,
      employee.joiningDate,
    );
    const adjustedSalary = Math.max(salaryForMonth - leaveDeduction, 0);
    return {
      ...employee,
      amount: employee.amount || `₹${(employee.salary || 0).toLocaleString("en-IN")}`,
      status: paid + advances >= adjustedSalary && paid + advances > 0 ? "Paid" : paid + advances > 0 ? "Partial" : employee.status,
      leaveDays,
      unpaidLeaveDays,
      leaveDeduction,
      salaryForMonth,
      adjustedSalary,
      initials: employee.initials || employee.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
      color: employee.color || "bg-blue-100 text-blue-700",
    };
  }), [advanceRecords, attendanceRecords, branches, payrollClosures, payrollMonth, paymentRecords, storedEmployees]);
  const filteredEmployees = useMemo(() => allEmployees.filter((employee) => employee.name.toLowerCase().includes(query.toLowerCase()) || employee.role.toLowerCase().includes(query.toLowerCase())), [allEmployees, query]);
  const filteredAdvanceRecords = useMemo(
    () => selectedAdvanceEmployee ? advanceRecords.filter((record) => record.employeeName === selectedAdvanceEmployee) : advanceRecords,
    [advanceRecords, selectedAdvanceEmployee],
  );
  const filteredPaymentRecords = useMemo(
    () => selectedPaymentEmployee ? paymentRecords.filter((record) => record.employeeName === selectedPaymentEmployee) : paymentRecords,
    [paymentRecords, selectedPaymentEmployee],
  );
  const paymentBalanceSummary = useMemo(() => {
    const filterForEmployee = (record: SalaryBalance) => !selectedPaymentEmployee || record.employeeName === selectedPaymentEmployee;
    const currentDue = currentPaymentBalances.filter(filterForEmployee).reduce((total, record) => total + record.remainingSalary, 0);
    const previousDue = previousPaymentBalances
      .filter(filterForEmployee)
      .filter((record) => {
        const employee = storedEmployees.find((item) => item.name === record.employeeName);
        return !employee?.joiningDate || employee.joiningDate.slice(0, 7) <= previousPaymentMonth;
      })
      .reduce((total, record) => total + record.remainingSalary, 0);
    return { currentDue, previousDue, totalDue: currentDue + previousDue };
  }, [currentPaymentBalances, previousPaymentBalances, previousPaymentMonth, selectedPaymentEmployee, storedEmployees]);
  const reportTotals = useMemo(() => {
    if (!reportPeriod || !previousReportPeriod) return null;
    const aggregate = (period: ReportPeriodData) => ({
      netPayroll: period.ledger.reduce((total, record) => total + record.netSalary, 0),
      salaryPaid: period.payments.reduce((total, record) => total + record.amount, 0),
      salaryDue: period.ledger.reduce((total, record) => total + record.remainingSalary, 0),
      purchaseDeductions: period.ledger.reduce((total, record) => total + record.purchaseDeduction, 0),
      advances: period.advances.reduce((total, record) => total + record.amount, 0),
      expenses: period.expenses.reduce((total, record) => total + record.amount, 0),
      presentDays: countPresentDays(period.attendance),
      absentAndLeaveDays: period.attendance.reduce(
        (total, record) => total + (record.status === "Half day" ? 0.5 : ["Absent", "Leave"].includes(record.status) ? 1 : 0),
        0,
      ),
    });
    return { current: aggregate(reportPeriod), previous: aggregate(previousReportPeriod) };
  }, [previousReportPeriod, reportPeriod]);
  const reportTrendData = useMemo(() => reportTotals ? [
    { month: previousReportMonth, ...reportTotals.previous },
    { month: selectedReportMonth, ...reportTotals.current },
  ] : [], [previousReportMonth, reportTotals, selectedReportMonth]);
  const reportSearchResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term || !reportPeriod || !previousReportPeriod) return [];

    const periods = [
      { month: selectedReportMonth, period: reportPeriod },
      { month: previousReportMonth, period: previousReportPeriod },
    ];
    const results: ReportSearchResult[] = [];
    for (const { month, period } of periods) {
      for (const record of period.ledger) {
        const description = `Base salary ${record.salary}; leave deduction ${record.leaveDeduction}; net salary ${record.netSalary}; paid ${record.totalPayments}; advances ${record.totalAdvances}; employee purchases ${record.purchaseDeduction}; purchase balance ${record.totalPurchaseBalance}; remaining ${record.remainingSalary}`;
        results.push({
          category: "Payroll",
          month,
          employeeName: record.employeeName,
          description,
          amount: record.netSalary,
          date: month,
          status: "Payroll",
          searchText: getReportSearchText([month, record.employeeName, description, record.salary, record.leaveDeduction, record.netSalary, record.totalPayments, record.totalAdvances, record.purchaseDeduction, record.totalPurchaseBalance, record.remainingSalary]),
        });
      }
      for (const record of period.payments) {
        results.push({
          category: "Payment",
          month,
          employeeName: record.employeeName,
          description: record.method,
          amount: record.amount,
          date: record.date,
          status: record.status,
          searchText: getReportSearchText([month, record.employeeName, record.method, record.amount, record.date, record.status]),
        });
      }
      for (const record of period.advances) {
        const description = `${record.purpose} (${record.method})`;
        results.push({
          category: "Advance",
          month,
          employeeName: record.employeeName,
          description,
          amount: record.amount,
          date: record.date,
          status: record.status,
          searchText: getReportSearchText([month, record.employeeName, description, record.amount, record.date, record.status]),
        });
      }
      for (const record of period.attendance) {
        results.push({
          category: "Attendance",
          month,
          employeeName: record.employeeName,
          description: "Attendance record",
          amount: null,
          date: record.date,
          status: record.status,
          searchText: getReportSearchText([month, record.employeeName, record.date, record.status]),
        });
      }
      for (const record of period.expenses) {
        const description = `${record.category}: ${record.description}`;
        results.push({
          category: "Expense",
          month,
          employeeName: "",
          description,
          amount: record.amount,
          date: record.date,
          status: record.status,
          searchText: getReportSearchText([month, description, record.amount, record.date, record.status]),
        });
      }
    }

    return results.filter((result) => result.searchText.includes(term));
  }, [previousReportMonth, previousReportPeriod, query, reportPeriod, selectedReportMonth]);
  const dashboardEmployees = useMemo(() => storedEmployees.map((employee) => {
    const paid = dashboardPayments.filter((payment) => payment.employeeName === employee.name).reduce((total, payment) => total + payment.amount, 0);
    const advances = dashboardAdvances.filter((advance) => advance.employeeName === employee.name).reduce((total, advance) => total + advance.amount, 0);
    const financialAdjustments = dashboardCarryForwards.find((record) => record.employeeName === employee.name);
    const carryForward = financialAdjustments?.carryForwardDeduction || 0;
    const purchaseDeduction = financialAdjustments?.purchaseDeduction || 0;
    const employeeAttendance = dashboardAttendance.filter((record) => record.employeeName === employee.name && record.date.startsWith(selectedDashboardMonth));
    const leaveDays = countDeductibleLeaveDays(
      employeeAttendance,
      dashboardClosures,
      employee.primaryBranchId || branches[0]?._id,
      employee.joiningDate,
    );
    const { salaryForMonth, leaveDeduction } = calculateLeaveDeduction(
      employee.salary || 0,
      employee.totalLeaveAllowance || 0,
      leaveDays,
      selectedDashboardMonth,
      employee.joiningDate,
    );
    const adjustedSalary = Math.max(salaryForMonth - leaveDeduction, 0);
    const remainingSalary = Math.max(adjustedSalary - carryForward - paid - advances - purchaseDeduction, 0);
    return {
      ...employee,
      amount: employee.amount || `₹${(employee.salary || 0).toLocaleString("en-IN")}`,
      status: remainingSalary === 0 && adjustedSalary > 0 ? "Paid" : paid + advances + carryForward + purchaseDeduction > 0 ? "Partial" : employee.status,
      salaryForMonth,
      adjustedSalary,
      remainingSalary,
      initials: employee.initials || employee.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
      color: employee.color || "bg-blue-100 text-blue-700",
    };
  }), [branches, dashboardAdvances, dashboardAttendance, dashboardCarryForwards, dashboardClosures, dashboardPayments, selectedDashboardMonth, storedEmployees]);
  const dashboardFilteredEmployees = useMemo(() => dashboardEmployees.filter((employee) => employee.name.toLowerCase().includes(query.toLowerCase()) || employee.role.toLowerCase().includes(query.toLowerCase())), [dashboardEmployees, query]);
  const openWhatsAppMessage = (employeeName: string, message: string) => {
    const employee = allEmployees.find((item) => item.name === employeeName);
    if (!employee?.phone || !employee.whatsappOptIn) return;
    const digits = employee.phone.replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  };
  const totalSalary = useMemo(() => dashboardEmployees.reduce((total, employee) => total + employee.salaryForMonth, 0), [dashboardEmployees]);
  const totalPendingSalary = useMemo(() => dashboardEmployees.reduce((total, employee) => total + employee.remainingSalary, 0), [dashboardEmployees]);
  const totalPaymentAmount = useMemo(() => totalAmount(dashboardPayments), [dashboardPayments]);
  const totalAdvanceAmount = useMemo(() => totalAmount(dashboardAdvances), [dashboardAdvances]);
  const totalPaid = useMemo(() => totalPaymentAmount + totalAdvanceAmount, [totalAdvanceAmount, totalPaymentAmount]);
  const salaryOverviewData = useMemo(() => [
    { name: "Paid", value: totalPaid },
    { name: "Pending", value: totalPendingSalary },
  ], [totalPaid, totalPendingSalary]);
  const attendanceCalendarDays = useMemo(() => {
    const [year, month] = attendanceCalendarMonth.split("-").map(Number);
    const firstDayOffset = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: firstDayOffset + daysInMonth }, (_, index) =>
      index < firstDayOffset ? "" : `${attendanceCalendarMonth}-${String(index - firstDayOffset + 1).padStart(2, "0")}`,
    );
  }, [attendanceCalendarMonth]);
  const attendanceByDate = useMemo(() => {
    const recordsByDate = new Map<string, typeof attendanceRecords[number]>();
    const joiningDate = storedEmployees.find((employee) => employee.name === attendanceEmployeeName)?.joiningDate;
    for (const record of attendanceRecords) {
      if (
        record.employeeName === attendanceEmployeeName
        && record.date.startsWith(attendanceCalendarMonth)
        && (!joiningDate || record.date >= joiningDate)
        && !recordsByDate.has(record.date)
      ) {
        recordsByDate.set(record.date, record);
      }
    }
    return recordsByDate;
  }, [attendanceRecords, attendanceCalendarMonth, attendanceEmployeeName, storedEmployees]);
  const selectedAttendanceRecord = attendanceByDate.get(selectedAttendanceDate);
  const selectedDateIsWeeklyOff = Boolean(weeklyOffDay && getAttendanceWeekday(selectedAttendanceDate) === weeklyOffDay);
  const selectedDateIsStoreClosure = attendanceClosures.some(
    (closure) => closure.date === selectedAttendanceDate && closure.branchId === attendanceSelectedBranchId,
  );
  const logout = async () => {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) {
      showToast("Unable to sign out");
      return;
    }
    setPanel(null);
    setAuthenticated(false);
  };
  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 3000);
  };
  const openPanel = (name: string) => {
    setPanel(name);
    if (name !== "Notifications") return;
    void (async () => {
      try {
        const response = await fetch("/api/notifications");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load notifications");
        setNotifications(Array.isArray(result.notifications) ? result.notifications : []);
        setUnreadNotificationCount(Number(result.unreadCount) || 0);
        setNotificationError("");
        if (result.unreadCount > 0) {
          const readResponse = await fetch("/api/notifications", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ markAllRead: true }),
          });
          const readResult = await readResponse.json();
          if (!readResponse.ok) throw new Error(readResult.error || "Unable to mark notifications as read");
          setNotifications((current) => current.map((notification) => ({
            ...notification,
            readAt: notification.readAt || readResult.readAt,
          })));
          setUnreadNotificationCount(0);
        }
      } catch (error) {
        setNotificationError(error instanceof Error ? error.message : "Unable to load notifications");
      }
    })();
  };
  const refreshLedger = async () => {
    const response = await fetch(`/api/ledger?month=${encodeURIComponent(selectedLedgerMonth)}`);
    if (!response.ok) throw new Error("Unable to load employee ledger");
    const records = await response.json();
    setLedgerRecords(records);
    setLoadedLedgerMonth(selectedLedgerMonth);
    setLedgerErrorMonth("");
    setSelectedLedgerEmployee((current) => records.some((record: { employeeName: string }) => record.employeeName === current) ? current : records[0]?.employeeName || "");
    setDashboardRefreshVersion((current) => current + 1);
  };
  useEffect(() => {
    fetch("/api/auth/session")
      .then((response) => response.json())
      .then((result) => setAuthenticated(result.authenticated))
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthLoading(false));
  }, []);
  useEffect(() => {
    if (!authenticated || panel === "Notifications") return;
    let isCurrent = true;
    const refreshNotifications = async () => {
      try {
        const response = await fetch("/api/notifications");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load notifications");
        if (!isCurrent) return;
        setNotifications(Array.isArray(result.notifications) ? result.notifications : []);
        setUnreadNotificationCount(Number(result.unreadCount) || 0);
        setNotificationError("");
      } catch (error) {
        if (isCurrent) setNotificationError(error instanceof Error ? error.message : "Unable to load notifications");
      }
    };
    void refreshNotifications();
    const timer = window.setInterval(() => { void refreshNotifications(); }, 15_000);
    return () => {
      isCurrent = false;
      window.clearInterval(timer);
    };
  }, [authenticated, panel]);
  useEffect(() => {
    if (!authenticated) return;
    fetch("/api/attendance/branches?all=true")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load stores");
        return response.json();
      })
      .then((items) => setBranches(Array.isArray(items) ? items.map((item: { _id: string; name: string; weeklyOffDay?: string | null }) => ({
        _id: item._id,
        name: item.name,
        weeklyOffDay: item.weeklyOffDay || null,
      })) : []))
      .catch(() => setBranches([]));
    fetch("/api/employees")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load employees");
        return response.json();
      })
      .then((employees) => {
        setStoredEmployees(employees);
        const employeeName = employees[0]?.name;
        setAttendanceEmployeeName((current) => current || employeeName || "");
        if (!employeeName) return;
        setAttendanceForm((current) => current.employeeName ? current : { ...current, employeeName });
        setAdvanceForm((current) => current.employeeName ? current : { ...current, employeeName });
        setPaymentForm((current) => current.employeeName ? current : { ...current, employeeName });
      })
      .catch(() => showToast("Connect MongoDB to load saved employees"));
    fetch("/api/attendance", { method: "PATCH" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to update old attendance statuses");
        const attendanceResponse = await fetch("/api/attendance");
        if (!attendanceResponse.ok) throw new Error("Unable to load attendance");
        return attendanceResponse.json();
      })
      .then(setAttendanceRecords)
      .catch(() => showToast("Unable to update or load saved attendance"));
    fetch("/api/advances")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load advances");
        return response.json();
      })
      .then(setAdvanceRecords)
      .catch(() => showToast("Unable to load saved advances"));
    fetch("/api/payments")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load payments");
        return response.json();
      })
      .then(setPaymentRecords)
      .catch(() => showToast("Unable to load saved payments"));
    fetch("/api/expenses")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load expenses");
        return response.json();
      })
      .then(setExpenseRecords)
      .catch(() => showToast("Unable to load saved expenses"));
    fetch("/api/audit-logs")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load audit logs");
        return response.json();
      })
      .then(setAuditLogs)
      .catch(() => showToast("Unable to load audit logs"));
    fetch("/api/settings")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load settings");
        return response.json();
      })
      .then((settings) => setSettingsForm({ companyName: settings.companyName, adminEmail: settings.adminEmail, currency: settings.currency, payrollDay: String(settings.payrollDay) }))
      .catch(() => showToast("Unable to load settings"));
  }, [authenticated]);
  useEffect(() => {
    if (!authenticated || active !== "Dashboard") return;
    let isCurrent = true;
    const query = `?month=${encodeURIComponent(selectedDashboardMonth)}`;
    Promise.all([
      fetch(`/api/payments${query}`),
      fetch(`/api/advances${query}`),
      fetch(`/api/attendance${query}`),
      fetch(`/api/expenses${query}`),
      fetch(`/api/branch-closures?month=${encodeURIComponent(selectedDashboardMonth)}`),
      fetch(`/api/ledger${query}`),
    ])
      .then(async ([paymentsResponse, advancesResponse, attendanceResponse, expensesResponse, closuresResponse, ledgerResponse]) => {
        if (!paymentsResponse.ok || !advancesResponse.ok || !attendanceResponse.ok || !expensesResponse.ok || !closuresResponse.ok || !ledgerResponse.ok) {
          throw new Error("Unable to load dashboard data for the selected month");
        }
        const [payments, advances, attendance, expenses, closures, ledger] = await Promise.all([
          paymentsResponse.json(),
          advancesResponse.json(),
          attendanceResponse.json(),
          expensesResponse.json(),
          closuresResponse.json(),
          ledgerResponse.json(),
        ]);
        if (!isCurrent) return;
        setDashboardPayments(payments);
        setDashboardAdvances(advances);
        setDashboardCarryForwards(ledger);
        setDashboardAttendance(attendance);
        setDashboardClosures(closures);
        setDashboardExpenses(expenses);
        setLoadedDashboardMonth(selectedDashboardMonth);
        setDashboardErrorMonth("");
      })
      .catch(() => {
        if (!isCurrent) return;
        setDashboardErrorMonth(selectedDashboardMonth);
        showToast("Unable to load dashboard data for the selected month");
      });
    return () => { isCurrent = false; };
  }, [active, authenticated, dashboardRefreshVersion, selectedDashboardMonth]);
  useEffect(() => {
    if (!authenticated) return;
    let isCurrent = true;
    fetch(`/api/branch-closures?month=${encodeURIComponent(payrollMonth)}`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load current payroll closures");
        if (isCurrent) setPayrollClosures(Array.isArray(result) ? result : []);
      })
      .catch((error) => {
        if (isCurrent) showToast(error instanceof Error ? error.message : "Unable to load current payroll closures");
      });
    return () => { isCurrent = false; };
  }, [authenticated, payrollMonth]);
  useEffect(() => {
      if (!authenticated || active !== "Reports & analytics") return;
      let isCurrent = true;
      const loadReportPeriod = async (month: string): Promise<ReportPeriodData> => {
        const query = `?month=${encodeURIComponent(month)}`;
        const [paymentsResponse, advancesResponse, attendanceResponse, expensesResponse, ledgerResponse] = await Promise.all([
          fetch(`/api/payments${query}`),
          fetch(`/api/advances${query}`),
          fetch(`/api/attendance${query}`),
          fetch(`/api/expenses${query}`),
          fetch(`/api/ledger${query}`),
        ]);
        if (!paymentsResponse.ok || !advancesResponse.ok || !attendanceResponse.ok || !expensesResponse.ok || !ledgerResponse.ok) {
          throw new Error(`Unable to load report data for ${month}`);
        }
        const [payments, advances, attendance, expenses, ledger] = await Promise.all([
          paymentsResponse.json() as Promise<ReportPeriodData["payments"]>,
          advancesResponse.json() as Promise<ReportPeriodData["advances"]>,
          attendanceResponse.json() as Promise<ReportPeriodData["attendance"]>,
          expensesResponse.json() as Promise<ReportPeriodData["expenses"]>,
          ledgerResponse.json() as Promise<ReportPeriodData["ledger"]>,
        ]);
        return { payments, advances, attendance, expenses, ledger };
      };
      Promise.all([loadReportPeriod(selectedReportMonth), loadReportPeriod(previousReportMonth)])
        .then(([current, previous]) => {
          if (!isCurrent) return;
          setReportPeriod(current);
          setPreviousReportPeriod(previous);
          setLoadedReportKey(`${selectedReportMonth}:${reportRefreshVersion}:${dashboardRefreshVersion}`);
          setReportErrorKey("");
        })
        .catch(() => {
          if (!isCurrent) return;
          setReportErrorKey(`${selectedReportMonth}:${reportRefreshVersion}:${dashboardRefreshVersion}`);
          showToast("Unable to load reports for the selected month");
        });
      return () => { isCurrent = false; };
  }, [active, authenticated, dashboardRefreshVersion, previousReportMonth, reportRefreshVersion, selectedReportMonth]);
  useEffect(() => {
    if (!authenticated || active !== "Attendance & leave") return;
    let isCurrent = true;
    const closuresUrl = `/api/branch-closures?month=${encodeURIComponent(attendanceCalendarMonth)}`;
    Promise.all([fetch("/api/attendance"), fetch(closuresUrl)])
      .then(async ([attendanceResponse, closuresResponse]) => {
        if (!attendanceResponse.ok || !closuresResponse.ok) throw new Error("Unable to load attendance settings");
        const [records, closures] = await Promise.all([attendanceResponse.json(), closuresResponse.json()]);
        if (isCurrent) {
          setAttendanceRecords(records);
          setAttendanceClosures(Array.isArray(closures) ? closures : []);
        }
      })
      .catch(() => {
        if (isCurrent) showToast("Unable to refresh attendance records and store closures");
      });
    return () => { isCurrent = false; };
  }, [active, attendanceCalendarMonth, authenticated]);
  useEffect(() => {
      if (!authenticated || active !== "Today's presence") return;
      let isCurrent = true;
      fetch("/api/attendance/today-summary")
        .then(async (response) => {
          if (isCurrent) {
            setTodayPresenceLoading(true);
            setTodayPresenceError("");
          }
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Unable to load today's presence");
          if (isCurrent) setTodayPresence(result as TodayPresenceSummary);
        })
        .catch((error) => {
          if (isCurrent) setTodayPresenceError(error instanceof Error ? error.message : "Unable to load today's presence");
        })
        .finally(() => {
          if (isCurrent) setTodayPresenceLoading(false);
        });
      return () => { isCurrent = false; };
  }, [active, authenticated, todayPresenceRefresh]);
  useEffect(() => {
    if (!authenticated || active !== "Employee ledger") return;
    let isCurrent = true;
    fetch(`/api/ledger?month=${encodeURIComponent(selectedLedgerMonth)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load employee ledger");
        return response.json();
      })
      .then((records) => {
        if (!isCurrent) return;
        setLedgerRecords(records);
        setLoadedLedgerMonth(selectedLedgerMonth);
        setLedgerErrorMonth("");
        setSelectedLedgerEmployee((current) => records.some((record: { employeeName: string }) => record.employeeName === current) ? current : records[0]?.employeeName || "");
      })
      .catch(() => {
        if (isCurrent) {
          setLedgerErrorMonth(selectedLedgerMonth);
          showToast("Unable to refresh employee ledger");
        }
      });
    return () => { isCurrent = false; };
  }, [active, authenticated, selectedLedgerMonth]);
  useEffect(() => {
      if (!authenticated || active !== "Payments") return;
      let isCurrent = true;
      const previousMonth = getPreviousPayrollMonth(selectedPaymentMonth);
      Promise.all([
        fetch(`/api/ledger?month=${encodeURIComponent(selectedPaymentMonth)}`),
        fetch(`/api/ledger?month=${encodeURIComponent(previousMonth)}`),
      ])
        .then(async ([currentResponse, previousResponse]) => {
          if (!currentResponse.ok || !previousResponse.ok) throw new Error("Unable to load salary balances");
          const [currentRecords, previousRecords]: [SalaryBalance[], SalaryBalance[]] = await Promise.all([
            currentResponse.json(),
            previousResponse.json(),
          ]);
          if (isCurrent) {
            setCurrentPaymentBalances(currentRecords);
            setPreviousPaymentBalances(previousRecords);
            setLoadedPaymentBalanceMonth(selectedPaymentMonth);
            setLoadedPaymentBalanceVersion(dashboardRefreshVersion);
            setPaymentBalanceErrorKey("");
          }
        })
        .catch(() => {
          if (isCurrent) {
            setPaymentBalanceErrorKey(`${selectedPaymentMonth}:${dashboardRefreshVersion}`);
            showToast("Unable to load salary balances for the selected month");
          }
        })
      return () => { isCurrent = false; };
  }, [active, authenticated, dashboardRefreshVersion, selectedPaymentMonth]);
  const exportEmployees = () => {
    const csv = ["Month,Employee,Role,Net salary,Status", ...dashboardEmployees.map((employee) => `"${selectedDashboardMonth}","${employee.name}","${employee.role}","${employee.adjustedSalary}","${employee.status}"`)].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    link.download = `salary-activity-${selectedDashboardMonth}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast("Salary activity exported");
  };
  const saveEmployee = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingEmployee(true);
    try {
      const response = await fetch(editingEmployee?._id ? `/api/employees?id=${encodeURIComponent(editingEmployee._id)}` : "/api/employees", {
        method: editingEmployee?._id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(employeeForm),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save employee");
      setStoredEmployees((current) => editingEmployee?._id
        ? current.map((employee) => employee._id === editingEmployee._id ? result : employee)
        : [result, ...current]);
      await refreshLedger();
      setEmployeeForm({ employeeId: "", name: "", role: "", phone: "", salary: "", joiningDate: "", totalLeaveAllowance: "", whatsappOptIn: false, primaryBranchId: "" });
      setShowEmployeeForm(false);
      setEditingEmployee(null);
      showToast("Employee saved to MongoDB");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to save employee");
    } finally {
      setSavingEmployee(false);
    }
  };
  const editEmployee = (employee: Employee) => {
    setEditingEmployee(employee);
    setEmployeeForm({
      employeeId: employee.employeeId || "",
      name: employee.name,
      role: employee.role,
      phone: employee.phone || "",
      salary: String(employee.salary || ""),
      joiningDate: employee.joiningDate || "",
      totalLeaveAllowance: String(employee.totalLeaveAllowance || ""),
      whatsappOptIn: employee.whatsappOptIn === true,
      primaryBranchId: employee.primaryBranchId || branches[0]?._id || "",
    });
    setShowEmployeeForm(true);
  };
  const deleteEmployee = async (employee: Employee) => {
    if (!employee._id || !window.confirm(`Permanently remove ${employee.name}, including their login, attendance, advances, payments, face enrollment, verification events, and employee-specific audit logs? This cannot be undone. Shared payroll-run summaries will remain.`)) return;
    try {
      const response = await fetch(`/api/employees?id=${encodeURIComponent(employee._id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to remove employee");
      setStoredEmployees((current) => current.filter((item) => item._id !== employee._id));
      setAttendanceRecords((current) => current.filter((item) => item.employeeName !== employee.name));
      setAdvanceRecords((current) => current.filter((item) => item.employeeName !== employee.name));
      setPaymentRecords((current) => current.filter((item) => item.employeeName !== employee.name));
      setAuditLogs((current) => current.filter((log) => !(log.entity === "Employee" && log.details.toLowerCase().includes(employee.name.toLowerCase()))));
      setSelectedEmployee(null);
      await refreshLedger();
      showToast("Employee and associated records removed");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to remove employee");
    }
  };
  const openAttendanceForm = (record?: typeof attendanceRecords[number]) => {
    const employeeName = record?.employeeName || attendanceEmployeeName || storedEmployees[0]?.name || "";
    const date = record?.date || selectedAttendanceDate || getAttendanceDate(new Date());
    const existingRecord = record || attendanceRecords.find((item) => item.employeeName === employeeName && item.date === date);
    const employee = storedEmployees.find((item) => item.name === employeeName);
    setAttendanceForm({
      employeeName,
      date,
      status: existingRecord?.status === "Half day" ? "Half day" : existingRecord?.status === "Present" ? "Present" : existingRecord ? "Absent" : "Present",
      note: existingRecord?.note || "",
      branchId: existingRecord ? existingRecord.branchId || null : employee?.primaryBranchId || branches[0]?._id || null,
    });
    setEditingAttendance(Boolean(existingRecord));
    setShowAttendanceForm(true);
  };
  const saveAttendance = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingAttendance(true);
    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      if (result.status === "Leave" || result.status === "Absent" || result.status === "Half day") {
        openWhatsAppMessage(result.employeeName, `*Jain Sales Corporation*\n\nDear ${result.employeeName},\n\n*Attendance Notification*\nYour attendance has been recorded as *${result.status}* for ${result.date}.\n\nIf you believe this record needs correction, please contact the administration team.\n\nRegards,\n*Jain Sales Corporation*`);
      }
      setShowAttendanceForm(false);
      setEditingAttendance(false);
      setAttendanceForm((current) => ({ ...current, note: "" }));
      showToast(editingAttendance ? "Attendance updated" : "Attendance recorded");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to record attendance");
    } finally {
      setSavingAttendance(false);
    }
  };
  const saveAdvance = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingAdvance(true);
    try {
      const response = await fetch("/api/advances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(advanceForm),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save advance");
      setAdvanceRecords((current) => [result, ...current]);
      openWhatsAppMessage(result.employeeName, `*Jain Sales Corporation*\n\nDear ${result.employeeName},\n\n*Advance Payment Confirmation*\nAn advance payment has been recorded in your name.\n\nAmount: *₹${result.amount.toLocaleString("en-IN")}*\nDate: *${result.date}*\nPurpose: *${result.purpose}*\nPayment method: *${result.method}*\n\nPlease contact the administration team if you have any questions.\n\nRegards,\n*Jain Sales Corporation*`);
      setDashboardRefreshVersion((current) => current + 1);
      await refreshLedger();
      setShowAdvanceForm(false);
      setAdvanceForm((current) => ({ ...current, amount: "", purpose: "" }));
      showToast("Advance saved");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to save advance");
    } finally {
      setSavingAdvance(false);
    }
  };
  const savePayment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingPayment(true);
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentForm),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save payment");
      setPaymentRecords((current) => [result, ...current]);
      openWhatsAppMessage(result.employeeName, `*Jain Sales Corporation*\n\nDear ${result.employeeName},\n\n*Salary Payment Confirmation*\nYour salary payment has been successfully recorded.\n\nAmount: *₹${result.amount.toLocaleString("en-IN")}*\nDate: *${result.date}*\nPayment method: *${result.method}*\n${result.reference ? `Reference: *${result.reference}*\\n` : ""}\nThank you for your continued contribution to Jain Sales Corporation.\n\nRegards,\n*Jain Sales Corporation*`);
      await refreshLedger();
      setShowPaymentForm(false);
      setPaymentForm((current) => ({ ...current, amount: "", reference: "" }));
      showToast("Payment recorded");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to save payment");
    } finally {
      setSavingPayment(false);
    }
  };
  const generatePayroll = async () => {
    setSavingPayroll(true);
    try {
      const response = await fetch("/api/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: payrollMonth, paymentMethod: payrollPaymentMethod }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create payroll run");
      setPaymentRecords((current) => [...result.payments, ...current]);
      await refreshLedger();
      setShowPayroll(false);
      showToast(`Payroll run created for ${payrollMonth}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to create payroll run");
    } finally {
      setSavingPayroll(false);
    }
  };
  const saveExpense = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingExpense(true);
    try {
      const response = await fetch(editingExpense ? `/api/expenses?id=${encodeURIComponent(editingExpense._id)}` : "/api/expenses", {
        method: editingExpense ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(expenseForm),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save expense");
      setExpenseRecords((current) => editingExpense ? current.map((expense) => expense._id === editingExpense._id ? result : expense) : [result, ...current]);
      setShowExpenseForm(false);
      setEditingExpense(null);
      setExpenseForm((current) => ({ ...current, amount: "", description: "", status: "Pending" }));
      showToast("Expense saved");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to save expense");
    } finally {
      setSavingExpense(false);
    }
  };
  const editExpense = (expense: typeof expenseRecords[number]) => {
    setEditingExpense(expense);
    setExpenseForm({ category: expense.category, amount: String(expense.amount), date: expense.date, description: expense.description, status: expense.status });
    setShowExpenseForm(true);
  };
  const deleteExpense = async (expense: typeof expenseRecords[number]) => {
    if (!window.confirm(`Remove this ${expense.category} expense?`)) return;
    try {
      const response = await fetch(`/api/expenses?id=${encodeURIComponent(expense._id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to remove expense");
      setExpenseRecords((current) => current.filter((item) => item._id !== expense._id));
      showToast("Expense removed");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to remove expense");
    }
  };
  const generateReport = () => {
    if (!reportPeriod || !previousReportPeriod || !reportTotals) {
      showToast("Report data is still loading");
      return;
    }
    const rows: Array<Array<string | number>> = [
      ["Type", "Month", "Employee", "Details", "Amount", "Date", "Status"],
      ["Summary", selectedReportMonth, "", "Active employees", storedEmployees.length, "", ""],
      ["Summary", selectedReportMonth, "", "Net payroll", reportTotals.current.netPayroll, "", ""],
      ["Summary", selectedReportMonth, "", "Salary payments", reportTotals.current.salaryPaid, "", ""],
      ["Summary", selectedReportMonth, "", "Salary still due", reportTotals.current.salaryDue, "", ""],
      ["Summary", selectedReportMonth, "", "Employee purchase deductions", reportTotals.current.purchaseDeductions, "", ""],
      ["Summary", selectedReportMonth, "", "Advances", reportTotals.current.advances, "", ""],
      ["Summary", selectedReportMonth, "", "Staff expenses", reportTotals.current.expenses, "", ""],
      ["Summary", selectedReportMonth, "", "Present attendance days", reportTotals.current.presentDays, "", ""],
      ["Summary", selectedReportMonth, "", "Absent and leave days", reportTotals.current.absentAndLeaveDays, "", ""],
      ["Previous month summary", previousReportMonth, "", "Net payroll", reportTotals.previous.netPayroll, "", ""],
      ["Previous month summary", previousReportMonth, "", "Salary payments", reportTotals.previous.salaryPaid, "", ""],
      ["Previous month summary", previousReportMonth, "", "Salary still due", reportTotals.previous.salaryDue, "", ""],
      ["Previous month summary", previousReportMonth, "", "Employee purchase deductions", reportTotals.previous.purchaseDeductions, "", ""],
      ["Previous month summary", previousReportMonth, "", "Advances", reportTotals.previous.advances, "", ""],
      ["Previous month summary", previousReportMonth, "", "Staff expenses", reportTotals.previous.expenses, "", ""],
      ...reportPeriod.ledger.flatMap((record) => [
        ["Payroll", selectedReportMonth, record.employeeName, "Base salary", record.salary, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Leave deduction", record.leaveDeduction, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Net salary", record.netSalary, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Salary paid", record.totalPayments, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Advances", record.totalAdvances, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Employee purchase deductions", record.purchaseDeduction, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Purchase balance", record.totalPurchaseBalance, "", ""],
        ["Payroll", selectedReportMonth, record.employeeName, "Salary remaining", record.remainingSalary, "", ""],
      ]),
      ...reportPeriod.payments.map((record) => ["Payment", selectedReportMonth, record.employeeName, record.method, record.amount, record.date, record.status]),
      ...reportPeriod.advances.map((record) => ["Advance", selectedReportMonth, record.employeeName, `${record.purpose} (${record.method})`, record.amount, record.date, record.status]),
      ...reportPeriod.attendance.map((record) => ["Attendance", selectedReportMonth, record.employeeName, record.status, "", record.date, record.status]),
      ...reportPeriod.expenses.map((record) => ["Expense", selectedReportMonth, "", `${record.category}: ${record.description}`, record.amount, record.date, record.status]),
    ];
    const csvCell = (value: string | number) => {
      const text = String(value);
      const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
      return `"${safeText.replaceAll('"', '""')}"`;
    };
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `payroll-report-${selectedReportMonth}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    showToast(`Report for ${selectedReportMonth} downloaded`);
  };
  const saveSettings = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingSettings(true);
    try {
      const response = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settingsForm) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save settings");
      setSettingsForm({ companyName: result.companyName, adminEmail: result.adminEmail, currency: result.currency, payrollDay: String(result.payrollDay) });
      showToast("Settings saved");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to save settings");
    } finally {
      setSavingSettings(false);
    }
  };
  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: loginPassword }),
    });
    if (!response.ok) {
      setLoginError("Incorrect password");
      return;
    }
    setLoginPassword("");
    if (new URLSearchParams(window.location.search).get("next") === "attendance") {
      window.location.replace("/attendance");
      return;
    }
    setAuthenticated(true);
  };
  const sectionDetails: Record<string, { description: string; action: string }> = {
  };

  if (authLoading) return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">Checking access...</div>;
  if (!authenticated) return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4"><form onSubmit={login} className="w-full max-w-sm rounded-xl border bg-white p-6 shadow-sm"><Image src="/logo.png" alt="Jain Sales Corporation logo" width={64} height={60} className="object-contain" /><h1 className="mt-5 text-xl font-semibold">Jain Sales Corporation</h1><p className="mt-1 text-sm text-slate-500">Sign in to manage payroll.</p><label className="mt-6 block text-sm font-medium text-slate-700">Password<input required type="password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label>{loginError && <p className="mt-2 text-sm text-rose-600">{loginError}</p>}<button className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Sign in</button><p className="mt-4 text-center text-sm text-slate-500">Need to mark attendance? <Link href="/attendance-manager" className="font-medium text-blue-600 hover:underline">Attendance manager sign in</Link></p><div className="mt-4 flex justify-center"><InstallAppButton /></div></form></main>;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {sidebarOpen && <button className="fixed inset-0 z-30 bg-slate-900/20 lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r bg-white transition-transform lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-20 items-center gap-3 border-b px-6">
          <Image src="/logo.png" alt="Jain Sales Corporation logo" width={40} height={38} className="h-10 w-10 object-contain" />
          <div><p className="text-sm font-bold tracking-tight">Jain Sales</p><p className="text-[11px] text-slate-400">CORPORATION</p></div>
          <button className="ml-auto text-slate-400 lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-5">
          {navGroups.map((group) => <div key={group.label} className="mb-6">
            <p className="mb-2 px-3 text-[10px] font-semibold tracking-widest text-slate-400">{group.label}</p>
            {group.items.map(({ label, icon: Icon }) => <button key={label} onClick={() => { setActive(label); setPanel(null); setSidebarOpen(false); }} className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${active === label ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}><Icon size={17} />{label}</button>)}
          </div>)}
          <div className="mb-2 px-3 text-[10px] font-semibold tracking-widest text-slate-400">ADMINISTRATION</div>
          <button onClick={() => { setActive("Settings"); setPanel(null); setSidebarOpen(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${active === "Settings" ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-50"}`}><Settings size={17} />Settings</button>
          <Link href="/attendance" className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50"><CalendarDays size={17} />Attendance verification</Link>
          <div className="px-3 py-2 sm:hidden"><InstallAppButton className="w-full" /></div>
        </nav>
        <div className="m-3 rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">AJ</div><div className="min-w-0"><p className="truncate text-sm font-medium">Akshita Jain</p><p className="truncate text-xs text-slate-400">Super Admin</p></div><ChevronDown size={16} className="ml-auto text-slate-400" /></div></div>
      </aside>

      <main className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b bg-white/95 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3"><button className="text-slate-500 lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={22} /></button><div><p className="text-xs text-slate-400">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p><h1 className="text-lg font-semibold">{active}</h1></div></div>
          <div className="flex items-center gap-3"><div onClick={() => setActive("Reports & analytics")} className="flex items-center gap-2 rounded-lg border bg-slate-50 px-3 py-2"><Search size={16} className="text-slate-400" /><input value={query} onFocus={() => setActive("Reports & analytics")} onChange={(event) => { setQuery(event.target.value); setActive("Reports & analytics"); }} placeholder="Search reports..." aria-label="Search reports and analytics" className="w-44 bg-transparent text-sm outline-none placeholder:text-slate-400" /></div><InstallAppButton className="hidden sm:inline-flex" /><button onClick={() => openPanel("Notifications")} className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-50" aria-label={unreadNotificationCount ? `Notifications, ${unreadNotificationCount} unread` : "Notifications"}><Bell size={19} />{unreadNotificationCount > 0 && <span className="absolute -right-1 -top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white">{unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}</span>}</button><div className="hidden h-8 w-px bg-slate-200 sm:block" /><button onClick={() => openPanel("Account")} className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700" aria-label="Open account menu">AJ</button></div>
        </header>
        <div className={`mx-auto max-w-[1500px] p-4 sm:p-8 ${active === "Dashboard" ? "" : "hidden"}`}>
          <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div><p className="mb-1 text-sm text-slate-500">Good morning, Akshita</p><h2 className="text-2xl font-semibold tracking-tight">Payroll overview</h2><p className="mt-1 text-sm text-slate-500">Monthly figures and activity for the selected month.</p></div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-medium text-slate-500">
                Month &amp; year
                <input
                  aria-label="Select dashboard month and year"
                  type="month"
                  value={selectedDashboardMonth}
                  onChange={(event) => {
                    if (event.target.value) {
                      setDashboardErrorMonth("");
                      setSelectedDashboardMonth(event.target.value);
                    }
                  }}
                  className="mt-1 block rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none"
                />
              </label>
            </div>
          </div>
          <BranchClosureControl
            branches={branches}
            date={closureDate}
            closures={dashboardClosures}
            onDateChange={setClosureDate}
            onClosuresChange={(closures) => {
              setDashboardClosures(closures);
              if (closureDate.slice(0, 7) === payrollMonth) {
                fetch(`/api/branch-closures?month=${encodeURIComponent(payrollMonth)}`)
                  .then(async (response) => {
                    const result = await response.json();
                    if (!response.ok) throw new Error(result.error || "Unable to refresh payroll closures");
                    setPayrollClosures(Array.isArray(result) ? result : []);
                  })
                  .catch((error) => showToast(error instanceof Error ? error.message : "Unable to refresh payroll closures"));
              }
            }}
          />
          {dashboardLoading
            ? <div role="status" className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">Loading dashboard data for {selectedDashboardMonth}...</div>
            : dashboardErrorMonth === selectedDashboardMonth
              ? <div role="alert" className="rounded-xl border border-rose-200 bg-white p-8 text-center text-sm text-rose-700">Unable to load dashboard data for {selectedDashboardMonth}. Change the month and try again.</div>
              : <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <StatCard title="Active employees" value={allEmployees.length.toLocaleString("en-IN")} description="Employees currently on the roster" icon={Users} tone="bg-blue-50 text-blue-600" />
                  <StatCard title="Monthly salary expense" value={`₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(totalSalary)}`} description="Base salary for the selected month" icon={ReceiptIndianRupee} tone="bg-violet-50 text-violet-600" />
                  <StatCard title="Salary paid this month" value={`₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(totalPaid)}`} description="Payments and advances recorded" icon={CreditCard} tone="bg-emerald-50 text-emerald-600" />
                  <StatCard title="Pending salary this month" value={`₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(totalPendingSalary)}`} description="Net salary still unpaid" icon={WalletCards} tone="bg-amber-50 text-amber-600" />
                </div>
                <div className="mt-6">
                  <section className="rounded-xl border bg-white p-5 shadow-sm shadow-slate-100">
                    <div className="mb-5 flex items-center justify-between"><div><h3 className="font-semibold">Salary overview</h3><p className="mt-1 text-xs text-slate-400">Paid vs pending in {selectedDashboardMonth}</p></div><button onClick={() => openPanel("Salary report")} className="flex items-center gap-1 text-xs font-medium text-blue-600">View report <ArrowUpRight size={14} /></button></div>
                    {totalSalary || totalPaid ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={salaryOverviewData}><CartesianGrid vertical={false} stroke="#f1f5f9" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#94a3b8" }} /><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#94a3b8" }} tickFormatter={(value) => `₹${value.toLocaleString("en-IN")}`} /><Tooltip formatter={(value: number) => [`₹${value.toLocaleString("en-IN")}`, "Amount"]} contentStyle={{ borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }} /><Bar dataKey="value" fill="#2563eb" radius={[5, 5, 0, 0]} barSize={48} /></BarChart></ResponsiveContainer></div> : <div className="flex h-64 items-center justify-center text-sm text-slate-400">Add employees and payments to view salary history.</div>}
                  </section>
                </div>
                <section className="mt-6 rounded-xl border bg-white shadow-sm shadow-slate-100">
                  <div className="flex flex-col justify-between gap-3 border-b p-5 sm:flex-row sm:items-center"><div><h3 className="font-semibold">Salary activity for {selectedDashboardMonth}</h3><p className="mt-1 text-xs text-slate-400">Employee salary status for the selected month</p></div><button onClick={exportEmployees} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"><Download size={14} /> Export</button></div>
                  <div className="overflow-x-auto"><table className="w-full min-w-[750px] text-left text-sm"><thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Monthly salary</th><th className="px-5 py-3">Net salary</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Action</th></tr></thead><tbody className="divide-y">{dashboardFilteredEmployees.map((employee) => <tr key={employee.name} className="hover:bg-slate-50/70"><td className="px-5 py-4"><div className="flex items-center gap-3"><div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${employee.color}`}>{employee.initials}</div><span className="font-medium">{employee.name}</span></div></td><td className="px-5 py-4 text-slate-500">{employee.role}</td><td className="px-5 py-4 text-slate-500">₹{(employee.salary || 0).toLocaleString("en-IN")}</td><td className="px-5 py-4 font-medium">₹{employee.adjustedSalary.toLocaleString("en-IN")}</td><td className="px-5 py-4"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${employee.status === "Paid" ? "bg-emerald-50 text-emerald-700" : employee.status === "Pending" ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"}`}>{employee.status === "Paid" && <CheckCircle2 size={12} />}{employee.status}</span></td><td className="px-5 py-4"><button type="button" onClick={() => setSelectedEmployee(employee)} className="rounded-lg border px-3 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50" aria-label={`View ${employee.name}`}>View</button></td></tr>)}</tbody></table>{dashboardFilteredEmployees.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No employees match your search.</p>}</div>
                  <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-slate-500"><span>Showing {dashboardFilteredEmployees.length} of {dashboardEmployees.length} employees</span><button onClick={() => { setActive("All employees"); setQuery(""); }} className="font-medium text-blue-600">View all employees →</button></div>
                </section>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Advances this month</p><p className="mt-2 text-xl font-semibold">₹{totalAdvanceAmount.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-amber-600">{dashboardAdvances.length} recorded advances</p></div>
                  <div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Staff expenses this month</p><p className="mt-2 text-xl font-semibold">₹{totalAmount(dashboardExpenses).toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-400">{dashboardExpenses.length} recorded expenses</p></div>
                </div>
              </>}
        </div>
        {active === "All employees" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8">
          <div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
            <div className="flex flex-col justify-between gap-4 border-b p-6 sm:flex-row sm:items-center">
              <div><h2 className="text-2xl font-semibold">All employees</h2><p className="mt-1 text-sm text-slate-500">Saved employee records from MongoDB.</p></div>
              <button onClick={() => { setEditingEmployee(null); setEmployeeForm({ employeeId: "", name: "", role: "", phone: "", salary: "", joiningDate: "", totalLeaveAllowance: "", whatsappOptIn: false, primaryBranchId: branches[0]?._id || "" }); setShowEmployeeForm(true); }} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"><Plus size={16} /> Add employee</button>
            </div>
            <div className="overflow-x-auto">
<table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-6 py-3">Employee ID</th><th className="px-6 py-3">Employee</th><th className="px-6 py-3">Phone</th><th className="px-6 py-3">Role</th><th className="px-6 py-3">Joining date</th><th className="px-6 py-3">Leave allowance</th><th className="px-6 py-3">Monthly salary</th><th className="px-6 py-3">Status</th><th className="px-6 py-3">Actions</th></tr></thead><tbody className="divide-y">{filteredEmployees.map((employee) => <tr key={employee._id || employee.name}><td className="px-6 py-4 font-medium text-blue-700">{employee.employeeId || "Not set"}</td><td className="px-6 py-4 font-medium">{employee.name}</td><td className="px-6 py-4 text-slate-500">{employee.phone || "—"}</td><td className="px-6 py-4 text-slate-500">{employee.role}</td><td className="px-6 py-4 text-slate-500">{employee.joiningDate || "—"}</td><td className="px-6 py-4 text-slate-500">{employee.totalLeaveAllowance || 0} days</td><td className="px-6 py-4">{employee.amount}</td><td className="px-6 py-4">{employee.status}</td><td className="px-6 py-4"><div className="flex gap-2"><button type="button" onClick={() => editEmployee(employee)} className="rounded-lg border px-3 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50">Edit</button><button type="button" onClick={() => deleteEmployee(employee)} className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50">Remove</button></div></td></tr>)}</tbody></table></div><div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div></div></section>}
        {active === "Employee purchases" && <EmployeePurchases />}
        {active === "Attendance & leave" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8"><div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
          <div className="flex flex-col justify-between gap-4 border-b p-5 sm:flex-row sm:items-center sm:p-6">
            <div><h2 className="text-2xl font-semibold">Attendance & leave</h2><p className="mt-1 text-sm text-slate-500">Select an employee and click a date to view attendance details.</p></div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <select aria-label="Select employee" value={attendanceEmployeeName} onChange={(event) => { setAttendanceEmployeeName(event.target.value); setSelectedAttendanceDate(`${attendanceCalendarMonth}-01`); }} className="rounded-lg border bg-white px-3 py-2 text-sm outline-none">
                <option value="">Select employee</option>{storedEmployees.map((employee) => <option key={employee._id || employee.name} value={employee.name}>{employee.name}</option>)}
              </select>
              <input aria-label="Select attendance month" type="month" value={attendanceCalendarMonth} onChange={(event) => { if (!event.target.value) return; setAttendanceCalendarMonth(event.target.value); setSelectedAttendanceDate(`${event.target.value}-01`); }} className="rounded-lg border bg-white px-3 py-2 text-sm outline-none" />
              <button onClick={() => openAttendanceForm()} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"><Plus size={16} /> Record attendance</button>
            </div>
          </div>
          <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)]">
            <div className="rounded-xl border p-3 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{new Date(`${attendanceCalendarMonth}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Present</span>
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-sky-400" />Half day</span>
                  <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-rose-500" />Absent / Leave</span>
                  {weeklyOffDay && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-300" />Weekly Off</span>}
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate-500 sm:gap-2">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="py-2">{day}</div>)}
                {attendanceCalendarDays.map((date, index) => {
                  if (!date) return <div key={`empty-${index}`} className="min-h-12 sm:min-h-16" />;
                  const record = attendanceByDate.get(date);
                  const isWeeklyOff = weeklyOffDay !== null && getAttendanceWeekday(date) === weeklyOffDay;
                  const isStoreClosure = attendanceClosures.some(
                    (closure) => closure.date === date && closure.branchId === attendanceSelectedBranchId,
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
                  return <button key={date} aria-label={`${date}${closureLabel ? `, ${closureLabel}` : ""}${record ? `, ${record.status}` : ""}`} onClick={() => setSelectedAttendanceDate(date)} className={`min-h-12 rounded-lg border p-1 text-sm transition sm:min-h-16 sm:p-2 ${tone} ${selectedAttendanceDate === date ? "ring-2 ring-blue-500 ring-offset-1" : "border-transparent"}`}><span className="block">{Number(date.slice(-2))}</span>{closureLabel && <span className="mt-1 block truncate text-[9px] font-semibold sm:text-[10px]">{closureLabel}</span>}{record && <span className="block truncate text-[9px] font-semibold sm:text-[10px]">{record.status}</span>}</button>;
                })}
              </div>
            </div>
            <aside className="rounded-xl border bg-slate-50 p-4 sm:p-5">
              <h3 className="font-semibold">{selectedAttendanceDate ? new Date(`${selectedAttendanceDate}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Select a date"}</h3>
              {attendanceEmployeeName ? <p className="mt-1 text-sm text-slate-500">{attendanceEmployeeName}</p> : <p className="mt-1 text-sm text-slate-500">Choose an employee to see their calendar.</p>}
              {(selectedDateIsWeeklyOff || selectedDateIsStoreClosure) && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold text-amber-900">{selectedDateIsWeeklyOff && selectedDateIsStoreClosure ? "Weekly Off · Store Closed" : selectedDateIsWeeklyOff ? "Weekly Off" : "Store Closed"}</p><p className="mt-1 text-sm text-amber-800">{attendanceSelectedBranch?.name || "This store"} is closed; automatic absence marking is skipped.</p></div>}
              {selectedAttendanceRecord
                ? <div className="mt-4 rounded-lg border bg-white p-4">
                  <p className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${selectedAttendanceRecord.status === "Present" ? "bg-emerald-100 text-emerald-800" : selectedAttendanceRecord.status === "Half day" ? "bg-sky-100 text-sky-900" : "bg-rose-100 text-rose-800"}`}>{selectedAttendanceRecord.status}</p>
                  <p className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-400">Reason / note</p>
                  <p className="mt-1 text-sm text-slate-700">{selectedAttendanceRecord.note || "No reason or note was recorded."}</p>
                  <button type="button" onClick={() => openAttendanceForm(selectedAttendanceRecord)} className="mt-4 rounded-lg border px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50">Edit attendance</button>
                </div>
                : <div className="mt-4 rounded-lg border border-dashed bg-white p-4 text-sm text-slate-500">
                  <p>{selectedDateIsWeeklyOff || selectedDateIsStoreClosure ? "No attendance record for this store closure." : "No attendance record for this date."}</p>
                  <button type="button" disabled={!attendanceEmployeeName} onClick={() => openAttendanceForm()} className="mt-3 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">{selectedDateIsWeeklyOff || selectedDateIsStoreClosure ? "Record exception" : "Record for this date"}</button>
                </div>}
            </aside>
          </div>
          <div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div>
        </div></section>}
        {active === "Today's presence" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8">
          <div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5 sm:p-6">
              <div>
                <h2 className="text-2xl font-semibold">Today&apos;s presence</h2>
                <p className="mt-1 text-sm text-slate-500">{todayPresence ? new Date(`${todayPresence.date}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Presence across all stores"}</p>
              </div>
              <button type="button" onClick={() => setTodayPresenceRefresh((current) => current + 1)} disabled={todayPresenceLoading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} />Refresh</button>
            </div>
            <div className="p-5 sm:p-6">
              {todayPresenceLoading
                ? <p role="status" className="py-8 text-center text-sm text-slate-500">Loading today&apos;s presence...</p>
                : todayPresenceError
                  ? <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{todayPresenceError}</div>
                  : todayPresence && <>
                    <div className="rounded-xl bg-emerald-50 px-5 py-5 text-center sm:px-8">
                      <p className="text-sm font-medium text-emerald-800">Present today · all stores</p>
                      <p className="mt-1 text-4xl font-semibold tracking-tight text-emerald-900">{todayPresence.totalPresent}</p>
                      <p className="mt-1 text-xs text-emerald-700">people</p>
                    </div>
                    {todayPresence.branches.length
                      ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {todayPresence.branches.map((branch) => <div key={branch.branchId} className="rounded-lg border px-4 py-4">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-slate-700">{branch.name}</span>
                            <span className="shrink-0 text-lg font-semibold text-slate-900">{branch.presentCount} <span className="text-xs font-normal text-slate-500">present</span></span>
                          </div>
                          <p className="mt-2 text-sm text-slate-600">{Array.isArray(branch.employeeNames) && branch.employeeNames.length ? branch.employeeNames.join(", ") : "No employees marked present"}</p>
                        </div>)}
                      </div>
                      : <p className="mt-4 text-center text-sm text-slate-500">No stores are configured.</p>}
                  </>}
              <div className="mt-5 border-t pt-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div>
            </div>
          </div>
        </section>}
        {active === "Salary management" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8"><div className="rounded-xl border bg-white p-6 shadow-sm shadow-slate-100 sm:p-8"><div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><ReceiptIndianRupee size={22} /></div><h2 className="mt-5 text-2xl font-semibold">Salary management</h2><p className="mt-2 max-w-xl text-sm text-slate-500">Prepare monthly salaries and review payroll records.</p><div className="mt-8 flex flex-wrap gap-3"><button onClick={() => setShowPayroll(true)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Create salary run</button><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div></div></section>}
        {active === "Advances" && (
          <section className="mx-auto max-w-[1500px] p-4 sm:p-8">
            <div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
              <div className="flex flex-col justify-between gap-4 border-b p-6 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-2xl font-semibold">Advances</h2>
                  <p className="mt-1 text-sm text-slate-500">Manage employee advances and repayment schedules.</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="block text-sm font-medium text-slate-700">
                    Filter by employee
                    <select
                      aria-label="Filter advances by employee"
                      value={selectedAdvanceEmployee}
                      onChange={(event) => setSelectedAdvanceEmployee(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:min-w-52"
                    >
                      <option value="">All employees</option>
                      {allEmployees.map((employee) => <option key={employee.name} value={employee.name}>{employee.name}</option>)}
                    </select>
                  </label>
                  <button onClick={() => setShowAdvanceForm(true)} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"><Plus size={16} /> Add advance</button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                    <tr><th className="px-6 py-3">Employee</th><th className="px-6 py-3">Amount</th><th className="px-6 py-3">Date</th><th className="px-6 py-3">Purpose</th><th className="px-6 py-3">Payment method</th><th className="px-6 py-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredAdvanceRecords.map((record) => (
                      <tr key={record._id}>
                        <td className="px-6 py-4 font-medium">{record.employeeName}</td>
                        <td className="px-6 py-4">₹{record.amount.toLocaleString("en-IN")}</td>
                        <td className="px-6 py-4 text-slate-500">{record.date}</td>
                        <td className="px-6 py-4 text-slate-500">{record.purpose}</td>
                        <td className="px-6 py-4 text-slate-500">{record.method || "Cash"}</td>
                        <td className="px-6 py-4">{record.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredAdvanceRecords.length === 0 && (
                  <p className="p-8 text-center text-sm text-slate-500">
                    {selectedAdvanceEmployee ? `No advances recorded for ${selectedAdvanceEmployee}.` : "No advances recorded yet."}
                  </p>
                )}
              </div>
              <div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div>
            </div>
          </section>
        )}
        {active === "Payments" && (
          <section className="mx-auto max-w-[1500px] p-4 sm:p-8">
            <div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
              <div className="flex flex-col justify-between gap-4 border-b p-6 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-2xl font-semibold">Payments</h2>
                  <p className="mt-1 text-sm text-slate-500">Review salary payments and disbursement history.</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="block text-sm font-medium text-slate-700">
                    Balance month
                    <input
                      aria-label="Select payment balance month"
                      type="month"
                      value={selectedPaymentMonth}
                      onChange={(event) => {
                        if (event.target.value) setSelectedPaymentMonth(event.target.value);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Filter by employee
                    <select
                      aria-label="Filter payments by employee"
                      value={selectedPaymentEmployee}
                      onChange={(event) => setSelectedPaymentEmployee(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:min-w-52"
                    >
                      <option value="">All employees</option>
                      {allEmployees.map((employee) => <option key={employee.name} value={employee.name}>{employee.name}</option>)}
                    </select>
                  </label>
                  <button onClick={() => setShowPaymentForm(true)} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"><Plus size={16} /> Record payment</button>
                </div>
              </div>
              <div className="border-b p-6">
                <div className="mb-4">
                  <h3 className="font-semibold text-slate-900">Salary outstanding</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    {selectedPaymentEmployee || "All employees"} - balances include recorded salary payments and advances.
                  </p>
                </div>
                {paymentBalanceLoading
                  ? <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Loading salary balances for {selectedPaymentMonth}...</p>
                  : paymentBalanceError
                    ? <p role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-4 text-sm text-rose-700"><span>Unable to load salary balances.</span><button type="button" onClick={() => setDashboardRefreshVersion((current) => current + 1)} className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100">Try again</button></p>
                    : <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                        <p className="text-sm text-slate-600">Left to pay in {selectedPaymentMonth}</p>
                        <p className="mt-2 text-2xl font-semibold text-slate-900">₹{paymentBalanceSummary.currentDue.toLocaleString("en-IN")}</p>
                      </div>
                      <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
                        <p className="text-sm text-slate-600">Unpaid from {previousPaymentMonth}</p>
                        <p className="mt-2 text-2xl font-semibold text-slate-900">₹{paymentBalanceSummary.previousDue.toLocaleString("en-IN")}</p>
                        <p className="mt-1 text-xs text-slate-500">{paymentBalanceSummary.previousDue > 0 ? "Previous month's salary is still due." : "No unpaid salary from last month."}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <p className="text-sm text-slate-600">Total salary still due</p>
                        <p className="mt-2 text-2xl font-semibold text-slate-900">₹{paymentBalanceSummary.totalDue.toLocaleString("en-IN")}</p>
                        <p className="mt-1 text-xs text-slate-500">Current month plus previous month.</p>
                      </div>
                    </div>}
              </div>
              <div className="border-b px-6 py-4">
                <h3 className="font-semibold text-slate-900">Payment history</h3>
                <p className="mt-1 text-sm text-slate-500">All dates are shown for the selected employee.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                    <tr><th className="px-6 py-3">Employee</th><th className="px-6 py-3">Amount</th><th className="px-6 py-3">Date</th><th className="px-6 py-3">Method</th><th className="px-6 py-3">Status</th></tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredPaymentRecords.map((record) => (
                      <tr key={record._id}>
                        <td className="px-6 py-4 font-medium">{record.employeeName}</td>
                        <td className="px-6 py-4">₹{record.amount.toLocaleString("en-IN")}</td>
                        <td className="px-6 py-4 text-slate-500">{record.date}</td>
                        <td className="px-6 py-4 text-slate-500">{record.method}</td>
                        <td className="px-6 py-4">{record.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredPaymentRecords.length === 0 && (
                  <p className="p-8 text-center text-sm text-slate-500">
                    {selectedPaymentEmployee ? `No payments recorded for ${selectedPaymentEmployee}.` : "No payments recorded yet."}
                  </p>
                )}
              </div>
              <div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div>
            </div>
          </section>
        )}
        {active === "Employee ledger" && (
          <section className="mx-auto max-w-[1500px] p-4 sm:p-8">
            <div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
              <div className="flex flex-col justify-between gap-4 border-b p-6 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-2xl font-semibold">Employee ledger</h2>
                  <p className="mt-1 text-sm text-slate-500">Financial ledger and attendance summary for the selected month.</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="text-xs font-medium text-slate-500">
                    Month &amp; year
                    <input
                      aria-label="Select ledger month and year"
                      type="month"
                      value={selectedLedgerMonth}
                      onChange={(event) => {
                        if (event.target.value) {
                          setLedgerErrorMonth("");
                          setSelectedLedgerMonth(event.target.value);
                        }
                      }}
                      className="mt-1 block rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 outline-none"
                    />
                  </label>
                  <select
                    aria-label="Select employee"
                    value={selectedLedgerEmployee}
                    onChange={(event) => setSelectedLedgerEmployee(event.target.value)}
                    className="rounded-lg border bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="">Select employee</option>
                    {ledgerRecords.map((record) => <option key={record.employeeName} value={record.employeeName}>{record.employeeName}</option>)}
                  </select>
                </div>
              </div>
              {loadingLedger
                ? <p className="p-8 text-center text-sm text-slate-500">Loading ledger for {selectedLedgerMonth}...</p>
                : ledgerErrorMonth === selectedLedgerMonth
                  ? <p className="p-8 text-center text-sm text-rose-600">Unable to load ledger for {selectedLedgerMonth}. Try selecting the month again.</p>
                : (() => {
                  const record = ledgerRecords.find((item) => item.employeeName === selectedLedgerEmployee);
                  return record ? (
                    <>
                      <p className="border-b px-6 py-3 text-sm text-slate-500">Ledger for {record.attendanceMonth}</p>
                      <div className="grid gap-4 border-b p-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                        <div><p className="text-xs text-slate-500">Present days</p><p className="mt-1 text-xl font-semibold">{record.presentDays}</p></div>
                        <div><p className="text-xs text-slate-500">Attendance days</p><p className="mt-1 text-xl font-semibold">{record.totalAttendanceDays}</p></div>
                        <div><p className="text-xs text-slate-500">Net salary</p><p className="mt-1 text-xl font-semibold">₹{record.netSalary.toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Leave days</p><p className="mt-1 text-xl font-semibold">{record.leaveDays}</p></div>
                        <div><p className="text-xs text-slate-500">Leave allowance</p><p className="mt-1 text-xl font-semibold">{record.leaveAllowance} days</p></div>
                        <div><p className="text-xs text-slate-500">Unpaid leave</p><p className="mt-1 text-xl font-semibold">{record.unpaidLeaveDays} days</p></div>
                        <div><p className="text-xs text-slate-500">Leave deduction</p><p className="mt-1 text-xl font-semibold">₹{record.leaveDeduction.toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Paid incl. advances</p><p className="mt-1 text-xl font-semibold">₹{(record.totalPayments + record.totalAdvances).toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Employee purchase deduction</p><p className="mt-1 text-xl font-semibold">₹{record.purchaseDeduction.toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Purchase balance</p><p className="mt-1 text-xl font-semibold">₹{record.totalPurchaseBalance.toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Advance applied</p><p className="mt-1 text-xl font-semibold">₹{record.carryForwardDeduction.toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Advance to carry forward</p><p className="mt-1 text-xl font-semibold">₹{record.advanceBalance.toLocaleString("en-IN")}</p></div>
                        <div><p className="text-xs text-slate-500">Salary left</p><p className="mt-1 text-xl font-semibold">₹{record.remainingSalary.toLocaleString("en-IN")}</p></div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[650px] text-left text-sm">
                          <thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-6 py-3">Type</th><th className="px-6 py-3">Amount</th><th className="px-6 py-3">Date</th><th className="px-6 py-3">Description</th><th className="px-6 py-3">Status</th></tr></thead>
                          <tbody className="divide-y">{record.transactions.map((transaction, index) => <tr key={`${transaction.date}-${transaction.type}-${index}`}><td className="px-6 py-4 font-medium">{transaction.type}</td><td className="px-6 py-4">₹{transaction.amount.toLocaleString("en-IN")}</td><td className="px-6 py-4 text-slate-500">{transaction.date}</td><td className="px-6 py-4 text-slate-500">{transaction.description}</td><td className="px-6 py-4">{transaction.status}</td></tr>)}</tbody>
                        </table>
                        {record.transactions.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No transactions recorded for this employee in the selected month.</p>}
                      </div>
                    </>
                  ) : <p className="p-8 text-center text-sm text-slate-500">Select an employee to open their ledger.</p>;
                })()}
              <div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div>
            </div>
          </section>
        )}
        {active === "Staff expenses" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8"><div className="rounded-xl border bg-white shadow-sm shadow-slate-100"><div className="flex flex-col justify-between gap-4 border-b p-6 sm:flex-row sm:items-center"><div><h2 className="text-2xl font-semibold">Staff expenses</h2><p className="mt-1 text-sm text-slate-500">Track staff expenses against your monthly budget.</p></div><button onClick={() => { setEditingExpense(null); setShowExpenseForm(true); }} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"><Plus size={16} /> Add expense</button></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-6 py-3">Category</th><th className="px-6 py-3">Amount</th><th className="px-6 py-3">Date</th><th className="px-6 py-3">Description</th><th className="px-6 py-3">Status</th><th className="px-6 py-3">Actions</th></tr></thead><tbody className="divide-y">{expenseRecords.map((record) => <tr key={record._id}><td className="px-6 py-4 font-medium">{record.category}</td><td className="px-6 py-4">₹{record.amount.toLocaleString("en-IN")}</td><td className="px-6 py-4 text-slate-500">{record.date}</td><td className="px-6 py-4 text-slate-500">{record.description}</td><td className="px-6 py-4">{record.status}</td><td className="px-6 py-4"><div className="flex gap-2"><button type="button" onClick={() => editExpense(record)} className="rounded-lg border px-3 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50">Edit</button><button type="button" onClick={() => deleteExpense(record)} className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50">Remove</button></div></td></tr>)}</tbody></table>{expenseRecords.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No staff expenses recorded yet.</p>}</div><div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div></div></section>}
        {active === "Reports & analytics" && (
          <section className="mx-auto max-w-[1500px] p-4 sm:p-8">
            <div className="rounded-xl border bg-white shadow-sm shadow-slate-100">
              <div className="flex flex-col justify-between gap-4 border-b p-6 lg:flex-row lg:items-center">
                <div>
                  <h2 className="text-2xl font-semibold">Reports & analytics</h2>
                  <p className="mt-1 text-sm text-slate-500">Monthly payroll, attendance and expense summary.</p>
                  <p className="mt-1 text-xs text-slate-400">Comparing {selectedReportMonth} with {previousReportMonth}.</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="block text-sm font-medium text-slate-700">
                    Month &amp; year
                    <input
                      aria-label="Select report month and year"
                      type="month"
                      value={selectedReportMonth}
                      onChange={(event) => {
                        if (event.target.value) setSelectedReportMonth(event.target.value);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </label>
                  <button type="button" onClick={() => setReportRefreshVersion((current) => current + 1)} disabled={reportLoading} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Refresh report</button>
                  <button type="button" onClick={generateReport} disabled={reportLoading || reportError || !reportPeriod || !reportTotals} className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><Download size={16} /> Download report</button>
                </div>
              </div>
              {reportLoading
                ? <p className="p-8 text-center text-sm text-slate-500">Loading reports for {selectedReportMonth}...</p>
                : reportError
                  ? <div role="alert" className="m-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-4 text-sm text-rose-700"><span>Unable to load report data for {selectedReportMonth}.</span><button type="button" onClick={() => setReportRefreshVersion((current) => current + 1)} className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100">Try again</button></div>
                  : reportPeriod && previousReportPeriod && reportTotals && (
                    <>
                      {query.trim() && (
                        <section className="mx-6 mt-6 rounded-xl border">
                          <div className="border-b p-4">
                            <h3 className="font-semibold">Search results for “{query.trim()}”</h3>
                            <p className="mt-1 text-xs text-slate-500">{reportSearchResults.length} matches across {selectedReportMonth} and {previousReportMonth}.</p>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[900px] text-left text-sm">
                              <thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-4 py-3">Type</th><th className="px-4 py-3">Month</th><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th></tr></thead>
                              <tbody className="divide-y">
                                {reportSearchResults.map((result, index) => (
                                  <tr key={`${result.month}-${result.category}-${result.employeeName}-${result.date}-${index}`}>
                                    <td className="px-4 py-3 font-medium">{result.category}</td>
                                    <td className="px-4 py-3">{result.month}</td>
                                    <td className="px-4 py-3">{result.employeeName || "—"}</td>
                                    <td className="px-4 py-3 text-slate-600">{result.description}</td>
                                    <td className="px-4 py-3">{result.amount === null ? "—" : `₹${result.amount.toLocaleString("en-IN")}`}</td>
                                    <td className="px-4 py-3 text-slate-500">{result.date}</td>
                                    <td className="px-4 py-3">{result.status}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {reportSearchResults.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No matching payroll, payment, advance, attendance, or expense records.</p>}
                          </div>
                        </section>
                      )}
                      <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="rounded-xl border bg-slate-50 p-4"><p className="text-sm text-slate-500">Active employees</p><p className="mt-2 text-2xl font-semibold">{storedEmployees.length}</p></div>
                        <div className="rounded-xl border bg-blue-50 p-4"><p className="text-sm text-slate-600">Net payroll</p><p className="mt-2 text-2xl font-semibold">₹{reportTotals.current.netPayroll.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-500">Previous: ₹{reportTotals.previous.netPayroll.toLocaleString("en-IN")}</p></div>
                        <div className="rounded-xl border bg-emerald-50 p-4"><p className="text-sm text-slate-600">Salary paid</p><p className="mt-2 text-2xl font-semibold">₹{reportTotals.current.salaryPaid.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-500">Previous: ₹{reportTotals.previous.salaryPaid.toLocaleString("en-IN")}</p></div>
                        <div className="rounded-xl border bg-amber-50 p-4"><p className="text-sm text-slate-600">Salary still due</p><p className="mt-2 text-2xl font-semibold">₹{reportTotals.current.salaryDue.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-500">Previous: ₹{reportTotals.previous.salaryDue.toLocaleString("en-IN")}</p></div>
                        <div className="rounded-xl border bg-violet-50 p-4"><p className="text-sm text-slate-600">Advances</p><p className="mt-2 text-2xl font-semibold">₹{reportTotals.current.advances.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-500">Previous: ₹{reportTotals.previous.advances.toLocaleString("en-IN")}</p></div>
                        <div className="rounded-xl border bg-orange-50 p-4"><p className="text-sm text-slate-600">Employee purchase deductions</p><p className="mt-2 text-2xl font-semibold">₹{reportTotals.current.purchaseDeductions.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-500">Previous: ₹{reportTotals.previous.purchaseDeductions.toLocaleString("en-IN")}</p></div>
                        <div className="rounded-xl border bg-rose-50 p-4"><p className="text-sm text-slate-600">Staff expenses</p><p className="mt-2 text-2xl font-semibold">₹{reportTotals.current.expenses.toLocaleString("en-IN")}</p><p className="mt-1 text-xs text-slate-500">Previous: ₹{reportTotals.previous.expenses.toLocaleString("en-IN")}</p></div>
                      </div>
                      <div className="grid gap-6 border-t p-6 lg:grid-cols-2">
                        <div className="rounded-xl border p-4">
                          <h3 className="font-semibold text-slate-900">Month-over-month trend</h3>
                          <p className="mt-1 text-sm text-slate-500">Payments, advances and expenses.</p>
                          <div className="mt-4 h-72">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={reportTrendData}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="month" />
                                <YAxis />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="salaryPaid" name="Salary paid" fill="#2563eb" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="advances" name="Advances" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                        <div className="rounded-xl border bg-slate-50 p-5">
                          <h3 className="font-semibold text-slate-900">Attendance summary</h3>
                          <p className="mt-1 text-sm text-slate-500">{selectedReportMonth}</p>
                          <div className="mt-5 grid grid-cols-2 gap-3">
                            <div className="rounded-lg border bg-white p-4"><p className="text-sm text-slate-500">Present days</p><p className="mt-2 text-2xl font-semibold">{reportTotals.current.presentDays}</p></div>
                            <div className="rounded-lg border bg-white p-4"><p className="text-sm text-slate-500">Absent / leave days</p><p className="mt-2 text-2xl font-semibold">{reportTotals.current.absentAndLeaveDays}</p></div>
                          </div>
                          <p className="mt-4 text-xs text-slate-500">Salary remaining is calculated after recorded payments, advances and attendance deductions.</p>
                        </div>
                      </div>
                      <div className="border-t">
                        <div className="p-6">
                          <h3 className="font-semibold text-slate-900">Employee payroll breakdown</h3>
                          <p className="mt-1 text-sm text-slate-500">Payroll detail for {selectedReportMonth}.</p>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[950px] text-left text-sm">
                            <thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-6 py-3">Employee</th><th className="px-6 py-3">Base salary</th><th className="px-6 py-3">Leave deduction</th><th className="px-6 py-3">Net salary</th><th className="px-6 py-3">Paid</th><th className="px-6 py-3">Advances</th><th className="px-6 py-3">Salary left</th></tr></thead>
                            <tbody className="divide-y">
                              {reportPeriod.ledger.map((record) => (
                                <tr key={record.employeeName}>
                                  <td className="px-6 py-4 font-medium">{record.employeeName}</td>
                                  <td className="px-6 py-4">₹{record.salary.toLocaleString("en-IN")}</td>
                                  <td className="px-6 py-4">₹{record.leaveDeduction.toLocaleString("en-IN")}</td>
                                  <td className="px-6 py-4">₹{record.netSalary.toLocaleString("en-IN")}</td>
                                  <td className="px-6 py-4">₹{record.totalPayments.toLocaleString("en-IN")}</td>
                                  <td className="px-6 py-4">₹{record.totalAdvances.toLocaleString("en-IN")}</td>
                                  <td className="px-6 py-4 font-semibold">₹{record.remainingSalary.toLocaleString("en-IN")}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {reportPeriod.ledger.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No payroll data for this month.</p>}
                        </div>
                      </div>
                    </>
                  )}
              <div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div>
            </div>
          </section>
        )}
        {active === "Audit logs" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8"><div className="rounded-xl border bg-white shadow-sm shadow-slate-100"><div className="border-b p-6"><h2 className="text-2xl font-semibold">Audit logs</h2><p className="mt-1 text-sm text-slate-500">Review recorded activity across the payroll workspace.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs font-medium text-slate-500"><tr><th className="px-6 py-3">Action</th><th className="px-6 py-3">Entity</th><th className="px-6 py-3">Details</th><th className="px-6 py-3">Actor</th><th className="px-6 py-3">Time</th></tr></thead><tbody className="divide-y">{auditLogs.map((log) => <tr key={log._id}><td className="px-6 py-4 font-medium">{log.action}</td><td className="px-6 py-4">{log.entity}</td><td className="px-6 py-4 text-slate-500">{log.details}</td><td className="px-6 py-4 text-slate-500">{log.actor}</td><td className="px-6 py-4 text-slate-500">{new Date(log.createdAt).toLocaleString()}</td></tr>)}</tbody></table>{auditLogs.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No audit activity recorded yet.</p>}</div><div className="border-t p-4"><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div></div></section>}
        {active === "Settings" && <section className="mx-auto max-w-[1500px] p-4 sm:p-8"><form onSubmit={saveSettings} className="max-w-2xl rounded-xl border bg-white shadow-sm shadow-slate-100"><div className="border-b p-6"><h2 className="text-2xl font-semibold">Settings</h2><p className="mt-1 text-sm text-slate-500">Manage company and payroll preferences.</p></div><div className="space-y-5 p-6"><label className="block text-sm font-medium text-slate-700">Company name<input required value={settingsForm.companyName} onChange={(event) => setSettingsForm({ ...settingsForm, companyName: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Admin email<input required type="email" value={settingsForm.adminEmail} onChange={(event) => setSettingsForm({ ...settingsForm, adminEmail: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><div className="grid gap-5 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700">Currency<select value={settingsForm.currency} onChange={(event) => setSettingsForm({ ...settingsForm, currency: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500"><option>INR</option><option>USD</option><option>EUR</option></select></label><label className="block text-sm font-medium text-slate-700">Payroll day<input required min="1" max="31" type="number" value={settingsForm.payrollDay} onChange={(event) => setSettingsForm({ ...settingsForm, payrollDay: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label></div></div><div className="flex gap-3 border-t p-6"><button disabled={savingSettings} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{savingSettings ? "Saving..." : "Save settings"}</button><button type="button" onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div></form></section>}
        {sectionDetails[active] && <section className="mx-auto max-w-[1500px] p-4 sm:p-8"><div className="rounded-xl border bg-white p-6 shadow-sm shadow-slate-100 sm:p-8"><div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><LayoutDashboard size={22} /></div><h2 className="mt-5 text-2xl font-semibold">{active}</h2><p className="mt-2 max-w-xl text-sm text-slate-500">{sectionDetails[active].description}</p><div className="mt-8 flex flex-wrap gap-3"><button onClick={() => showToast(`${sectionDetails[active].action} opened`)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">{sectionDetails[active].action}</button><button onClick={() => setActive("Dashboard")} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back to dashboard</button></div></div></section>}
      </main>
      {showExpenseForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => { setShowExpenseForm(false); setEditingExpense(null); }}><form onSubmit={saveExpense} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">{editingExpense ? "Edit expense" : "Add expense"}</h3><p className="mt-1 text-sm text-slate-500">This expense will be saved in MongoDB.</p></div><button type="button" onClick={() => { setShowExpenseForm(false); setEditingExpense(null); }} aria-label="Close expense form" className="text-slate-400"><X size={18} /></button></div><div className="mt-6 space-y-4"><label className="block text-sm font-medium text-slate-700">Category<select required value={expenseForm.category} onChange={(event) => setExpenseForm({ ...expenseForm, category: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500"><option>Travel</option><option>Meals</option><option>Office supplies</option><option>Training</option><option>Other</option></select></label><label className="block text-sm font-medium text-slate-700">Amount<input required min="1" type="number" value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Date<input required type="date" value={expenseForm.date} onChange={(event) => setExpenseForm({ ...expenseForm, date: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Description<input required value={expenseForm.description} onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} placeholder="Describe the expense" className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Status<select required value={expenseForm.status} onChange={(event) => setExpenseForm({ ...expenseForm, status: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500"><option>Pending</option><option>Approved</option></select></label></div><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => { setShowExpenseForm(false); setEditingExpense(null); }} className="rounded-lg border px-4 py-2 text-sm font-medium">Cancel</button><button disabled={savingExpense} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{savingExpense ? "Saving..." : editingExpense ? "Update expense" : "Save expense"}</button></div></form></div>}
      {showPaymentForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setShowPaymentForm(false)}><form onSubmit={savePayment} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">Record payment</h3><p className="mt-1 text-sm text-slate-500">This payment will be saved in MongoDB.</p></div><button type="button" onClick={() => setShowPaymentForm(false)} aria-label="Close payment form" className="text-slate-400"><X size={18} /></button></div><div className="mt-6 space-y-4"><label className="block text-sm font-medium text-slate-700">Employee<select required value={paymentForm.employeeName} onChange={(event) => setPaymentForm({ ...paymentForm, employeeName: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500">{allEmployees.map((employee) => <option key={employee.name} value={employee.name}>{employee.name}</option>)}</select></label><label className="block text-sm font-medium text-slate-700">Amount<input required min="1" type="number" value={paymentForm.amount} onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Date<input required type="date" value={paymentForm.date} onChange={(event) => setPaymentForm({ ...paymentForm, date: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Method<select required value={paymentForm.method} onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500"><option>Bank transfer</option><option>UPI</option><option>Cash</option></select></label><label className="block text-sm font-medium text-slate-700">Reference<input value={paymentForm.reference} onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })} placeholder="Optional transaction reference" className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label></div><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setShowPaymentForm(false)} className="rounded-lg border px-4 py-2 text-sm font-medium">Cancel</button><button disabled={savingPayment} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{savingPayment ? "Saving..." : "Save payment"}</button></div></form></div>}
      {showAdvanceForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setShowAdvanceForm(false)}><form onSubmit={saveAdvance} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">Add advance</h3><p className="mt-1 text-sm text-slate-500">This advance will be saved in MongoDB.</p></div><button type="button" onClick={() => setShowAdvanceForm(false)} aria-label="Close advance form" className="text-slate-400"><X size={18} /></button></div><div className="mt-6 space-y-4"><label className="block text-sm font-medium text-slate-700">Employee<select required value={advanceForm.employeeName} onChange={(event) => setAdvanceForm({ ...advanceForm, employeeName: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500">{allEmployees.map((employee) => <option key={employee.name} value={employee.name}>{employee.name}</option>)}</select></label><label className="block text-sm font-medium text-slate-700">Amount<input required min="1" type="number" value={advanceForm.amount} onChange={(event) => setAdvanceForm({ ...advanceForm, amount: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Date<input required type="date" value={advanceForm.date} onChange={(event) => setAdvanceForm({ ...advanceForm, date: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Purpose<input required value={advanceForm.purpose} onChange={(event) => setAdvanceForm({ ...advanceForm, purpose: event.target.value })} placeholder="Travel, emergency, equipment..." className="mt-1 w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500" /></label><label className="block text-sm font-medium text-slate-700">Payment method<select required value={advanceForm.method} onChange={(event) => setAdvanceForm({ ...advanceForm, method: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500"><option>Cash</option><option>Bank transfer</option><option>UPI</option></select></label></div><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setShowAdvanceForm(false)} className="rounded-lg border px-4 py-2 text-sm font-medium">Cancel</button><button disabled={savingAdvance} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{savingAdvance ? "Saving..." : "Save advance"}</button></div></form></div>}
      {showAttendanceForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => { setShowAttendanceForm(false); setEditingAttendance(false); }}><form onSubmit={saveAttendance} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">{editingAttendance ? "Edit attendance" : "Record attendance"}</h3><p className="mt-1 text-sm text-slate-500">{editingAttendance ? "Update the saved attendance status or reason." : "This record will be saved in MongoDB."}</p></div><button type="button" onClick={() => { setShowAttendanceForm(false); setEditingAttendance(false); }} aria-label="Close attendance form" className="text-slate-400"><X size={18} /></button></div>
        <div className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-slate-700">Employee<select required disabled={editingAttendance} value={attendanceForm.employeeName} onChange={(event) => setAttendanceForm({ ...attendanceForm, employeeName: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500 disabled:bg-slate-100">{allEmployees.map((employee) => <option key={employee.name} value={employee.name}>{employee.name}</option>)}</select></label>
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
        <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => { setShowAttendanceForm(false); setEditingAttendance(false); }} className="rounded-lg border px-4 py-2 text-sm font-medium">Cancel</button><button disabled={savingAttendance} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{savingAttendance ? "Saving..." : editingAttendance ? "Save changes" : "Save attendance"}</button></div>
      </form></div>}
      {showEmployeeForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-3 sm:p-6"
          onClick={() => { setShowEmployeeForm(false); setEditingEmployee(null); }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="employee-form-title"
            onSubmit={saveEmployee}
            onClick={(event) => event.stopPropagation()}
            className="my-auto flex max-h-[calc(100vh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:max-h-[calc(100vh-3rem)]"
          >
            <div className="flex shrink-0 items-start justify-between border-b px-5 py-4 sm:px-7 sm:py-5">
              <div>
                <h3 id="employee-form-title" className="text-xl font-semibold text-slate-900">{editingEmployee ? "Edit employee" : "Add employee"}</h3>
                <p className="mt-1 text-sm text-slate-500">{editingEmployee ? "Update employee and payroll details." : "Add the employee's details to your team."}</p>
              </div>
              <button type="button" onClick={() => { setShowEmployeeForm(false); setEditingEmployee(null); }} aria-label="Close employee form" className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
              <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Employee ID
                  <input required pattern="[A-Za-z0-9_-]{2,20}" value={employeeForm.employeeId} onChange={(event) => setEmployeeForm({ ...employeeForm, employeeId: event.target.value.toUpperCase() })} placeholder="EMP001" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                  <span className="mt-1 block text-xs font-normal text-slate-500">2-20 letters, numbers, hyphens or underscores.</span>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Full name
                  <input required value={employeeForm.name} onChange={(event) => setEmployeeForm({ ...employeeForm, name: event.target.value })} autoComplete="name" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Phone number
                  <input required type="tel" pattern="[0-9+()\\s-]{7,20}" value={employeeForm.phone} onChange={(event) => setEmployeeForm({ ...employeeForm, phone: event.target.value })} placeholder="+91 9876543210" autoComplete="tel" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Role
                  <input required value={employeeForm.role} onChange={(event) => setEmployeeForm({ ...employeeForm, role: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Joining date
                  <input required type="date" value={employeeForm.joiningDate} onChange={(event) => setEmployeeForm({ ...employeeForm, joiningDate: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Monthly salary
                  <input required min="0" type="number" value={employeeForm.salary} onChange={(event) => setEmployeeForm({ ...employeeForm, salary: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Leave allowance
                  <input required min="0" step="1" type="number" value={employeeForm.totalLeaveAllowance} onChange={(event) => setEmployeeForm({ ...employeeForm, totalLeaveAllowance: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Allowed leave days for this employee.</span>
                </label>
                <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
                  Designated store
                  <select required value={employeeForm.primaryBranchId} onChange={(event) => setEmployeeForm({ ...employeeForm, primaryBranchId: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                    <option value="" disabled>Select the employee&apos;s store</option>
                    {branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}
                  </select>
                  {branches.length === 0 && <span className="mt-1 block text-xs font-normal text-rose-600">Create a store in Attendance settings before adding employees.</span>}
                </label>
                <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700 sm:col-span-2">
                  <input type="checkbox" checked={employeeForm.whatsappOptIn} onChange={(event) => setEmployeeForm({ ...employeeForm, whatsappOptIn: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
                  <span><span className="font-medium">WhatsApp notifications</span><span className="mt-0.5 block text-xs text-slate-500">The employee has consented to receive attendance and payment updates.</span></span>
                </label>
              </div>
            </div>
            <div className="flex shrink-0 justify-end gap-3 border-t bg-slate-50 px-5 py-4 sm:px-7">
              <button type="button" onClick={() => { setShowEmployeeForm(false); setEditingEmployee(null); }} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100">Cancel</button>
              <button disabled={savingEmployee} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{savingEmployee ? "Saving..." : editingEmployee ? "Save changes" : "Add employee"}</button>
            </div>
          </form>
        </div>
      )}
      {showPayroll && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4"><div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"><div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">Generate monthly payroll</h3><p className="mt-1 text-sm text-slate-500">Create and save salary payments for this month.</p></div><button onClick={() => setShowPayroll(false)} aria-label="Close dialog" className="text-slate-400"><X size={18} /></button></div><div className="mt-6 rounded-lg border bg-slate-50 p-4"><div className="flex justify-between text-sm"><span className="text-slate-500">Payroll period</span><strong>{payrollMonth}</strong></div><div className="mt-3 flex justify-between text-sm"><span className="text-slate-500">Active employees</span><strong>{allEmployees.length} employees</strong></div><div className="mt-3 flex justify-between text-sm"><span className="text-slate-500">Estimated gross</span><strong>₹{totalSalary.toLocaleString("en-IN")}</strong></div><p className="mt-3 text-xs text-slate-500">Leave deductions, advances, and outstanding employee purchases are deducted before payments are created. Purchase balances not covered by salary carry forward. A second run for this month is blocked.</p></div><label className="mt-5 block text-sm font-medium text-slate-700">Payment method<select value={payrollPaymentMethod} onChange={(event) => setPayrollPaymentMethod(event.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 outline-none focus:border-blue-500"><option>Bank transfer</option><option>UPI</option><option>Cash</option></select></label><div className="mt-6 flex justify-end gap-3"><button onClick={() => setShowPayroll(false)} disabled={savingPayroll} className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50">Cancel</button><button onClick={generatePayroll} disabled={savingPayroll || allEmployees.length === 0} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{savingPayroll ? "Creating..." : "Generate records"}</button></div></div></div>}
      {panel && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setPanel(null)}><div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">{panel}</h3><p className="mt-1 text-sm text-slate-500">{panel === "Notifications" ? "Attendance manager updates for your workspace." : `This workspace is ready for ${panel.toLowerCase()}.`}</p></div><button onClick={() => setPanel(null)} aria-label="Close panel" className="text-slate-400"><X size={18} /></button></div><div className="mt-6 max-h-[60vh] space-y-3 overflow-y-auto">{panel === "Notifications" ? <>{notificationError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{notificationError}</p>}{notifications.length === 0 ? <p className="rounded-lg border bg-slate-50 p-4 text-sm text-slate-600">{notificationError ? "Notifications could not be loaded." : "No new notifications."}</p> : notifications.map((notification) => <article key={notification._id} className={`rounded-lg border p-4 ${notification.readAt ? "bg-white" : "border-blue-200 bg-blue-50/50"}`}><div className="flex items-start justify-between gap-3"><div><h4 className="text-sm font-semibold text-slate-900">{notification.title}</h4><p className="mt-1 text-sm text-slate-600">{notification.message}</p><time className="mt-2 block text-xs text-slate-400">{new Date(notification.createdAt).toLocaleString("en-IN")}</time></div>{!notification.readAt && <span className="rounded-full bg-blue-100 px-2 py-1 text-[10px] font-semibold text-blue-700">New</span>}</div></article>)}</> : <div className="rounded-lg border bg-slate-50 p-4 text-sm text-slate-600">{panel === "Account" ? "Signed in as Akshita Jain, Super Admin." : "Use the navigation to continue managing this area."}</div>}</div><div className="mt-6 flex justify-end gap-3"><button onClick={() => setPanel(null)} className="rounded-lg border px-4 py-2 text-sm font-medium text-slate-700">Done</button>{panel === "Account" && <button onClick={logout} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700">Log out</button>}</div></div></div>}
      {selectedEmployee && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4" onClick={() => setSelectedEmployee(null)}><div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}><div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">{selectedEmployee.name}</h3><p className="mt-1 text-sm text-slate-500">{selectedEmployee.role}</p></div><button onClick={() => setSelectedEmployee(null)} aria-label="Close employee details" className="text-slate-400"><X size={18} /></button></div><div className="mt-6 grid grid-cols-2 gap-3 rounded-lg border bg-slate-50 p-4 text-sm"><span className="text-slate-500">Phone</span><strong className="text-right">{selectedEmployee.phone || "—"}</strong><span className="text-slate-500">Joining date</span><strong className="text-right">{selectedEmployee.joiningDate || "—"}</strong><span className="text-slate-500">Leave allowance</span><strong className="text-right">{selectedEmployee.totalLeaveAllowance || 0} days</strong><span className="text-slate-500">Unpaid leave</span><strong className="text-right">{selectedEmployee.unpaidLeaveDays || 0} days</strong><span className="text-slate-500">Leave deduction</span><strong className="text-right">₹{(selectedEmployee.leaveDeduction || 0).toLocaleString("en-IN")}</strong><span className="text-slate-500">Net salary</span><strong className="text-right">{selectedEmployee.amount}</strong><span className="text-slate-500">Status</span><strong className="text-right">{selectedEmployee.status}</strong></div><div className="mt-6 flex justify-end"><button onClick={() => setSelectedEmployee(null)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white">Close</button></div></div></div>}
      {toast && <div role="status" className="fixed bottom-5 right-5 z-[60] rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}
