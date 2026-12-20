import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Meter, Pill, dims } from "@/components/order-bits";
import { DataGate, EmptyState } from "@/components/states";
import { STALE_DONE_DAYS, rankLoading } from "@/lib/priority";
import type { Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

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
  const regions = useMemo(() => rankLoading(snapshot), [snapshot]);
  const { truck, trailer } = snapshot.settings.vehicle;
  if (regions.length === 0) {
    return <EmptyState title="لا توجد أبواب جاهزة بانتظار التحميل" />;
  }
  return (
    <div className="grid gap-4">
      <p className="rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground" data-testid="rank-note">
        المناطق مرتبة حسب الأقرب لاكتمال الحمولة (عربية {truck} باب، تريلا {trailer} باب) مع أقدم انتظار للأبواب الجاهزة — الأعلى أولوية أولاً.
      </p>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {regions.map((region) => {
          const full = region.need.missing === 0;
          return (
            <section key={region.region} className="grid content-start gap-3 rounded-lg border bg-card p-3" data-testid="region-card">
              <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                <span
                  className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary text-lg font-bold text-primary-foreground tabular-nums"
                  aria-label={`الترتيب ${region.rank}`}
                >
                  {region.rank}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-bold" dir="auto">
                    {region.region}
                  </h2>
                  <p className={cn("text-base font-bold", full ? "text-success" : "text-foreground")} data-testid="load-sentence">
                    {region.need.sentence}
                  </p>
                </div>
              </header>
              <div className="flex flex-wrap items-center gap-1.5">
                <Pill tone="dark">{region.readyQty} باب جاهز</Pill>
                <Pill tone={region.urgent ? "danger" : "muted"}>
                  أقدم انتظار {age(region.rankWaitDays)}
                  {region.urgent ? ` · تجاوز حد ${region.urgentDays} أيام` : ""}
                </Pill>
                {region.staleOrders > 0 || region.staleRegionDate ? (
                  <Pill tone="warn">
                    تحقق من التاريخ{region.staleOrders > 0 ? ` · ${region.staleOrders} طلب` : ""}
                  </Pill>
                ) : null}
              </div>
              {region.staleOrders > 0 || region.staleRegionDate ? (
                <p className="text-xs text-muted-foreground">
                  تاريخ جاهزية أقدم من {STALE_DONE_DAYS} يوماً لا يدخل في حساب أقدم انتظار ولا في الترتيب حتى يُراجَع.
                </p>
              ) : null}
              <Meter
                value={region.readyQty}
                max={region.need.capacity}
                label={region.need.vehicle === "trailer" ? `تريلا (${region.need.capacity} باب)` : `عربية (${region.need.capacity} باب)`}
              />

              <ul className="grid gap-2">
                {region.branches.map((branch) => (
                  <li key={branch.branch} className="rounded-md border bg-background">
                    <details>
                      <summary className="grid min-h-12 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2">
                        <span
                          className="flex h-9 min-w-9 shrink-0 flex-col items-center justify-center rounded bg-secondary px-1 text-secondary-foreground"
                          title="ترتيب الفرع في خط السير"
                        >
                          <span className="text-[9px] leading-none">خط السير</span>
                          <span className="text-sm font-bold leading-tight tabular-nums">{branch.routeOrder ?? "—"}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold" dir="auto">
                            {branch.branch}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {branch.orders.length} طلب · أقدم انتظار {age(branch.rankWaitDays)}
                          </span>
                        </span>
                        <span className="shrink-0 text-base font-bold tabular-nums">{branch.qty} باب</span>
                      </summary>
                      <ul className="grid gap-1 border-t px-3 py-2">
                        {branch.orders.map(({ order, waitDays, stale }) => (
                          <li key={order.orderKey} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
                            <span className="truncate" dir="auto">
                              {order.reference} · {order.productTab} · {dims(order)} · {order.color}
                            </span>
                            <span className="flex shrink-0 items-center gap-1 font-semibold">
                              {order.qty} باب · {age(waitDays)}
                              {stale ? <Pill tone="warn">تحقق من التاريخ</Pill> : null}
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
    </div>
  );
}
