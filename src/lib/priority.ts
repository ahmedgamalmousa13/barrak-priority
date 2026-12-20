// Pure rules: priority score, delay alerts, loading groups and dashboard numbers.
import { daysBetween } from "./dates";
import {
  CONFIRMED_REWORK_CODE,
  DEFAULT_THRESHOLD_DAYS,
  type BranchInfo,
  type DelayReason,
  type Order,
  type Settings,
  type Snapshot,
  type Stage,
  type Vehicle,
} from "./sheet-types";

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

export const UNKNOWN_REGION = "غير محددة";

export function thresholdFor(settings: Settings, productTab: string, stage: Stage): number {
  const hit = settings.thresholds.find((t) => t.productTab === productTab && t.stage === stage);
  return hit && hit.days > 0 ? hit.days : DEFAULT_THRESHOLD_DAYS;
}

export function branchMap(branches: BranchInfo[]): Map<string, BranchInfo> {
  return new Map(branches.map((b) => [b.branch.toLowerCase(), b]));
}

export function regionOfOrder(map: Map<string, BranchInfo>, order: Order): string {
  return map.get(order.branch.toLowerCase())?.region || UNKNOWN_REGION;
}

/** Days the order has spent in its current stage. */
export function stageAge(order: Order, today: string): number | null {
  const from =
    order.stage === "holding"
      ? order.startDate
      : order.stage === "Proccing"
        ? (order.productionDate ?? order.startDate)
        : (order.doneDate ?? order.productionDate);
  const days = daysBetween(from, today);
  return days === null ? null : Math.max(0, days);
}

/** Latest unresolved reason recorded for the order's current stage. */
export function activeReasonFor(order: Order, reasons: DelayReason[]): DelayReason | null {
  let found: DelayReason | null = null;
  for (const r of reasons) {
    if (r.orderKey === order.orderKey && r.stage === order.stage && r.status === "active") found = r;
  }
  return found;
}

/** A reason holds until its expected-ready date arrives, or until resolved when it has none. */
export function reasonInEffect(reason: DelayReason, today: string): boolean {
  if (reason.status !== "active") return false;
  if (!reason.expectedReadyDate) return true;
  return (daysBetween(today, reason.expectedReadyDate) ?? 0) > 0;
}

export interface RegionStat {
  readyQty: number;
  oldestWaitDays: number | null;
}

export function regionStats(snapshot: Snapshot): Map<string, RegionStat> {
  const stats = new Map<string, RegionStat>();
  const map = branchMap(snapshot.branches);
  for (const o of snapshot.orders) {
    if (o.stage !== "done") continue;
    const region = regionOfOrder(map, o);
    const cur = stats.get(region) ?? { readyQty: 0, oldestWaitDays: null };
    const wait = stageAge(o, snapshot.today);
    cur.readyQty += o.qty;
    if (wait !== null && (cur.oldestWaitDays === null || wait > cur.oldestWaitDays)) {
      cur.oldestWaitDays = wait;
    }
    stats.set(region, cur);
  }
  // Region_Ready_Qty is the stated source for ready doors: it wins where it has the region.
  for (const r of snapshot.regionReady) {
  // For the oldest wait, the longer of the two sources is kept so no waiting door is understated.
    const fromTab = daysBetween(r.oldestDoneDate, snapshot.today);
    const fromOrders = stats.get(r.region)?.oldestWaitDays ?? null;
    const waits = [fromTab, fromOrders].filter((v): v is number => v !== null);
    stats.set(r.region, {
      readyQty: r.readyQty,
      oldestWaitDays: waits.length ? Math.max(0, ...waits) : null,
    });
  }
  return stats;
}

export interface ScorePart {
  key: "age" | "region" | "grouping" | "branch" | "load";
  label: string;
  weight: number;
  points: number;
  detail: string;
}

export interface RankedOrder {
  order: Order;
  region: string;
  ageDays: number | null;
  threshold: number;
  score: number;
  parts: ScorePart[];
  /** In-effect "waiting for regional load" reason that boosts the score. */
  boostReason: DelayReason | null;
  /** Unresolved reason whose expected-ready date has arrived. */
  expiredReason: DelayReason | null;
}

export interface HeldOrder {
  order: Order;
  region: string;
  ageDays: number | null;
  reason: DelayReason;
}

export interface Priorities {
  ranked: RankedOrder[];
  waitingMaterials: HeldOrder[];
  postponed: HeldOrder[];
}

const similarityKey = (o: Order) =>
  [o.productTab, o.color, o.widthCm, o.heightCm].map((v) => v.trim().toLowerCase()).join("|");

export function buildPriorities(snapshot: Snapshot): Priorities {
  const { settings, today } = snapshot;
  const map = branchMap(snapshot.branches);
  const stats = regionStats(snapshot);
  const gate = new Set(settings.gateCodes);
  const boost = new Set(settings.boostCodes);
  const w = settings.weights;
  const totalWeight = w.age + w.region + w.grouping + w.branch + w.load || 100;
  const truck = settings.vehicle.truck || 25;
  const urgentDays = settings.vehicle.truckUrgentDays || 10;

  const waitingMaterials: HeldOrder[] = [];
  const postponed: HeldOrder[] = [];
  const competing: { order: Order; boostReason: DelayReason | null; expiredReason: DelayReason | null }[] = [];

  for (const order of snapshot.orders) {
    if (order.stage !== "holding") continue;
    const reason = activeReasonFor(order, snapshot.reasons);
    const inEffect = reason !== null && reasonInEffect(reason, today);
    if (reason && inEffect && !boost.has(reason.reasonCode)) {
      const held: HeldOrder = {
        order,
        region: regionOfOrder(map, order),
        ageDays: stageAge(order, today),
        reason,
      };
      (gate.has(reason.reasonCode) ? waitingMaterials : postponed).push(held);
      continue;
    }
    competing.push({
      order,
      boostReason: reason && inEffect ? reason : null,
      expiredReason: reason && !inEffect ? reason : null,
    });
  }

  const groupSizes = new Map<string, number>();
  for (const c of competing) {
    const k = similarityKey(c.order);
    groupSizes.set(k, (groupSizes.get(k) ?? 0) + 1);
  }

  const ranked = competing.map(({ order, boostReason, expiredReason }): RankedOrder => {
    const region = regionOfOrder(map, order);
    const threshold = thresholdFor(settings, order.productTab, "holding");
    const ageDays = stageAge(order, today);
    const stat = region === "factory" || region === UNKNOWN_REGION ? undefined : stats.get(region);
    const readyQty = stat?.readyQty ?? 0;
    const wait = stat?.oldestWaitDays ?? null;

    // Age: half the points at the product's alert threshold, all of them at twice the threshold.
    const ageFactor = ageDays === null ? 0 : clamp01(ageDays / (threshold * 2));

    const qtyRatio = clamp01(readyQty / truck);
    const waitRatio = clamp01((wait ?? 0) / urgentDays);
    const hasRoute = region !== "factory" && region !== UNKNOWN_REGION;
    const regionFactor = !hasRoute
      ? 0
      : boostReason
        ? Math.max(qtyRatio, waitRatio)
        : 0.6 * qtyRatio + 0.4 * waitRatio;

    const similar = (groupSizes.get(similarityKey(order)) ?? 1) - 1;
    const groupFactor = clamp01(similar / 3);

    const prio = (map.get(order.branch.toLowerCase())?.priority ?? "normal").toLowerCase();
    const branchFactor = /high|urgent|vip|عالي/.test(prio) ? 1 : /low|منخفض/.test(prio) ? 0 : 0.5;

    const remaining = truck - (readyQty % truck);
    const loadFactor = clamp01(order.qty / remaining);

    const parts: ScorePart[] = [
      {
        key: "age",
        label: "عمر الطلب",
        weight: w.age,
        points: round1(w.age * ageFactor),
        detail:
          ageDays === null ? "تاريخ البدء غير مسجل" : `${ageDays} يوم في holding · حد التنبيه ${threshold} يوم`,
      },
      {
        key: "region",
        label: "حمولة المنطقة",
        weight: w.region,
        points: round1(w.region * regionFactor),
        detail: !hasRoute
          ? "لا توجد منطقة تحميل لهذا الفرع"
          : `جاهز ${readyQty} من ${truck} باب` +
            (wait === null ? "" : ` · أقدم انتظار ${wait} يوم`) +
            (boostReason ? " · معزّز: بانتظار الحمولة" : ""),
      },
      {
        key: "grouping",
        label: "تجميع مشابه",
        weight: w.grouping,
        points: round1(w.grouping * groupFactor),
        detail: similar > 0 ? `${similar} طلب بنفس المنتج واللون والمقاس` : "لا توجد طلبات مشابهة",
      },
      {
        key: "branch",
        label: "أولوية الفرع",
        weight: w.branch,
        points: round1(w.branch * branchFactor),
        detail: branchFactor === 1 ? "فرع ذو أولوية عالية" : branchFactor === 0 ? "فرع ذو أولوية منخفضة" : "أولوية عادية",
      },
      {
        key: "load",
        label: "مساهمة الحمولة",
        weight: w.load,
        points: round1(w.load * loadFactor),
        detail: `${order.qty} باب من ${remaining} متبقية لاكتمال السيارة`,
      },
    ];
    const sum = parts.reduce((a, p) => a + p.points, 0);
    return {
      order,
      region,
      ageDays,
      threshold,
      score: Math.round(clamp01(sum / totalWeight) * 100),
      parts,
      boostReason,
      expiredReason,
    };
  });

  ranked.sort((a, b) => b.score - a.score || (b.ageDays ?? -1) - (a.ageDays ?? -1));
  const byAge = (a: HeldOrder, b: HeldOrder) => (b.ageDays ?? -1) - (a.ageDays ?? -1);
  waitingMaterials.sort(byAge);
  postponed.sort(byAge);
  return { ranked, waitingMaterials, postponed };
}

export interface AlertItem {
  order: Order;
  region: string;
  ageDays: number;
  threshold: number;
  expiredReason: DelayReason | null;
}

export interface RecordedReason {
  order: Order;
  region: string;
  reason: DelayReason;
  inEffect: boolean;
}

export interface Alerts {
  holding: AlertItem[];
  proccing: AlertItem[];
  recorded: RecordedReason[];
}

export function buildAlerts(snapshot: Snapshot): Alerts {
  const map = branchMap(snapshot.branches);
  const holding: AlertItem[] = [];
  const proccing: AlertItem[] = [];
  const recorded: RecordedReason[] = [];
  for (const order of snapshot.orders) {
    if (order.stage === "done") continue;
    const region = regionOfOrder(map, order);
    const reason = activeReasonFor(order, snapshot.reasons);
    const inEffect = reason !== null && reasonInEffect(reason, snapshot.today);
    if (reason) recorded.push({ order, region, reason, inEffect });
    if (inEffect) continue;
    const ageDays = stageAge(order, snapshot.today);
    const threshold = thresholdFor(snapshot.settings, order.productTab, order.stage);
    if (ageDays === null || ageDays <= threshold) continue;
    (order.stage === "holding" ? holding : proccing).push({
      order,
      region,
      ageDays,
      threshold,
      expiredReason: reason,
    });
  }
  const worst = (a: AlertItem, b: AlertItem) => b.ageDays - b.threshold - (a.ageDays - a.threshold);
  holding.sort(worst);
  proccing.sort(worst);
  return { holding, proccing, recorded };
}

export interface LoadingBranch {
  branch: string;
  routeOrder: number | null;
  qty: number;
  oldestWaitDays: number | null;
  orders: { order: Order; waitDays: number | null }[];
}

export interface LoadingRegion {
  region: string;
  readyQty: number;
  oldestWaitDays: number | null;
  branches: LoadingBranch[];
}

export function buildLoading(snapshot: Snapshot): LoadingRegion[] {
  const map = branchMap(snapshot.branches);
  const stats = regionStats(snapshot);
  const regions = new Map<string, Map<string, LoadingBranch>>();
  for (const order of snapshot.orders) {
    if (order.stage !== "done") continue;
    const region = regionOfOrder(map, order);
    const branches = regions.get(region) ?? new Map<string, LoadingBranch>();
    regions.set(region, branches);
    const b = branches.get(order.branch) ?? {
      branch: order.branch,
      routeOrder: map.get(order.branch.toLowerCase())?.routeOrder ?? null,
      qty: 0,
      oldestWaitDays: null,
      orders: [],
    };
    const waitDays = stageAge(order, snapshot.today);
    b.qty += order.qty;
    if (waitDays !== null && (b.oldestWaitDays === null || waitDays > b.oldestWaitDays)) {
      b.oldestWaitDays = waitDays;
    }
    b.orders.push({ order, waitDays });
    branches.set(order.branch, b);
  }
  const out: LoadingRegion[] = [];
  for (const [region, branches] of regions) {
    const list = [...branches.values()].sort(
      (a, b) => (a.routeOrder ?? 999) - (b.routeOrder ?? 999) || a.branch.localeCompare(b.branch),
    );
    for (const b of list) b.orders.sort((x, y) => (y.waitDays ?? -1) - (x.waitDays ?? -1));
    const stat = stats.get(region);
    out.push({
      region,
      readyQty: stat?.readyQty ?? list.reduce((a, b) => a + b.qty, 0),
      oldestWaitDays: stat?.oldestWaitDays ?? null,
      branches: list,
    });
  }
  return out.sort((a, b) => b.readyQty - a.readyQty);
}

/** A done date older than this is treated as a data problem, not as a real wait. */
export const STALE_DONE_DAYS = 60;

/** Arabic door count: باب واحد، بابين، 3 أبواب، 11 باب. */
export function doorsAr(n: number): string {
  if (n === 1) return "باب واحد";
  if (n === 2) return "بابين";
  return n >= 3 && n <= 10 ? `${n} أبواب` : `${n} باب`;
}

export interface LoadNeed {
  /** The vehicle the region is filling: a trailer once ready doors reach the trailer start quantity. */
  vehicle: "truck" | "trailer";
  capacity: number;
  /** Doors still missing for a full load; 0 when the load is complete. */
  missing: number;
  /** Doors beyond one full load. */
  extra: number;
  sentence: string;
}

export function loadNeed(readyQty: number, vehicle: Vehicle): LoadNeed {
  const truck = vehicle.truck || 25;
  const trailer = vehicle.trailer || 70;
  const useTrailer = readyQty >= (vehicle.trailerStartQty || 50);
  const capacity = useTrailer ? trailer : truck;
  const missing = Math.max(0, capacity - readyQty);
  const extra = Math.max(0, readyQty - capacity);
  const name = useTrailer ? "تريلا" : "عربية";
  const sentence =
    missing > 0
      ? `ناقص ${doorsAr(missing)} على ${useTrailer ? "تريلا" : "عربية كاملة"}`
      : `حمولة ${name} كاملة جاهزة` + (extra > 0 ? ` + ${doorsAr(extra)} زيادة` : "");
  return { vehicle: useTrailer ? "trailer" : "truck", capacity, missing, extra, sentence };
}

export interface RankedLoadingBranch extends Omit<LoadingBranch, "orders"> {
  /** Oldest wait among orders whose done date is not stale. */
  rankWaitDays: number | null;
  orders: { order: Order; waitDays: number | null; stale: boolean }[];
}

export interface RankedLoadingRegion {
  rank: number;
  region: string;
  readyQty: number;
  need: LoadNeed;
  /** Oldest believable wait: done dates older than STALE_DONE_DAYS are left out. */
  rankWaitDays: number | null;
  urgentDays: number;
  urgent: boolean;
  /** Orders whose done date is older than STALE_DONE_DAYS. */
  staleOrders: number;
  /** Region_Ready_Qty itself carries a done date older than STALE_DONE_DAYS. */
  staleRegionDate: boolean;
  /** 0-100: half for closeness to a full load, half for the oldest wait against the urgent limit. */
  score: number;
  branches: RankedLoadingBranch[];
}

/** Regions by loading priority: closeness to a full load plus oldest believable wait, highest first. */
export function rankLoading(snapshot: Snapshot): RankedLoadingRegion[] {
  const vehicle = snapshot.settings.vehicle;
  const fresh = (days: number | null): days is number => days !== null && days <= STALE_DONE_DAYS;
  const oldest = (waits: (number | null)[]) => {
    const ok = waits.filter(fresh);
    return ok.length ? Math.max(...ok) : null;
  };
  const ranked = buildLoading(snapshot).map((region) => {
    const branches = region.branches.map(
      (b): RankedLoadingBranch => ({
        ...b,
        rankWaitDays: oldest(b.orders.map((o) => o.waitDays)),
        orders: b.orders.map((o) => ({ ...o, stale: o.waitDays !== null && o.waitDays > STALE_DONE_DAYS })),
      }),
    );
    const staleOrders = branches.reduce((n, b) => n + b.orders.filter((o) => o.stale).length, 0);
    const rankWaitDays = oldest([...branches.map((b) => b.rankWaitDays), region.oldestWaitDays]);
    const need = loadNeed(region.readyQty, vehicle);
    const urgentDays =
      need.vehicle === "trailer" ? vehicle.trailerUrgentDays || 8 : vehicle.truckUrgentDays || 10;
    const fill = clamp01(region.readyQty / need.capacity);
    const wait = clamp01((rankWaitDays ?? 0) / urgentDays);
    return {
      rank: 0,
      region: region.region,
      readyQty: region.readyQty,
      need,
      rankWaitDays,
      urgentDays,
      urgent: rankWaitDays !== null && rankWaitDays >= urgentDays,
      staleOrders,
      staleRegionDate: staleOrders === 0 && region.oldestWaitDays !== null && !fresh(region.oldestWaitDays),
      score: Math.round(50 * fill + 50 * wait),
      branches,
    };
  });
  ranked.sort((a, b) => b.score - a.score || b.readyQty - a.readyQty || a.region.localeCompare(b.region));
  return ranked.map((r, i) => ({ ...r, rank: i + 1 }));
}

export interface CountRow {
  label: string;
  count: number;
}

export interface Dashboard {
  stages: { stage: Stage; orders: number; qty: number }[];
  oldest: { order: Order; region: string; ageDays: number }[];
  reasonsTotal: number;
  byReason: CountRow[];
  byStage: CountRow[];
  byProduct: CountRow[];
  byBranch: CountRow[];
  /** Duplicate rows that only look like rework. Never a confirmed figure. */
  likelyRework: number;
  likelySplit: number;
  /** Rework the supervisor confirmed by recording the rework reason, in the window. */
  confirmedRework: number;
}

function tally(items: string[]): CountRow[] {
  const m = new Map<string, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function isLikelyRework(order: Order): boolean {
  return order.duplicateCount > 1 && /rework/i.test(order.duplicateMeaning);
}

export function buildDashboard(snapshot: Snapshot, windowDays: number): Dashboard {
  const map = branchMap(snapshot.branches);
  const stageList: Stage[] = ["holding", "Proccing", "done"];
  const stages = stageList.map((stage) => {
    const rows = snapshot.orders.filter((o) => o.stage === stage);
    return { stage, orders: rows.length, qty: rows.reduce((a, o) => a + o.qty, 0) };
  });
  const oldest = snapshot.orders
    .filter((o) => o.stage !== "done")
    .map((order) => ({ order, region: regionOfOrder(map, order), ageDays: stageAge(order, snapshot.today) }))
    .filter((x): x is { order: Order; region: string; ageDays: number } => x.ageDays !== null)
    .sort((a, b) => b.ageDays - a.ageDays)
    .slice(0, 8);

  const orderByKey = new Map(snapshot.orders.map((o) => [o.orderKey, o]));
  const recent = snapshot.reasons.filter((r) => {
    const d = daysBetween(r.recordedAt, snapshot.today);
    return d !== null && d >= 0 && d < windowDays;
  });
  return {
    stages,
    oldest,
    reasonsTotal: recent.length,
    byReason: tally(recent.map((r) => r.reasonLabel || r.reasonCode)),
    byStage: tally(recent.map((r) => r.stage || "غير معروف")),
    byProduct: tally(recent.map((r) => r.productTab || "غير معروف")),
    byBranch: tally(recent.map((r) => orderByKey.get(r.orderKey)?.branch ?? "غير معروف")),
    likelyRework: snapshot.orders.filter(isLikelyRework).length,
    likelySplit: snapshot.orders.filter((o) => o.duplicateCount > 1 && /split/i.test(o.duplicateMeaning)).length,
    confirmedRework: recent.filter((r) => r.reasonCode === CONFIRMED_REWORK_CODE).length,
  };
}

export function duplicateLabel(order: Order): string | null {
  if (order.duplicateCount <= 1) return null;
  const m = order.duplicateMeaning;
  const what = /rework/i.test(m)
    ? "احتمال إعادة عمل — غير مؤكد"
    : /split/i.test(m)
      ? "احتمال تقسيم مخطط على عدة أيام"
      : "تكرار غير محدد — يحتاج تأكيد المشرف";
  return `المرجع مكرر ${order.duplicateCount} مرات · ${what}`;
}
