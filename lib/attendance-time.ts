export function getIndiaAttendanceTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    hour: Number(part("hour")),
    minute: Number(part("minute")),
  };
}

export function isAttendanceCutoffReached(date = new Date()) {
  const { hour, minute } = getIndiaAttendanceTime(date);
  return hour > 11 || (hour === 11 && minute >= 59);
}

export function hasShiftStarted(shiftStart: string, shiftEnd: string, timezone: string, date = new Date()) {
  const parseMinutes = (time: string) => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
    if (!match) throw new Error("Attendance shift time must use HH:mm format");
    return Number(match[1]) * 60 + Number(match[2]);
  };
  const startMinutes = parseMinutes(shiftStart);
  const endMinutes = parseMinutes(shiftEnd);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  const currentMinutes = part("hour") * 60 + part("minute");

  return startMinutes <= endMinutes
    ? currentMinutes >= startMinutes
    : currentMinutes >= startMinutes || currentMinutes < endMinutes;
}
