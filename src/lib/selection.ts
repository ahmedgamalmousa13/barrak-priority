// Pure rules for the colour filter and bulk reason recording. No sheet access here.
import type { Order, ReasonOption, Settings, Stage } from "./sheet-types";

export const NO_COLOR_KEY = "no-color";

/** Colours match regardless of case and spaces: " ral 9016 " equals "RAL9016". */
export function colorKey(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, "") || NO_COLOR_KEY;
}

export interface ColorOption {
  key: string;
  label: string;
  doors: number;
}

/** Colours present in the given orders with their total doors, largest first. Each order counts once. */
export function colorOptions(orders: Order[]): ColorOption[] {
  const seen = new Set<string>();
  const byKey = new Map<string, ColorOption>();
  for (const order of orders) {
    if (seen.has(order.orderKey)) continue;
    seen.add(order.orderKey);
    const key = colorKey(order.color);
    const option = byKey.get(key) ?? { key, label: order.color.trim().replace(/\s+/g, " ") || "بدون لون", doors: 0 };
    option.doors += order.qty;
    byKey.set(key, option);
  }
  return [...byKey.values()].sort((a, b) => b.doors - a.doors || a.label.localeCompare(b.label));
}

export interface BulkReasonChoice {
  options: ReasonOption[];
  /** The selection holds both holding and Proccing orders. */
  mixed: boolean;
  /** Mixed selection with no reason code shared by both stages: one stage must be selected. */
  blocked: boolean;
}

/** One stage: that stage's reasons. Both stages: only the reason codes both lists share. */
export function bulkReasonChoice(stages: Stage[], settings: Settings): BulkReasonChoice {
  const holding = stages.includes("holding");
  const proccing = stages.includes("Proccing");
  if (holding && proccing) {
    const codes = new Set(settings.proccingReasons.map((r) => r.code));
    const options = settings.holdingReasons.filter((r) => codes.has(r.code));
    return { options, mixed: true, blocked: options.length === 0 };
  }
  return {
    options: holding ? settings.holdingReasons : proccing ? settings.proccingReasons : [],
    mixed: false,
    blocked: false,
  };
}
