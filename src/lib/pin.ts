// Browser-safe PIN rules and result types. The PIN itself is only ever checked on the server.

export const PIN_MAX_FAILURES = 5;
export const PIN_LOCK_MINUTES = 5;
export const PIN_REMEMBER_DAYS = 30;

/** A PIN is 4 to 6 digits, nothing else. */
export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export interface PinStatus {
  configured: boolean;
  unlocked: boolean;
}

export type PinResult = { ok: true } | { ok: false; message: string };
