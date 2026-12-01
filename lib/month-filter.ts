export function getRequestedMonth(request: Request) {
  const month = new URL(request.url).searchParams.get("month");
  if (month === null) return { month: null, valid: true };
  return { month, valid: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) };
}

export function getDatePrefixFilter(month: string) {
  return { date: { $regex: `^${month}` } };
}
