import {
  ensureMissingEmployeesAreAbsent,
  isAutoAbsenceCutoffReached,
} from "@/lib/auto-absence";

let started = false;

function millisecondsUntilNextCutoff(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value || 0);
  let cutoff = Date.UTC(part("year"), part("month") - 1, part("day"), 6, 29);
  if (cutoff <= now.getTime()) cutoff += 24 * 60 * 60 * 1000;
  return Math.max(1_000, cutoff - now.getTime());
}

export function startAttendanceAbsenceScheduler() {
  if (process.env.VERCEL || started) return;
  started = true;

  const schedule = (delay: number, run: () => void) => {
    setTimeout(run, delay);
  };

  const run = async () => {
    const now = new Date();
    if (!isAutoAbsenceCutoffReached(now)) {
      schedule(millisecondsUntilNextCutoff(now), () => void run());
      return;
    }

    try {
      const result = await ensureMissingEmployeesAreAbsent(now);
      if (result) {
        console.info("Automatic attendance absence processing completed", result);
        if (result.skippedDuplicateNames > 0) {
          console.warn("Automatic absence skipped duplicate employee names", result.skippedDuplicateNames);
        }
      }
      schedule(millisecondsUntilNextCutoff(now), () => void run());
    } catch (error) {
      console.error("Automatic attendance absence processing failed", error);
      schedule(60_000, () => void run());
    }
  };

  void run();
}
