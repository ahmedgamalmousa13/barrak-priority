import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { isValidPin, type PinResult, type PinStatus } from "./pin";
import { changePin, lockDevice, pinStatus, setupPin, unlockWithPin } from "./pin.server";

const pin = z.string().refine(isValidPin);
const FAILED: PinResult = { ok: false, message: "تعذّر التحقق الآن. حاول مرة أخرى بعد قليل." };

async function guarded(run: () => Promise<PinResult>): Promise<PinResult> {
  try {
    return await run();
  } catch (error) {
    console.error(error);
    return FAILED;
  }
}

export const getPinStatus = createServerFn({ method: "GET" }).handler(async (): Promise<PinStatus> => {
  setResponseHeader("Cache-Control", "no-store");
  return pinStatus();
});

export const setupPinFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ pin }).parse(d))
  .handler(({ data }) => guarded(() => setupPin(data.pin)));

export const unlockPinFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ pin }).parse(d))
  .handler(({ data }) => guarded(() => unlockWithPin(data.pin)));

export const changePinFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ currentPin: pin, nextPin: pin }).parse(d))
  .handler(({ data }) => guarded(() => changePin(data.currentPin, data.nextPin)));

export const lockDeviceFn = createServerFn({ method: "POST" }).handler(async (): Promise<PinResult> =>
  guarded(async () => {
    await lockDevice();
    return { ok: true };
  }),
);
