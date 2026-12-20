import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { z } from "zod";
import { ALL, ColorFilter } from "@/components/order-filters";
import { Pill } from "@/components/order-bits";
import { OrderMasterDetail, type OrderEntry, type OrderSection } from "@/components/order-master-detail";
import { DataGate, EmptyState } from "@/components/states";
import { buildAlerts, stageAge, type AlertItem } from "@/lib/priority";
import { colorKey } from "@/lib/selection";
import type { Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";

export const Route = createFileRoute("/alerts")({
  validateSearch: z.object({ color: z.string().optional() }),
  loader: ({ context }) => context.queryClient.ensureQueryData(snapshotQuery),
  head: () => ({
    meta: [
      { title: "تنبيهات التأخير — أولويات الإنتاج وأسباب التأخير" },
      { name: "description", content: "طلبات holding و Proccing المتجاوزة لحد التنبيه مع تسجيل سبب التأخير بضغطة واحدة." },
      { property: "og:title", content: "تنبيهات التأخير — أولويات الإنتاج" },
      { property: "og:description", content: "طلبات holding و Proccing المتجاوزة لحد التنبيه مع تسجيل سبب التأخير بضغطة واحدة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AlertsPage,
  errorComponent: () => <EmptyState title="تعذّر تحميل الصفحة" hint="حدّث الصفحة وحاول مرة أخرى." />,
  notFoundComponent: () => <EmptyState title="الصفحة غير موجودة" />,
});

function AlertsPage() {
  return <DataGate>{(snapshot) => <Alerts snapshot={snapshot} />}</DataGate>;
}

function Alerts({ snapshot }: { snapshot: Snapshot }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const all = useMemo(() => buildAlerts(snapshot), [snapshot]);
  const keep = (x: { order: { color: string } }) => !search.color || colorKey(x.order.color) === search.color;
  const alerts = {
    holding: all.holding.filter(keep),
    proccing: all.proccing.filter(keep),
    recorded: all.recorded.filter(keep),
  };
  const stageSection = (stage: "holding" | "Proccing", items: AlertItem[]): OrderSection => ({
    id: stage,
    title: `متأخرة في ${stage}`,
    countTone: items.length ? "danger" : "ok",
    entries: items.map((item, i) => alertEntry(stage, item, i + 1)),
    empty: { title: `لا توجد تنبيهات في ${stage}`, hint: "كل الطلبات ضمن الحد أو لها سبب مسجل." },
  });
  const sections: OrderSection[] = [
    stageSection("holding", alerts.holding),
    stageSection("Proccing", alerts.proccing),
    {
      id: "recorded",
      title: "أسباب مسجلة لم تُحل",
      hint: "السبب المسجل يوقف التنبيه حتى تاريخ الجاهزية المتوقع أو حتى تسجيل الحل.",
      entries: alerts.recorded.map(
        ({ order, region, reason, inEffect }): OrderEntry => ({
          key: `recorded:${reason.reasonId}`,
          order,
          region,
          ageDays: stageAge(order, snapshot.today),
          metric: inEffect ? <Pill tone="ok">متوقف</Pill> : <Pill tone="danger">حلّ التاريخ</Pill>,
          reason,
          canRecord: false,
          extra: (
            <p className="text-xs font-semibold text-muted-foreground">
              {inEffect
                ? "التنبيه متوقف بسبب السبب المسجل أدناه."
                : "حلّ تاريخ الجاهزية المتوقع: الطلب عاد إلى قائمة التنبيهات."}
            </p>
          ),
        }),
      ),
      empty: { title: "لا توجد أسباب مسجلة مفتوحة" },
    },
  ];
  return (
    <OrderMasterDetail
      sections={sections}
      settings={snapshot.settings}
      toolbar={
        <section className="rounded-lg border bg-card p-2 shadow-xs" aria-label="التصفية">
          <ColorFilter
            orders={[...all.holding, ...all.proccing, ...all.recorded].map((x) => x.order)}
            value={search.color}
            onChange={(v) =>
              navigate({
                to: ".",
                replace: true,
                search: (prev) => ({ ...prev, color: v && v !== ALL ? v : undefined }),
              })
            }
          />
        </section>
      }
    />
  );
}

function alertEntry(stage: "holding" | "Proccing", item: AlertItem, rank: number): OrderEntry {
  const late = item.ageDays - item.threshold;
  return {
    key: `${stage}:${item.order.orderKey}`,
    order: item.order,
    region: item.region,
    ageDays: item.ageDays,
    rank,
    metric: (
      <span
        className="inline-flex h-9 min-w-11 items-center justify-center rounded-md bg-destructive px-1.5 text-sm font-bold text-destructive-foreground tabular-nums"
        data-testid="alert-age"
        title="أيام التأخير بعد حد التنبيه"
      >
        +{late}
      </span>
    ),
    status: item.expiredReason ? <Pill tone="warn">سبب سابق</Pill> : undefined,
    reason: item.expiredReason,
    canRecord: true,
    extra: (
      <p className="rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-2 text-sm font-semibold">
        {item.ageDays} يوم في {stage} · حد التنبيه {item.threshold} يوم · متأخر {late} يوم
        {item.expiredReason ? " · حلّ تاريخ الجاهزية المتوقع للسبب السابق" : ""}
      </p>
    ),
  };
}
