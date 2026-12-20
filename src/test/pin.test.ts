import { describe, expect, it } from "vitest";
import { PIN_LOCK_MINUTES, PIN_MAX_FAILURES, PIN_REMEMBER_DAYS, isValidPin } from "@/lib/pin";

describe("PIN rules", () => {
  it("accepts only 4 to 6 digits", () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("123456")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("1234567")).toBe(false);
    expect(isValidPin("12a4")).toBe(false);
    expect(isValidPin(" 1234")).toBe(false);
  });

  it("locks 5 minutes after 5 failures and remembers a device 30 days", () => {
    expect(PIN_MAX_FAILURES).toBe(5);
    expect(PIN_LOCK_MINUTES).toBe(5);
    expect(PIN_REMEMBER_DAYS).toBe(30);
  });
});
