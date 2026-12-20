import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ConnectionError, appendReason, loadSnapshot, resolveReasonRow } from "./sheets.server";
import type { SnapshotResult, WriteResult } from "./sheet-types";

const CONNECTION_MESSAGE = "ربط Google Sheets غير مفعّل أو يحتاج إلى إعادة تفويض.";
const GENERIC_MESSAGE = "تعذّر الوصول إلى الشيت الآن. حاول مرة أخرى بعد قليل.";

function failure(error: unknown): string {
  console.error(error);
  return error instanceof ConnectionError ? CONNECTION_MESSAGE : GENERIC_MESSAGE;
}

export const getSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<SnapshotResult> => {
    try {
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
      const problem = await appendReason(data);
      return problem ? { ok: false, message: problem } : { ok: true };
    } catch (error) {
      return { ok: false, message: failure(error) };
    }
  });

export const resolveReason = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ reasonId: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }): Promise<WriteResult> => {
    try {
      const problem = await resolveReasonRow(data.reasonId);
      return problem ? { ok: false, message: problem } : { ok: true };
    } catch (error) {
      return { ok: false, message: failure(error) };
    }
  });
