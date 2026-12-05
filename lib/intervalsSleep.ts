export interface SleepTotal { day: string; minutes: number }

export function dailySleepTotals(records: unknown, oldest: string, newest: string): SleepTotal[] {
  if (!Array.isArray(records)) throw new Error("Invalid wellness response");
  const totals = new Map<string, number>();
  for (const row of records) {
    if (!row || typeof row.id !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.id) || row.id < oldest || row.id > newest) continue;
    const date = new Date(row.id + "T00:00:00Z");
    if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== row.id) continue;
    if (!Number.isInteger(row.sleepSecs) || row.sleepSecs < 30 || row.sleepSecs > 86400) continue;
    totals.set(row.id, Math.round(row.sleepSecs / 60));
  }
  return [...totals].map(([day, minutes]) => ({day, minutes}));
}
