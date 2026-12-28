import {
  activeReasonFor,
  branchMap,
  reasonInEffect,
  regionOfOrder,
  stageAge,
  UNKNOWN_REGION,
} from "@/lib/priority";
import { daysBetween } from "@/lib/dates";
import type { Order, Snapshot } from "@/lib/sheet-types";

/** One branch's open work, stage split, oldest wait and recent delay reasons. */
export interface BranchRow {
  branch: string;
  region: string;
  priority: string;
  holdingOrders: number;
  proccingOrders: number;
  readyOrders: number;
  holdingDoors: number;
  proccingDoors: number;
  readyDoors: number;
  /** Days the oldest not-yet-done order has spent in its current stage. */
  oldestAge: number | null;
  /** Orders currently held back by a reason that is still in effect. */
  blocked: number;
  /** Delay reasons recorded in the window for this branch's orders. */
  reasons: number;
  topReason: string | null;
}

export interface BranchBoard {
  rows: BranchRow[];
  totals: {
    branches: number;
    openDoors: number;
    readyDoors: number;
    oldestAge: number | null;
    blocked: number;
    reasons: number;
  };
}

const norm = (s: string) => s.trim().toLowerCase();

const sumQty = (list: Order[]) => list.reduce((a, o) => a + o.qty, 0);

export function buildBranchBoard(snapshot: Snapshot, windowDays = 30): BranchBoard {
  const map = branchMap(snapshot.branches);
  const orderByKey = new Map(snapshot.orders.map((o) => [o.orderKey, o]));

  // Every branch that appears in Branch_Region or in an order, keyed case-insensitively.
  const names = new Map<string, string>();
  for (const b of snapshot.branches)
    if (b.branch.trim()) names.set(norm(b.branch), b.branch.trim());
  for (const o of snapshot.orders)
    if (o.branch.trim() && !names.has(norm(o.branch))) names.set(norm(o.branch), o.branch.trim());

  const recent = snapshot.reasons.filter((r) => {
    const d = daysBetween(r.recordedAt, snapshot.today);
    return d !== null && d >= 0 && d < windowDays;
  });

  const rows: BranchRow[] = [];
  for (const [key, name] of names) {
    const orders = snapshot.orders.filter((o) => norm(o.branch) === key);
    if (orders.length === 0) continue;

    const holding = orders.filter((o) => o.stage === "holding");
    const proccing = orders.filter((o) => o.stage === "Proccing");
    const ready = orders.filter((o) => o.stage === "done");

    const ages = orders
      .filter((o) => o.stage !== "done")
      .map((o) => stageAge(o, snapshot.today))
      .filter((n): n is number => n !== null);

    const blocked = orders.filter((o) => {
      const reason = activeReasonFor(o, snapshot.reasons);
      return reason !== null && reasonInEffect(reason, snapshot.today);
    }).length;

    const branchReasons = recent.filter((r) => {
      const o = orderByKey.get(r.orderKey);
      return o !== undefined && norm(o.branch) === key;
    });
    const tally = new Map<string, number>();
    for (const r of branchReasons) {
      const label = r.reasonLabel || r.reasonCode;
      tally.set(label, (tally.get(label) ?? 0) + 1);
    }
    let topReason: string | null = null;
    let topCount = 0;
    for (const [label, count] of tally) {
      if (count > topCount) {
        topReason = label;
        topCount = count;
      }
    }

    const info = map.get(key);
    rows.push({
      branch: name,
      region: info?.region || (orders[0] ? regionOfOrder(map, orders[0]) : UNKNOWN_REGION),
      priority: info?.priority ?? "",
      holdingOrders: holding.length,
      proccingOrders: proccing.length,
      readyOrders: ready.length,
      holdingDoors: sumQty(holding),
      proccingDoors: sumQty(proccing),
      readyDoors: sumQty(ready),
      oldestAge: ages.length ? Math.max(...ages) : null,
      blocked,
      reasons: branchReasons.length,
      topReason,
    });
  }

  const ageValues = rows.map((r) => r.oldestAge).filter((n): n is number => n !== null);
  return {
    rows,
    totals: {
      branches: rows.length,
      openDoors: rows.reduce((a, r) => a + r.holdingDoors + r.proccingDoors, 0),
      readyDoors: rows.reduce((a, r) => a + r.readyDoors, 0),
      oldestAge: ageValues.length ? Math.max(...ageValues) : null,
      blocked: rows.reduce((a, r) => a + r.blocked, 0),
      reasons: rows.reduce((a, r) => a + r.reasons, 0),
    },
  };
}
