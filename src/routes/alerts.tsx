import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { DuplicateWarning, OrderFacts, Pill, ReasonLine } from "@/components/order-bits";
import { ReasonDialog, ResolveButton } from "@/components/reason-dialog";
import { DataGate, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { buildAlerts, type AlertItem } from "@/lib/priority";
import type { Order, Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";

export const Route = createFileRoute("/alerts")({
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
  const [target, setTarget] = useState<Order | null>(null);
  const alerts = useMemo(() => buildAlerts(snapshot), [snapshot]);
  return (
    <div className="grid gap-6">
      <AlertSection stage="holding" items={alerts.holding} onRecord={setTarget} />
      <AlertSection stage="Proccing" items={alerts.proccing} onRecord={setTarget} />

      <section className="grid gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            أسباب مسجلة لم تُحل <Pill>{alerts.recorded.length}</Pill>
          </h2>
          <p className="text-sm text-muted-foreground">
            السبب المسجل يوقف التنبيه حتى تاريخ الجاهزية المتوقع أو حتى تسجيل الحل.
          </p>
        </div>
        {alerts.recorded.length === 0 ? (
          <EmptyState title="لا توجد أسباب مسجلة مفتوحة" />
        ) : (
          alerts.recorded.map(({ order, region, reason, inEffect }) => (
            <article key={reason.reasonId} className="grid gap-3 rounded-lg border bg-card p-3" data-testid="recorded-card">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-bold">{order.productTab}</p>
                <Pill tone="dark">{order.stage}</Pill>
                {inEffect ? <Pill tone="ok">التنبيه متوقف</Pill> : <Pill tone="danger">حلّ التاريخ المتوقع</Pill>}
              </div>
              <OrderFacts order={order} region={region} />
              <ReasonLine reason={reason} />
              <ResolveButton reasonId={reason.reasonId} />
            </article>
          ))
        )}
      </section>

      <ReasonDialog order={target} settings={snapshot.settings} onClose={() => setTarget(null)} />
    </div>
  );
}

function AlertSection({
  stage,
  items,
  onRecord,
}: {
  stage: "holding" | "Proccing";
  items: AlertItem[];
  onRecord: (order: Order) => void;
}) {
  return (
    <section className="grid gap-3" aria-label={`تنبيهات ${stage}`}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        متأخرة في {stage} <Pill tone={items.length ? "danger" : "ok"}>{items.length}</Pill>
      </h2>
      {items.length === 0 ? (
        <EmptyState title={`لا توجد تنبيهات في ${stage}`} hint="كل الطلبات ضمن الحد أو لها سبب مسجل." />
      ) : (
        items.map((item) => (
          <article key={item.order.orderKey} className="grid gap-3 rounded-lg border-r-4 border-r-destructive border bg-card p-3" data-testid={`alert-${stage}`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-bold">{item.order.productTab}</p>
              <Pill tone="danger">
                {item.ageDays} يوم · الحد {item.threshold}
              </Pill>
              <Pill>متأخر {item.ageDays - item.threshold} يوم</Pill>
            </div>
            <OrderFacts order={item.order} region={item.region} />
            <DuplicateWarning order={item.order} />
            {item.expiredReason ? (
              <div>
                <p className="mb-1 text-xs font-semibold text-destructive">حلّ تاريخ الجاهزية المتوقع للسبب السابق</p>
                <ReasonLine reason={item.expiredReason} />
              </div>
            ) : null}
            <Button className="h-12 text-base font-semibold" onClick={() => onRecord(item.order)}>
              تسجيل سبب التأخير
            </Button>
          </article>
        ))
      )}
    </section>
  );
}
