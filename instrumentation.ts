export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startAttendanceAbsenceScheduler } = await import("./lib/attendance-scheduler");
  startAttendanceAbsenceScheduler();
}
