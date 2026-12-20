// Shared, browser-safe types for the Google Sheet snapshot.

export type Stage = "holding" | "Proccing" | "done";

export interface Order {
  orderKey: string;
  productTab: string;
  stage: Stage;
  branch: string;
  saleOrder: string;
  reference: string;
  product: string;
  qty: number;
  widthCm: string;
  heightCm: string;
  color: string;
  startDate: string | null;
  productionDate: string | null;
  doneDate: string | null;
  note: string;
  originNote: string;
  duplicateCount: number;
  duplicateMeaning: string;
}

export interface DelayReason {
  reasonId: string;
  orderKey: string;
  productTab: string;
  stage: Stage | "";
  reasonCode: string;
  reasonLabel: string;
  note: string;
  recordedBy: string;
  recordedAt: string | null;
  status: "active" | "resolved";
  expectedReadyDate: string | null;
  resolvedAt: string | null;
}

export interface ReasonOption {
  code: string;
  label: string;
}

export interface Threshold {
  productTab: string;
  stage: Stage;
  days: number;
}

export interface Weights {
  age: number;
  region: number;
  grouping: number;
  branch: number;
  load: number;
}

export interface Vehicle {
  truck: number;
  trailer: number;
  truckUrgentDays: number;
  trailerUrgentDays: number;
  trailerStartQty: number;
}

export interface Settings {
  thresholds: Threshold[];
  holdingReasons: ReasonOption[];
  proccingReasons: ReasonOption[];
  weights: Weights;
  gateCodes: string[];
  boostCodes: string[];
  vehicle: Vehicle;
}

export interface BranchInfo {
  branch: string;
  region: string;
  routeOrder: number | null;
  priority: string;
}

export interface RegionReady {
  region: string;
  readyOrders: number;
  readyQty: number;
  oldestDoneDate: string | null;
}

export interface Snapshot {
  orders: Order[];
  reasons: DelayReason[];
  settings: Settings;
  branches: BranchInfo[];
  regionReady: RegionReady[];
  lastSync: string | null;
  lastSyncTotal: string | null;
  /** Today's date in factory (Riyadh) time, YYYY-MM-DD. */
  today: string;
}

export type SnapshotResult =
  | { status: "ok"; snapshot: Snapshot }
  | { status: "locked" }
  | { status: "connection"; message: string }
  | { status: "error"; message: string };

export type WriteResult = { ok: true } | { ok: false; message: string };

/** Order keys that were saved and those that were not, with the first problem if any. */
export interface BulkWriteResult {
  saved: string[];
  failed: string[];
  message: string | null;
}

export const DEFAULT_WEIGHTS: Weights = { age: 35, region: 30, grouping: 15, branch: 10, load: 10 };

export const DEFAULT_VEHICLE: Vehicle = {
  truck: 25,
  trailer: 70,
  truckUrgentDays: 10,
  trailerUrgentDays: 8,
  trailerStartQty: 50,
};

export const DEFAULT_HOLDING_REASONS: ReasonOption[] = [
  { code: "material_not_ready", label: "الخامة غير جاهزة" },
  { code: "color_not_available", label: "اللون غير متوفر" },
  { code: "accessories_not_ready", label: "الإكسسوارات غير جاهزة" },
  { code: "waiting_truck_load", label: "بانتظار اكتمال حمولة المنطقة" },
  { code: "lower_priority", label: "أولوية أقل من طلبات أخرى" },
  { code: "capacity", label: "طاقة الخط ممتلئة" },
  { code: "incomplete_info", label: "بيانات الطلب غير مكتملة" },
  { code: "customer_branch_hold", label: "توقف من العميل/الفرع" },
  { code: "other", label: "سبب آخر" },
];

export const DEFAULT_PROCCING_REASONS: ReasonOption[] = [
  { code: "machine_breakdown", label: "عطل ماكينة" },
  { code: "labour_shortage", label: "نقص عمالة" },
  { code: "material_shortage", label: "نقص خامة أثناء التنفيذ" },
  { code: "spec_change", label: "تعديل مواصفة الباب" },
  { code: "rework_quality", label: "إعادة عمل/جودة مؤكدة من المشرف" },
  { code: "waiting_powder", label: "بانتظار الدهان" },
  { code: "waiting_accessories", label: "بانتظار إكسسوارات" },
  { code: "capacity_overload", label: "حمل زائد على الخط" },
  { code: "other", label: "سبب آخر" },
];

export const DEFAULT_GATE_CODES = [
  "material_not_ready",
  "color_not_available",
  "accessories_not_ready",
];
export const DEFAULT_BOOST_CODES = ["waiting_truck_load"];
export const CONFIRMED_REWORK_CODE = "rework_quality";
export const DEFAULT_THRESHOLD_DAYS = 7;

/** Material / colour / accessories reasons ask for an optional expected-ready date. */
export function reasonAsksForDate(code: string): boolean {
  return /material|colou?r|accessor/i.test(code);
}

export function normalizeStage(raw: string): Stage | "" {
  const s = raw.trim().toLowerCase();
  if (s === "holding") return "holding";
  if (s === "proccing" || s === "processing") return "Proccing";
  if (s.startsWith("done")) return "done";
  return "";
}
