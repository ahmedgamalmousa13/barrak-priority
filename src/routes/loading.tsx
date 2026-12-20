import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Meter, Pill, dims } from "@/components/order-bits";
import { DataGate, EmptyState } from "@/components/states";
import { buildLoading } from "@/lib/priority";
import type { Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";

export const Route = createFileRoute("/loading")({
  loader: ({ context }) => context.queryClient.ensureQueryData(snapshotQuery),
  head: () => ({
    meta: [
      { title: "بانتظار التحميل — أولويات الإنتاج وأسباب التأخير" },
      { name: "description", content: "الأبواب الجاهزة بانتظار التحميل حسب المنطقة والفرع مع تقدم حمولة السيارة والتريلا." },
      { property: "og:title", content: "بانتظار التحميل — أولويات الإنتاج" },
      { property: "og:description", content: "الأبواب الجاهزة بانتظار التحميل حسب المنطقة والفرع مع تقدم حمولة السيارة والتريلا." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoadingPage,
  errorComponent: () => <EmptyState title="تعذّر تحميل الصفحة" hint="حدّث الصفحة وحاول مرة أخرى." />,
  notFoundComponent: () => <EmptyState title="الصفحة غير موجودة" />,
});

function LoadingPage() {
  return <DataGate>{(snapshot) => <Loading snapshot={snapshot} />}</DataGate>;
}

const age = (days: number | null) => (days === null ? "غير معروف" : `${days} يوم`);

function Loading({ snapshot }: { snapshot: Snapshot }) {
  const regions = useMemo(() => buildLoading(snapshot), [snapshot]);
  const { truck, trailer, truckUrgentDays } = snapshot.settings.vehicle;
  if (regions.length === 0) {
    return <EmptyState title="لا توجد أبواب جاهزة بانتظار التحميل" />;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {regions.map((region) => {
        const urgent = region.oldestWaitDays !== null && region.oldestWaitDays >= truckUrgentDays;
        return (
          <section key={region.region} className="grid content-start gap-3 rounded-lg border bg-card p-3" data-testid="region-card">
            <header className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold" dir="auto">
                {region.region}
              </h2>
              <Pill tone="dark">{region.readyQty} باب جاهز</Pill>
              {region.readyQty >= truck ? <Pill tone="ok">حمولة سيارة مكتملة</Pill> : null}
              {urgent ? <Pill tone="danger">انتظار طويل</Pill> : null}
            </header>
            <p className="text-sm text-muted-foreground">
              أقدم انتظار: <span className="font-bold text-foreground">{age(region.oldestWaitDays)}</span>
            </p>
            <Meter value={region.readyQty} max={truck} label={`سيارة (${truck} باب)`} />
            <Meter value={region.readyQty} max={trailer} label={`تريلا (${trailer} باب)`} />

            <ul className="grid gap-2">
              {region.branches.map((branch) => (
                <li key={branch.branch} className="rounded-md border bg-background">
                  <details>
                    <summary className="grid min-h-12 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold" dir="auto">
                          {branch.branch}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {branch.orders.length} طلب · أقدم انتظار {age(branch.oldestWaitDays)}
                        </span>
                      </span>
                      <span className="shrink-0 text-base font-bold tabular-nums">{branch.qty} باب</span>
                    </summary>
                    <ul className="grid gap-1 border-t px-3 py-2">
                      {branch.orders.map(({ order, waitDays }) => (
                        <li key={order.orderKey} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs">
                          <span className="truncate" dir="auto">
                            {order.reference} · {order.productTab} · {dims(order)} · {order.color}
                          </span>
                          <span className="shrink-0 font-semibold">
                            {order.qty} باب · {age(waitDays)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
