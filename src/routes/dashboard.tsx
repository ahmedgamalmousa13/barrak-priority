import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { Pill, STAGE_LABEL } from "@/components/order-bits";
import { DataGate, EmptyState } from "@/components/states";
import { buildDashboard, type CountRow } from "@/lib/priority";
import type { Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard")({
  validateSearch: (search): { days?: number } => (Number(search["days"]) === 7 ? { days: 7 } : {}),
  loader: ({ context }) => context.queryClient.ensureQueryData(snapshotQuery),
  head: () => ({
    meta: [
      { title: "لوحة المتابعة — أولويات الإنتاج وأسباب التأخير" },
      { name: "description", content: "أعداد الطلبات حسب المرحلة، أقدم الطلبات، وأسباب التأخير خلال آخر 7 و30 يوماً." },
      { property: "og:title", content: "لوحة المتابعة — أولويات الإنتاج" },
      { property: "og:description", content: "أعداد الطلبات حسب المرحلة، أقدم الطلبات، وأسباب التأخير خلال آخر 7 و30 يوماً." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DashboardPage,
  errorComponent: () => <EmptyState title="تعذّر تحميل الصفحة" hint="حدّث الصفحة وحاول مرة أخرى." />,
  notFoundComponent: () => <EmptyState title="الصفحة غير موجودة" />,
});

function DashboardPage() {
  return <DataGate>{(snapshot) => <Dashboard snapshot={snapshot} />}</DataGate>;
}

function Dashboard({ snapshot }: { snapshot: Snapshot }) {
  const { days = 30 } = Route.useSearch();
  const data = useMemo(() => buildDashboard(snapshot, days), [snapshot, days]);
  return (
    <div className="grid gap-5">
      <section className="grid grid-cols-3 gap-2" aria-label="الطلبات حسب المرحلة">
        {data.stages.map((s) => (
          <div key={s.stage} className="rounded-lg border bg-card p-3 text-center" data-testid={`stage-${s.stage}`}>
            <p className="text-3xl font-bold tabular-nums">{s.orders}</p>
            <p className="text-xs font-semibold leading-tight">{STAGE_LABEL[s.stage]}</p>
            <p className="mt-1 text-xs text-muted-foreground">{s.qty} باب</p>
          </div>
        ))}
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-3">
        <h2 className="text-lg font-bold">إعادة العمل</h2>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-md border border-dashed p-3">
            <p className="text-2xl font-bold tabular-nums" data-testid="likely-rework">
              {data.likelyRework}
            </p>
            <p className="text-sm font-semibold">احتمال إعادة عمل</p>
            <Pill tone="warn">غير مؤكد — بانتظار تأكيد المشرف</Pill>
          </div>
          <div className="rounded-md border p-3">
            <p className="text-2xl font-bold tabular-nums" data-testid="confirmed-rework">
              {data.confirmedRework}
            </p>
            <p className="text-sm font-semibold">إعادة عمل مؤكدة</p>
            <p className="text-xs text-muted-foreground">خلال آخر {days} يوماً</p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          الاحتمال مبني على تكرار المرجع فقط ولا يدخل في التقارير. تُحسب إعادة العمل فقط عندما يسجل المشرف سبب «إعادة عمل/جودة
          مؤكدة من المشرف».
          {data.likelySplit > 0 ? ` يوجد أيضاً ${data.likelySplit} طلب يُرجّح أنه تقسيم مخطط على عدة أيام.` : ""}
        </p>
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-3">
        <h2 className="text-lg font-bold">أقدم الطلبات</h2>
        {data.oldest.length === 0 ? (
          <p className="text-sm text-muted-foreground">لا توجد طلبات بتاريخ مسجل.</p>
        ) : (
          <ul className="divide-y">
            {data.oldest.map(({ order, region, ageDays }) => (
              <li key={order.orderKey} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold" dir="auto">
                    {order.reference} · {order.productTab}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground" dir="auto">
                    {order.branch} · {region} · {order.stage}
                  </span>
                </span>
                <span className="shrink-0 text-base font-bold tabular-nums">{ageDays} يوم</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3 rounded-lg border bg-card p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <h2 className="truncate text-lg font-bold">أسباب التأخير</h2>
          <div className="flex shrink-0 overflow-hidden rounded-md border" role="group" aria-label="الفترة">
            {[7, 30].map((d) => (
              <Link
                key={d}
                to="/dashboard"
                search={d === 7 ? { days: 7 } : {}}
                replace
                className={cn(
                  "flex h-11 items-center px-4 text-sm font-bold",
                  days === d ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
                )}
              >
                {d} يوم
              </Link>
            ))}
          </div>
        </div>
        {data.reasonsTotal === 0 ? (
          <EmptyState title={`لا توجد أسباب مسجلة خلال آخر ${days} يوماً`} hint="تظهر هنا الأسباب المسجلة من شاشة تنبيهات التأخير." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Breakdown title="حسب السبب" rows={data.byReason} total={data.reasonsTotal} />
            <Breakdown title="حسب المرحلة" rows={data.byStage} total={data.reasonsTotal} />
            <Breakdown title="حسب المنتج" rows={data.byProduct} total={data.reasonsTotal} />
            <Breakdown title="حسب الفرع" rows={data.byBranch} total={data.reasonsTotal} />
          </div>
        )}
      </section>
    </div>
  );
}

function Breakdown({ title, rows, total }: { title: string; rows: CountRow[]; total: number }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-bold text-muted-foreground">{title}</h3>
      <ul className="grid gap-2">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate font-semibold" dir="auto">
                {row.label}
              </span>
              <span className="shrink-0 font-bold tabular-nums">{row.count}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(row.count / total) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
