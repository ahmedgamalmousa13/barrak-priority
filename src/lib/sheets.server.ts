// Server-only access to the operations Google Sheet through the connector gateway.
// Reads the six operation tabs; writes go to Delay_Reasons and nowhere else.
import { parseSheetDate, riyadhTimestamp, riyadhToday } from "./dates";
import {
  DEFAULT_BOOST_CODES,
  DEFAULT_GATE_CODES,
  DEFAULT_HOLDING_REASONS,
  DEFAULT_PROCCING_REASONS,
  DEFAULT_VEHICLE,
  DEFAULT_WEIGHTS,
  normalizeStage,
  type BranchInfo,
  type DelayReason,
  type Order,
  type ReasonOption,
  type RegionReady,
  type Settings,
  type Snapshot,
  type Threshold,
} from "./sheet-types";

const SPREADSHEET_ID = "1-EbUgqigKV5iDe1apmaC-uzvCbtBqgF-8cdlgRxYMMM";
const GATEWAY = `https://connector-gateway.lovable.dev/google_sheets/v4/spreadsheets/${SPREADSHEET_ID}`;
const WRITE_TAB = "Delay_Reasons";
const READ_RANGES = [
  "Orders_Mirror!A1:Z5000",
  "Delay_Reasons!A1:Z5000",
  "Settings!A1:Z500",
  "Branch_Region!A1:Z500",
  "Region_Ready_Qty!A1:Z200",
  "Sync_Log!A1:Z2000",
];
const REASON_COLUMNS = [
  "reason_id", "order_key", "product_tab", "stage", "reason_code", "reason_label_ar",
  "note", "recorded_by", "recorded_at", "reason_status", "expected_ready_date", "resolved_at",
];

export class ConnectionError extends Error {}

async function gateway(path: string, init?: RequestInit): Promise<unknown> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const sheetsKey = process.env["GOOGLE_SHEETS_API_KEY"];
  if (!lovableKey || !sheetsKey) throw new ConnectionError("missing credentials");
  const response = await fetch(`${GATEWAY}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": sheetsKey,
      "Content-Type": "application/json",
    },
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Google Sheets request failed [${response.status}]: ${body}`);
    if (response.status === 401 || response.status === 403) {
      throw new ConnectionError(`status ${response.status}`);
    }
    throw new Error(`Google Sheets request failed [${response.status}]`);
  }
  return response.json();
}

type Row = Record<string, string>;
const cell = (row: Row, key: string) => row[key] ?? "";
const num = (raw: string) => {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

function toRows(values: unknown[][] | undefined): Row[] {
  const [head, ...rows] = values ?? [];
  if (!head) return [];
  const keys = head.map((h) => String(h).trim());
  return rows
    .filter((r) => r.some((c) => String(c ?? "").trim() !== ""))
    .map((r) => {
      const out: Row = {};
      keys.forEach((k, i) => {
        out[k] = String(r[i] ?? "").trim();
      });
      return out;
    });
}

interface Raw {
  tables: (unknown[][] | undefined)[];
}

async function fetchRaw(): Promise<Raw> {
  const query = READ_RANGES.map((r) => `ranges=${r}`).join("&");
  const json = (await gateway(`/values:batchGet?${query}`)) as {
    valueRanges?: { values?: unknown[][] }[];
  };
  return { tables: READ_RANGES.map((_, i) => json.valueRanges?.[i]?.values) };
}

function parseSettings(rows: Row[]): Settings {
  const thresholds: Threshold[] = [];
  const holdingReasons: ReasonOption[] = [];
  const proccingReasons: ReasonOption[] = [];
  const weights = { ...DEFAULT_WEIGHTS };
  const vehicle = { ...DEFAULT_VEHICLE };
  const gateCodes: string[] = [];
  const boostCodes: string[] = [];
  let sawEffect = false;
  for (const r of rows) {
    const type = cell(r, "setting_type").toLowerCase();
    const stage = normalizeStage(cell(r, "stage"));
    const code = cell(r, "reason_code");
    const value = cell(r, "alert_after_days");
    if (type === "threshold" && stage && stage !== "done" && value) {
      thresholds.push({ productTab: cell(r, "product_tab"), stage, days: num(value) });
    } else if (type === "reason" && code) {
      const option = { code, label: cell(r, "reason_label_ar") || code };
      if (stage === "holding") holdingReasons.push(option);
      if (stage === "Proccing") proccingReasons.push(option);
    } else if (type === "priority_weight" && value) {
      if (code === "age") weights.age = num(value);
      if (code === "region_ready_truck") weights.region = num(value);
      if (code === "grouping") weights.grouping = num(value);
      if (code === "branch_priority") weights.branch = num(value);
      if (code === "load_contribution") weights.load = num(value);
    } else if (type === "reason_effect" && code) {
      sawEffect = true;
      const effect = cell(r, "notes").toLowerCase();
      if (effect.startsWith("exclude")) gateCodes.push(code);
      if (effect.startsWith("boost")) boostCodes.push(code);
    } else if (type === "vehicle_capacity" && value) {
      if (code === "truck_capacity_doors") vehicle.truck = num(value);
      if (code === "trailer_capacity_doors") vehicle.trailer = num(value);
      if (code === "truck_urgent_days") vehicle.truckUrgentDays = num(value);
      if (code === "trailer_urgent_days") vehicle.trailerUrgentDays = num(value);
      if (code === "trailer_start_qty") vehicle.trailerStartQty = num(value);
    }
  }
  return {
    thresholds,
    holdingReasons: holdingReasons.length ? holdingReasons : DEFAULT_HOLDING_REASONS,
    proccingReasons: proccingReasons.length ? proccingReasons : DEFAULT_PROCCING_REASONS,
    weights,
    gateCodes: sawEffect ? gateCodes : DEFAULT_GATE_CODES,
    boostCodes: sawEffect ? boostCodes : DEFAULT_BOOST_CODES,
    vehicle,
  };
}

function buildSnapshot(raw: Raw, now: Date): Snapshot {
  const today = riyadhToday(now);
  const date = (v: string) => parseSheetDate(v, today);

  const orders: Order[] = [];
  for (const r of toRows(raw.tables[0])) {
    const stage = normalizeStage(cell(r, "stage"));
    const orderKey = cell(r, "order_key");
    if (!stage || !orderKey) continue;
    orders.push({
      orderKey,
      productTab: cell(r, "product_tab"),
      stage,
      branch: cell(r, "branch_salesperson"),
      saleOrder: cell(r, "sale_order"),
      reference: cell(r, "reference"),
      product: cell(r, "product"),
      qty: num(cell(r, "qty")),
      widthCm: cell(r, "width_cm"),
      heightCm: cell(r, "height_cm"),
      color: cell(r, "color_ral"),
      startDate: date(cell(r, "start_date")),
      productionDate: date(cell(r, "production_date")),
      doneDate: date(cell(r, "done_date")),
      note: cell(r, "note"),
      originNote: cell(r, "origin_note"),
      duplicateCount: num(cell(r, "duplicate_reference_count")) || 1,
      duplicateMeaning: cell(r, "duplicate_meaning"),
    });
  }

  const reasons: DelayReason[] = toRows(raw.tables[1])
    .filter((r) => cell(r, "reason_id") && cell(r, "order_key"))
    .map((r) => ({
      reasonId: cell(r, "reason_id"),
      orderKey: cell(r, "order_key"),
      productTab: cell(r, "product_tab"),
      stage: normalizeStage(cell(r, "stage")),
      reasonCode: cell(r, "reason_code"),
      reasonLabel: cell(r, "reason_label_ar"),
      note: cell(r, "note"),
      recordedBy: cell(r, "recorded_by"),
      recordedAt: date(cell(r, "recorded_at")),
      status:
        cell(r, "reason_status").toLowerCase() === "resolved" || cell(r, "resolved_at")
          ? "resolved"
          : "active",
      expectedReadyDate: date(cell(r, "expected_ready_date")),
      resolvedAt: date(cell(r, "resolved_at")),
    }));

  const branches: BranchInfo[] = toRows(raw.tables[3])
    .filter((r) => cell(r, "branch_salesperson"))
    .map((r) => ({
      branch: cell(r, "branch_salesperson"),
      region: cell(r, "region"),
      routeOrder: cell(r, "route_order") ? num(cell(r, "route_order")) : null,
      priority: cell(r, "branch_priority") || "normal",
    }));

  // Region_Ready_Qty can hold leftover branch-level rows: keep rows named after a real region.
  const knownRegions = new Set(branches.map((b) => b.region));
  const readyByRegion = new Map<string, RegionReady>();
  for (const r of toRows(raw.tables[4])) {
    const region = cell(r, "region");
    if (!knownRegions.has(region)) continue;
    readyByRegion.set(region, {
      region,
      readyOrders: num(cell(r, "ready_orders")),
      readyQty: num(cell(r, "ready_qty_doors")),
      oldestDoneDate: date(cell(r, "oldest_done_date")),
    });
  }

  const syncRows = toRows(raw.tables[5]);
  const lastSyncRow = syncRows[syncRows.length - 1];

  return {
    orders,
    reasons,
    settings: parseSettings(toRows(raw.tables[2])),
    branches,
    regionReady: [...readyByRegion.values()],
    lastSync: lastSyncRow ? cell(lastSyncRow, "synced_at") || null : null,
    lastSyncTotal: lastSyncRow ? cell(lastSyncRow, "total_open_orders") || null : null,
    today,
  };
}

export async function loadSnapshot(): Promise<Snapshot> {
  return buildSnapshot(await fetchRaw(), new Date());
}

function reasonHeader(raw: Raw): string[] {
  const head = (raw.tables[1]?.[0] ?? []).map((h) => String(h).trim());
  if (head.length === 0) return REASON_COLUMNS;
  for (const col of REASON_COLUMNS) {
    if (!head.includes(col)) throw new Error(`Delay_Reasons is missing the column ${col}`);
  }
  return head;
}

export interface NewReason {
  orderKey: string;
  stage: "holding" | "Proccing";
  reasonCode: string;
  note: string;
  recordedBy: string;
  expectedReadyDate: string | null;
}

/** Appends one row to Delay_Reasons. Returns a user-facing problem, or null on success. */
export async function appendReason(input: NewReason): Promise<string | null> {
  const raw = await fetchRaw();
  const now = new Date();
  const snapshot = buildSnapshot(raw, now);
  const order = snapshot.orders.find((o) => o.orderKey === input.orderKey);
  if (!order) return "الطلب غير موجود في Orders_Mirror. حدّث البيانات وحاول مرة أخرى.";
  if (order.stage !== input.stage) return "تغيّرت مرحلة الطلب. حدّث البيانات وحاول مرة أخرى.";
  const options =
    input.stage === "holding" ? snapshot.settings.holdingReasons : snapshot.settings.proccingReasons;
  const option = options.find((o) => o.code === input.reasonCode);
  if (!option) return "السبب غير موجود في قائمة الأسباب.";

  const values: Row = {
    reason_id: `R-${now.getTime().toString(36)}-${crypto.randomUUID().slice(0, 6)}`,
    order_key: order.orderKey,
    product_tab: order.productTab,
    stage: input.stage,
    reason_code: option.code,
    reason_label_ar: option.label,
    note: input.note,
    recorded_by: input.recordedBy,
    recorded_at: riyadhTimestamp(now),
    reason_status: "active",
    expected_ready_date: input.expectedReadyDate ?? "",
    resolved_at: "",
  };
  const row = reasonHeader(raw).map((col) => values[col] ?? "");
  // RAW keeps notes as plain text, so a note can never become a formula.
  await gateway(`/values/${WRITE_TAB}!A:Z:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    body: JSON.stringify({ values: [row] }),
  });
  return null;
}

/** Marks one Delay_Reasons row resolved. Returns a user-facing problem, or null on success. */
export async function resolveReasonRow(reasonId: string): Promise<string | null> {
  const raw = await fetchRaw();
  const header = reasonHeader(raw);
  const idCol = header.indexOf("reason_id");
  const rows = raw.tables[1] ?? [];
  const index = rows.findIndex((r, i) => i > 0 && String(r[idCol] ?? "").trim() === reasonId);
  if (index < 1) return "السبب غير موجود في Delay_Reasons.";
  const rowNumber = index + 1;
  const letter = (col: string) => String.fromCharCode(65 + header.indexOf(col));
  await gateway(`/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: [
        { range: `${WRITE_TAB}!${letter("reason_status")}${rowNumber}`, values: [["resolved"]] },
        { range: `${WRITE_TAB}!${letter("resolved_at")}${rowNumber}`, values: [[riyadhTimestamp(new Date())]] },
      ],
    }),
  });
  return null;
}
