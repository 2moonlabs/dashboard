export function utcStartOfDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

// Weeks start on Monday; Date.UTC rolls a negative day back into the prior month.
export function utcStartOfWeek(date: Date) {
  const daysSinceMonday = (date.getUTCDay() + 6) % 7
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday))
}

export function utcStartOfMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

export function utcStartOfQuarter(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), Math.floor(date.getUTCMonth() / 3) * 3, 1))
}

export function utcStartOfYear(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
}

/** YYYY-MM-DD HH:MM:SS */
export function utcTime(ts: string) {
  return new Date(ts).toISOString().slice(0, 19).replace('T', ' ')
}

export function snapshotLabel(ts?: string | null) {
  return ts ? `Snapshot ${utcTime(ts)} UTC` : 'No snapshot'
}
