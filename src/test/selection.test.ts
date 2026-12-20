import { describe, expect, it } from "vitest";
import { bulkReasonChoice, colorKey, colorOptions } from "@/lib/selection";
import {
  DEFAULT_BOOST_CODES,
  DEFAULT_GATE_CODES,
  DEFAULT_HOLDING_REASONS,
  DEFAULT_PROCCING_REASONS,
  DEFAULT_VEHICLE,
  DEFAULT_WEIGHTS,
  type DelayReason,
  type Order,
  type Settings,
  type Snapshot,
} from "@/lib/sheet-types";
import { planReasonWrite } from "@/lib/sheets.server";

const settings: Settings = {
  thresholds: [],
  holdingReasons: DEFAULT_HOLDING_REASONS,
  proccingReasons: DEFAULT_PROCCING_REASONS,
  weights: DEFAULT_WEIGHTS,
  gateCodes: DEFAULT_GATE_CODES,
  boostCodes: DEFAULT_BOOST_CODES,
  vehicle: DEFAULT_VEHICLE,
};

const order = (key: string, over: Partial<Order> = {}): Order => ({
  orderKey: key,
  productTab: "HMD",
  stage: "holding",
  branch: "الرياض",
  saleOrder: "SO/1",
  reference: `REF/${key}`,
  product: "باب",
  qty: 1,
  widthCm: "90",
  heightCm: "210",
  color: "RAL 9016",
  startDate: "2026-12-01",
  productionDate: null,
  doneDate: null,
  note: "",
  originNote: "",
  duplicateCount: 1,
  duplicateMeaning: "",
  ...over,
});

const snapshot = (orders: Order[], reasons: DelayReason[] = []): Snapshot => ({
  orders,
  reasons,
  settings,
  branches: [],
  regionReady: [],
  lastSync: null,
  lastSyncTotal: null,
  today: "2026-12-20",
});

describe("colour filter", () => {
  it("matches colours regardless of case and spaces", () => {
    expect(colorKey(" ral  9016 ")).toBe(colorKey("RAL9016"));
    expect(colorKey("RAL 9016")).not.toBe(colorKey("RAL 7016"));
  });

  it("totals doors per colour, counting each order once", () => {
    const a = order("a", { qty: 3 });
    const options = colorOptions([a, a, order("b", { qty: 2, color: "ral9016" }), order("c", { qty: 4, color: "RAL 7016" })]);
    expect(options.map((o) => [o.label, o.doors])).toEqual([
      ["RAL 9016", 5],
      ["RAL 7016", 4],
    ]);
  });
});

describe("bulk reason", () => {
  it("offers the stage's own list for one stage and only shared codes for both", () => {
    expect(bulkReasonChoice(["holding", "holding"], settings).options).toBe(DEFAULT_HOLDING_REASONS);
    expect(bulkReasonChoice(["Proccing"], settings).options).toBe(DEFAULT_PROCCING_REASONS);
    const mixed = bulkReasonChoice(["holding", "Proccing"], settings);
    expect(mixed.mixed).toBe(true);
    expect(mixed.blocked).toBe(false);
    expect(mixed.options.map((o) => o.code)).toEqual(["other"]);
  });

  it("blocks a mixed selection when the stages share no reason", () => {
    const none = { ...settings, proccingReasons: [{ code: "machine_breakdown", label: "عطل ماكينة" }] };
    expect(bulkReasonChoice(["holding", "Proccing"], none).blocked).toBe(true);
  });

  it("writes one separate row per order with the same reason, note, date, recorder and timestamp", () => {
    const orders = [order("a"), order("b", { productTab: "WPC" }), order("c", { stage: "Proccing", productTab: "ALU" })];
    let n = 0;
    const plan = planReasonWrite(
      snapshot(orders),
      { orderKeys: ["a", "b", "c", "a"], reasonCode: "other", note: "ملاحظة", recordedBy: "أحمد", expectedReadyDate: null },
      "2026-12-20 10:00:00",
      () => `R-${++n}`,
    );
    expect(plan.failed).toEqual([]);
    expect(plan.rows).toHaveLength(3);
    expect(plan.rows.map((r) => [r["reason_id"], r["order_key"], r["product_tab"], r["stage"]])).toEqual([
      ["R-1", "a", "HMD", "holding"],
      ["R-2", "b", "WPC", "holding"],
      ["R-3", "c", "ALU", "Proccing"],
    ]);
    for (const row of plan.rows) {
      expect(row["reason_code"]).toBe("other");
      expect(row["note"]).toBe("ملاحظة");
      expect(row["recorded_by"]).toBe("أحمد");
      expect(row["recorded_at"]).toBe("2026-12-20 10:00:00");
      expect(row["reason_status"]).toBe("active");
    }
  });

  it("fails only the orders whose stage lacks the reason and keeps the rest", () => {
    const plan = planReasonWrite(
      snapshot([order("a"), order("c", { stage: "Proccing" })]),
      { orderKeys: ["a", "c", "gone"], reasonCode: "material_not_ready", note: "", recordedBy: "", expectedReadyDate: "2026-12-28" },
      "2026-12-20 10:00:00",
      () => "R-1",
    );
    expect(plan.saved).toEqual(["a"]);
    expect(plan.failed.map((f) => f.orderKey)).toEqual(["c", "gone"]);
    expect(plan.rows[0]?.["expected_ready_date"]).toBe("2026-12-28");
  });

  it("supersedes an order's earlier active reason so it keeps one active reason", () => {
    const old: DelayReason = {
      reasonId: "R-old",
      orderKey: "a",
      productTab: "HMD",
      stage: "holding",
      reasonCode: "capacity",
      reasonLabel: "طاقة الخط ممتلئة",
      note: "",
      recordedBy: "",
      recordedAt: "2026-12-10",
      status: "active",
      expectedReadyDate: null,
      resolvedAt: null,
    };
    const plan = planReasonWrite(
      snapshot([order("a"), order("b")], [old, { ...old, reasonId: "R-done", status: "resolved" }]),
      { orderKeys: ["a", "b"], reasonCode: "other", note: "", recordedBy: "", expectedReadyDate: null },
      "2026-12-20 10:00:00",
      () => "R-new",
    );
    expect(plan.supersede).toEqual(["R-old"]);
  });
});
