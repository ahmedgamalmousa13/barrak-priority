import { describe, expect, it } from "vitest";
import { parseSheetDate } from "@/lib/dates";
import { buildAlerts, buildDashboard, buildPriorities, loadNeed, rankLoading } from "@/lib/priority";
import {
  DEFAULT_BOOST_CODES,
  DEFAULT_GATE_CODES,
  DEFAULT_HOLDING_REASONS,
  DEFAULT_PROCCING_REASONS,
  DEFAULT_VEHICLE,
  DEFAULT_WEIGHTS,
  type DelayReason,
  type Order,
  type Snapshot,
} from "@/lib/sheet-types";

const TODAY = "2026-12-20";

function order(over: Partial<Order>): Order {
  return {
    orderKey: "k1", productTab: "Roll Up", stage: "holding", branch: "Dammam", saleOrder: "SO/1",
    reference: "FAC/1", product: "roll_up_dom", qty: 1, widthCm: "300", heightCm: "300", color: "white",
    startDate: "2026-12-10", productionDate: null, doneDate: null, note: "", originNote: "",
    duplicateCount: 1, duplicateMeaning: "", ...over,
  };
}

function reason(over: Partial<DelayReason>): DelayReason {
  return {
    reasonId: "r1", orderKey: "k1", productTab: "Roll Up", stage: "holding", reasonCode: "material_not_ready",
    reasonLabel: "الخامة غير جاهزة", note: "", recordedBy: "", recordedAt: "2026-12-19", status: "active",
    expectedReadyDate: null, resolvedAt: null, ...over,
  };
}

function snap(orders: Order[], reasons: DelayReason[] = [], readyQty = 0): Snapshot {
  return {
    orders, reasons,
    settings: {
      thresholds: [
        { productTab: "Roll Up", stage: "holding", days: 6 },
        { productTab: "Roll Up", stage: "Proccing", days: 1 },
      ],
      holdingReasons: DEFAULT_HOLDING_REASONS, proccingReasons: DEFAULT_PROCCING_REASONS,
      weights: DEFAULT_WEIGHTS, gateCodes: DEFAULT_GATE_CODES, boostCodes: DEFAULT_BOOST_CODES,
      vehicle: DEFAULT_VEHICLE,
    },
    branches: [{ branch: "Dammam", region: "East", routeOrder: 3, priority: "normal" }],
    regionReady: [{ region: "East", readyOrders: readyQty, readyQty, oldestDoneDate: "2026-12-19" }],
    lastSync: null, lastSyncTotal: null, today: TODAY,
  };
}

describe("priority score", () => {
  it("uses the default weights 35/30/15/10/10 and stays within 0-100", () => {
    const { ranked } = buildPriorities(snap([order({})]));
    expect(ranked[0]?.parts.map((p) => p.weight)).toEqual([35, 30, 15, 10, 10]);
    expect(ranked[0]?.score).toBeGreaterThanOrEqual(0);
    expect(ranked[0]?.score).toBeLessThanOrEqual(100);
  });

  it("ranks an older holding order above a newer one", () => {
    const { ranked } = buildPriorities(
      snap([order({ orderKey: "new", startDate: "2026-12-19", color: "a" }), order({ orderKey: "old", startDate: "2026-12-01", color: "b" })]),
    );
    expect(ranked.map((r) => r.order.orderKey)).toEqual(["old", "new"]);
  });

  it("takes material, colour and accessories reasons out of the competition", () => {
    for (const code of ["material_not_ready", "color_not_available", "accessories_not_ready"]) {
      const p = buildPriorities(snap([order({})], [reason({ reasonCode: code })]));
      expect(p.ranked).toHaveLength(0);
      expect(p.waitingMaterials).toHaveLength(1);
    }
  });

  it("returns a gated order to the competition when the expected date arrives or the reason is resolved", () => {
    const waiting = buildPriorities(snap([order({})], [reason({ expectedReadyDate: "2026-12-21" })]));
    expect(waiting.waitingMaterials).toHaveLength(1);
    const arrived = buildPriorities(snap([order({})], [reason({ expectedReadyDate: TODAY })]));
    expect(arrived.ranked).toHaveLength(1);
    const resolved = buildPriorities(snap([order({})], [reason({ status: "resolved" })]));
    expect(resolved.ranked).toHaveLength(1);
  });

  it("postpones an order when the supervisor records another holding reason", () => {
    const p = buildPriorities(snap([order({})], [reason({ reasonCode: "lower_priority" })]));
    expect(p.ranked).toHaveLength(0);
    expect(p.postponed).toHaveLength(1);
  });

  it("boosts a waiting-for-regional-load order as ready doors approach the truck capacity of 25", () => {
    const r = [reason({ reasonCode: "waiting_truck_load" })];
    const low = buildPriorities(snap([order({})], r, 5)).ranked[0];
    const high = buildPriorities(snap([order({})], r, 24)).ranked[0];
    const plain = buildPriorities(snap([order({})], [], 24)).ranked[0];
    const pts = (x: typeof low) => x?.parts.find((p) => p.key === "region")?.points ?? 0;
    expect(pts(high)).toBeGreaterThan(pts(low));
    expect(pts(high)).toBeGreaterThan(pts(plain));
  });
});

describe("delay alerts", () => {
  it("alerts only when the order is older than its product threshold, by stage", () => {
    const a = buildAlerts(
      snap([
        order({ orderKey: "at", startDate: "2026-12-14" }),
        order({ orderKey: "over", startDate: "2026-12-13" }),
        order({ orderKey: "p", stage: "Proccing", productionDate: "2026-12-18" }),
      ]),
    );
    expect(a.holding.map((x) => x.order.orderKey)).toEqual(["over"]);
    expect(a.proccing.map((x) => x.order.orderKey)).toEqual(["p"]);
  });

  it("hides the alert after a reason is saved, until the expected date or resolution", () => {
    const o = [order({ startDate: "2026-12-01" })];
    expect(buildAlerts(snap(o, [reason({})])).holding).toHaveLength(0);
    expect(buildAlerts(snap(o, [reason({ expectedReadyDate: "2026-12-25" })])).holding).toHaveLength(0);
    expect(buildAlerts(snap(o, [reason({ expectedReadyDate: "2026-12-20" })])).holding).toHaveLength(1);
    expect(buildAlerts(snap(o, [reason({ status: "resolved" })])).holding).toHaveLength(1);
  });
});

describe("rework", () => {
  it("never counts likely rework as confirmed until the supervisor records the rework reason", () => {
    const o = [order({ stage: "Proccing", duplicateCount: 2, duplicateMeaning: "Likely rework (qty 1 rows) - supervisor confirm" })];
    const before = buildDashboard(snap(o), 30);
    expect(before.likelyRework).toBe(1);
    expect(before.confirmedRework).toBe(0);
    const after = buildDashboard(snap(o, [reason({ stage: "Proccing", reasonCode: "rework_quality" })]), 30);
    expect(after.confirmedRework).toBe(1);
  });

  it("counts reasons only inside the 7 or 30 day window", () => {
    const r = [reason({ recordedAt: "2026-12-05" })];
    expect(buildDashboard(snap([order({})], r), 7).reasonsTotal).toBe(0);
    expect(buildDashboard(snap([order({})], r), 30).reasonsTotal).toBe(1);
  });
});

describe("sheet dates", () => {
  it("reads the date shapes used in the sheet", () => {
    expect(parseSheetDate("20-Oct-2026", TODAY)).toBe("2026-10-20");
    expect(parseSheetDate("12-Dec", TODAY)).toBe("2026-12-12");
    expect(parseSheetDate("15-Feb", TODAY)).toBe("2026-02-15");
    expect(parseSheetDate("2026-12-20 8:47:08", TODAY)).toBe("2026-12-20");
    expect(parseSheetDate("", TODAY)).toBeNull();
  });
});

describe("loading rank", () => {
  const done = (key: string, branch: string, qty: number, doneDate: string) =>
    order({ orderKey: key, stage: "done", branch, qty, doneDate });
  const loadSnap = (orders: Order[]): Snapshot => ({
    ...snap(orders),
    branches: [
      { branch: "Dammam", region: "East", routeOrder: 3, priority: "normal" },
      { branch: "Khobar", region: "East", routeOrder: 1, priority: "normal" },
      { branch: "Jeddah", region: "West", routeOrder: 1, priority: "normal" },
      { branch: "Abha", region: "South", routeOrder: 1, priority: "normal" },
    ],
    regionReady: [],
  });

  it("says in plain Arabic what a region needs for a full load", () => {
    expect(loadNeed(23, DEFAULT_VEHICLE).sentence).toBe("ناقص بابين على عربية كاملة");
    expect(loadNeed(24, DEFAULT_VEHICLE).sentence).toBe("ناقص باب واحد على عربية كاملة");
    expect(loadNeed(5, DEFAULT_VEHICLE).sentence).toBe("ناقص 20 باب على عربية كاملة");
    expect(loadNeed(25, DEFAULT_VEHICLE).sentence).toBe("حمولة عربية كاملة جاهزة");
    expect(loadNeed(31, DEFAULT_VEHICLE)).toMatchObject({ extra: 6, sentence: "حمولة عربية كاملة جاهزة + 6 أبواب زيادة" });
    expect(loadNeed(50, DEFAULT_VEHICLE)).toMatchObject({ vehicle: "trailer", capacity: 70, sentence: "ناقص 20 باب على تريلا" });
    expect(loadNeed(70, DEFAULT_VEHICLE).sentence).toBe("حمولة تريلا كاملة جاهزة");
  });

  it("ranks by closeness to a full load plus oldest wait, and numbers the regions", () => {
    const ranked = rankLoading(
      loadSnap([
        done("e", "Dammam", 24, "2026-12-19"), // nearly full, waited 1 day
        done("w", "Jeddah", 5, "2026-12-19"), // far from full, waited 1 day
        done("s", "Abha", 5, "2026-12-08"), // far from full, waited 12 days (urgent at 10)
      ]),
    );
    expect(ranked.map((r) => [r.rank, r.region])).toEqual([
      [1, "South"], // overdue wait counts as much as a full load
      [2, "East"],
      [3, "West"],
    ]);
    expect(ranked[0]?.urgent).toBe(true);
    expect(ranked[2]?.urgent).toBe(false);
  });

  it("orders branches inside a region by route order", () => {
    const [east] = rankLoading(loadSnap([done("a", "Dammam", 2, "2026-12-18"), done("b", "Khobar", 3, "2026-12-19")]));
    expect(east?.branches.map((b) => [b.routeOrder, b.branch])).toEqual([
      [1, "Khobar"],
      [3, "Dammam"],
    ]);
  });

  it("flags done dates older than 60 days and leaves them out of the wait factor", () => {
    const ranked = rankLoading(
      loadSnap([
        done("old", "Dammam", 5, "2026-06-01"), // 202 days: a date to check, not a real wait
        done("ok", "Khobar", 5, "2026-12-17"),
        done("w", "Jeddah", 10, "2026-12-12"),
      ]),
    );
    const east = ranked.find((r) => r.region === "East");
    expect(east).toMatchObject({ staleOrders: 1, rankWaitDays: 3, urgent: false });
    expect(east?.branches.find((b) => b.branch === "Dammam")?.orders[0]?.stale).toBe(true);
    expect(ranked[0]?.region).toBe("West");
  });
});
