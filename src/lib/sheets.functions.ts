import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { isUnlocked } from "./pin.server";
import { ConnectionError, appendReasons, loadSnapshot, resolveReasonRow } from "./sheets.server";
import type { BulkWriteResult, SnapshotResult, WriteResult } from "./sheet-types";

const CONNECTION_MESSAGE = "ربط Google Sheets غير مفعّل أو يحتاج إلى إعادة تفويض.";
const LOCKED_MESSAGE = "انتهت الجلسة. أدخل الرقم السري من جديد.";
const GENERIC_MESSAGE = "تعذّر الوصول إلى الشيت الآن. حاول مرة أخرى بعد قليل.";

function failure(error: unknown): string {
  console.error(error);
  return error instanceof ConnectionError ? CONNECTION_MESSAGE : GENERIC_MESSAGE;
}

export const getSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<SnapshotResult> => {
    setResponseHeader("Cache-Control", "no-store");
    try {
      // The PIN gate: no sheet read or write happens for a device that is not unlocked.
      if (!(await isUnlocked())) return { status: "locked" };
      return { status: "ok", snapshot: await loadSnapshot() };
    } catch (error) {
      return error instanceof ConnectionError
        ? { status: "connection", message: CONNECTION_MESSAGE }
        : { status: "error", message: failure(error) };
    }
  },
);

const reasonInput = z.object({
  orderKey: z.string().trim().min(1).max(300),
  stage: z.enum(["holding", "Proccing"]),
  reasonCode: z.string().trim().min(1).max(80),
  note: z.string().trim().max(500),
  recordedBy: z.string().trim().max(60),
  expectedReadyDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});

export const saveReason = createServerFn({ method: "POST" })
  .inputValidator((d) => reasonInput.parse(d))
  .handler(async ({ data }): Promise<WriteResult> => {
    try {
      if (!(await isUnlocked())) return { ok: false, message: LOCKED_MESSAGE };
      const { orderKey, stage, ...rest } = data;
      const result = await appendReasons({ ...rest, orderKeys: [orderKey], expectedStage: stage });
      const problem = result.failed[0]?.problem;
      return problem ? { ok: false, message: problem } : { ok: true };
    } catch (error) {
      return { ok: false, message: failure(error) };
    }
  });

const bulkInput = z.object({
  orderKeys: z.array(z.string().trim().min(1).max(300)).min(1).max(500),
  reasonCode: z.string().trim().min(1).max(80),
  note: z.string().trim().max(500),
  recordedBy: z.string().trim().max(60),
  expectedReadyDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});

/** One reason for many orders: one separate Delay_Reasons row per order, one batch append. */
export const saveReasonBulk = createServerFn({ method: "POST" })
  .inputValidator((d) => bulkInput.parse(d))
  .handler(async ({ data }): Promise<BulkWriteResult> => {
    const allFailed = (message: string): BulkWriteResult => ({ saved: [], failed: data.orderKeys, message });
    try {
      if (!(await isUnlocked())) return allFailed(LOCKED_MESSAGE);
      const result = await appendReasons(data);
      return {
        saved: result.saved,
        failed: result.failed.map((f) => f.orderKey),
        message: result.failed[0]?.problem ?? null,
      };
    } catch (error) {
      return allFailed(failure(error));
    }
  });

export const resolveReason = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ reasonId: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }): Promise<WriteResult> => {
    try {
      if (!(await isUnlocked())) return { ok: false, message: LOCKED_MESSAGE };
      const problem = await resolveReasonRow(data.reasonId);
      return problem ? { ok: false, message: problem } : { ok: true };
    } catch (error) {
      return { ok: false, message: failure(error) };
    }
  });
