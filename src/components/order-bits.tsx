import { Copy } from "lucide-react";
import type { ReactNode } from "react";
import { duplicateLabel } from "@/lib/priority";
import type { DelayReason, Order } from "@/lib/sheet-types";
import { cn } from "@/lib/utils";

export const STAGE_LABEL = {
  holding: "holding",
  Proccing: "Proccing",
  done: "جاهز بانتظار التحميل",
} as const;

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-semibold" dir="auto">
        {children}
      </dd>
    </div>
  );
}

export function dims(order: Order): string {
  if (!order.widthCm && !order.heightCm) return "—";
  return `${order.widthCm || "؟"} × ${order.heightCm || "؟"} سم`;
}

/** Product, branch, region, qty, dimensions, colour, reference and sale order. */
export function OrderFacts({ order, region }: { order: Order; region: string }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
      <Fact label="الفرع">{order.branch || "—"}</Fact>
      <Fact label="المنطقة">{region}</Fact>
      <Fact label="الكمية">{order.qty} باب</Fact>
      <Fact label="المقاس">{dims(order)}</Fact>
      <Fact label="اللون">{order.color || "—"}</Fact>
      <Fact label="المرجع">{order.reference || "—"}</Fact>
      <Fact label="أمر البيع">{order.saleOrder || "—"}</Fact>
      <Fact label="المنتج">{order.product || "—"}</Fact>
    </dl>
  );
}

export function DuplicateWarning({ order }: { order: Order }) {
  const label = duplicateLabel(order);
  if (!label) return null;
  return (
    <p className="flex items-start gap-2 rounded-md bg-accent px-2.5 py-2 text-xs font-medium text-accent-foreground">
      <Copy className="mt-0.5 size-4 shrink-0" />
      <span>{label}</span>
    </p>
  );
}

export function ReasonLine({ reason, className }: { reason: DelayReason; className?: string }) {
  return (
    <div className={cn("rounded-md bg-muted px-2.5 py-2 text-sm", className)}>
      <p className="font-semibold">{reason.reasonLabel || reason.reasonCode}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {reason.recordedAt ? `سُجّل ${reason.recordedAt}` : "سُجّل"}
        {reason.recordedBy ? ` · ${reason.recordedBy}` : ""}
        {reason.expectedReadyDate ? ` · الجاهزية المتوقعة ${reason.expectedReadyDate}` : ""}
      </p>
      {reason.note ? <p className="mt-1 text-xs">{reason.note}</p> : null}
    </div>
  );
}

export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "danger" | "warn" | "ok" | "dark" }) {
  const tones = {
    muted: "bg-secondary text-secondary-foreground",
    danger: "bg-destructive text-destructive-foreground",
    warn: "bg-warning text-warning-foreground",
    ok: "bg-success text-success-foreground",
    dark: "bg-primary text-primary-foreground",
  } as const;
  return (
    <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-xs font-bold", tones[tone])}>
      {children}
    </span>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const full = value >= max;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="font-bold tabular-nums">
          {value} / {max}
        </span>
      </div>
      <div
        className="mt-1 h-3 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className={cn("h-full rounded-full", full ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
