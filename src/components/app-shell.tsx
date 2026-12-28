import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BellRing,
  Building2,
  ClipboardList,
  LayoutDashboard,
  RefreshCw,
  Truck,
} from "lucide-react";
import type { ReactNode } from "react";
import { BRAND_AR, BrandMark } from "@/components/brand";
import { InstallApp } from "@/components/install-app";
import { PinControls } from "@/components/pin-gate";
import { buildAlerts } from "@/lib/priority";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/", label: "أولويات اليوم", icon: ClipboardList },
  { to: "/alerts", label: "تنبيهات التأخير", icon: BellRing },
  { to: "/loading", label: "بانتظار التحميل", icon: Truck },
  { to: "/branches", label: "الفروع", icon: Building2 },
  { to: "/dashboard", label: "لوحة المتابعة", icon: LayoutDashboard },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { data, isFetching, refetch } = useQuery(snapshotQuery);
  const snapshot = data?.status === "ok" ? data.snapshot : null;
  const alertCount = snapshot
    ? (() => {
        const a = buildAlerts(snapshot);
        return a.holding.length + a.proccing.length;
      })()
    : 0;

  return (
    <div className="min-h-screen bg-background pb-24 md:pb-8">
      <header className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-md">
        <div className="mx-auto grid h-16 max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5">
            <BrandMark inverted className="size-10" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[11px] font-semibold text-primary-foreground/80">
                {BRAND_AR}
              </p>
              <h1 className="truncate text-sm font-bold sm:text-base">
                أولويات الإنتاج وأسباب التأخير
              </h1>
              <p
                className="truncate text-[11px] text-primary-foreground/75"
                data-testid="last-sync"
              >
                {snapshot
                  ? snapshot.lastSync
                    ? `آخر مزامنة: ${snapshot.lastSync}` +
                      (snapshot.lastSyncTotal ? ` · ${snapshot.lastSyncTotal} طلب مفتوح` : "")
                    : "لا يوجد سجل مزامنة في Sync_Log"
                  : data
                    ? "غير متصل بالشيت"
                    : "جارٍ التحميل…"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md bg-primary-foreground/10 px-3 text-sm font-semibold transition-colors hover:bg-primary-foreground/20 disabled:opacity-60"
            >
              <RefreshCw
                aria-label="تحديث"
                className={cn("size-4", isFetching && "animate-spin")}
              />
              <span className="hidden sm:inline">تحديث</span>
            </button>
            <PinControls />
          </div>
        </div>
        <div className="hazard-stripe h-1" />
        <nav className="mx-auto hidden h-12 max-w-5xl gap-1 px-3 md:flex" aria-label="الشاشات">
          {TABS.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              activeOptions={{ exact: true }}
              className="flex items-center gap-2 border-b-4 border-transparent px-4 text-sm font-semibold text-primary-foreground/75 hover:text-primary-foreground"
              activeProps={{ className: "border-warning! text-primary-foreground!" }}
            >
              <tab.icon className="size-4" />
              {tab.label}
              {tab.to === "/alerts" && alertCount > 0 ? <Count n={alertCount} /> : null}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-3 py-4">
        <InstallApp className="mb-3" />
        {children}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card shadow-[0_-2px_10px_rgb(0_0_0/0.08)] md:hidden"
        aria-label="الشاشات"
      >
        {TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            activeOptions={{ exact: true }}
            className="relative flex min-h-16 flex-col items-center justify-center gap-1 border-t-4 border-transparent px-1 text-center text-[11px] font-semibold leading-tight text-muted-foreground"
            activeProps={{ className: "border-warning! text-foreground!" }}
          >
            <span className="relative">
              <tab.icon className="size-5" />
              {tab.to === "/alerts" && alertCount > 0 ? (
                <span className="absolute -top-2 -left-4">
                  <Count n={alertCount} />
                </span>
              ) : null}
            </span>
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Count({ n }: { n: number }) {
  return (
    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold leading-5 text-destructive-foreground">
      {n}
    </span>
  );
}
