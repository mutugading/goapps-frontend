// Shared constants of the calendar BFF routes (T208, D-116): mirror calendar.proto field rules.

export const HOLIDAY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
/** Empty is stored as HOLIDAY, the only status the legacy calendar ever held. */
export const HOLIDAY_STATUSES = ["", "HOLIDAY"] as const
