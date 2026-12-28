import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Pill } from "@/components/order-bits";
import { DataGate, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildBranchBoard, type BranchRow } from "@/lib/branches";
import { DEFAULT_THRESHOLD_DAYS, type Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/branches")({
  loader: ({ context }) => context.queryClient.ensureQueryData(snapshotQuery),
  head: () => ({
    meta: [
      { title: "الفروع — أولويات الإنتاج وأسباب التأخير" },
      {
        name: "description",
        content: "الأبواب المفتوحة والجاهزة وأقدم الطلبات والأسباب المسجلة لكل فرع.",
      },
      { property: "og:title", content: "الفروع — أولويات الإنتاج" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BranchesPage,
  errorComponent: () => <EmptyState title="تعذّر تحميل الصفحة" hint="حدّث الصفحة وحاول مرة أخرى." />,
  notFoundComponent: () => <EmptyState title="الصفحة غير موجودة" />,
});

function BranchesPage() {
  return <DataGate>{(snapshot) => <BranchBoardView snapshot={snapshot} />}</DataGate>;
}

type SortKey = "age" | "doors" | "name";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "age", label: "الأقدم" },
  { key: "doors", label: "الأكثر أبواب" },
  { key: "name", label: "الاسم" },
];

function BranchBoardView({ snapshot }: { snapshot: Snapshot }) {
  const board = useMemo(() => buildBranchBoard(snapshot), [snapshot]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("age");

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = board.rows.filter(
      (r) =>
        !term || r.branch.toLowerCase().includes(term) || r.region.toLowerCase().includes(term),
    );
    const sorted = [...list];
    if (sort === "age") sorted.sort((a, b) => (b.oldestAge ?? -1) - (a.oldestAge ?? -1));
    else if (sort === "doors")
      sorted.sort((a, b) => b.holdingDoors + b.proccingDoors - (a.holdingDoors + a.proccingDoors));
    else sorted.sort((a, b) => a.branch.localeCompare(b.branch, "ar"));
    return sorted;
  }, [board, q, sort]);

  const t = board.totals;

  return (
    <div className="grid gap-4">
      <section className="grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="ملخص الفروع">
        <Stat label="أبواب مفتوحة" value={t.openDoors} hint={`${t.branches} فرع`} />
        <Stat label="جاهزة للتحميل" value={t.readyDoors} hint="باب" tone="ok" />
        <Stat
          label="متوقفة بسبب"
          value={t.blocked}
          hint="طلب"
          tone={t.blocked > 0 ? "warn" : undefined}
        />
        <Stat
          label="أقدم طلب"
          value={t.oldestAge ?? "—"}
          hint={t.oldestAge === null ? "" : "يوم"}
          tone={
            t.oldestAge !== null && t.oldestAge >= DEFAULT_THRESHOLD_DAYS ? "danger" : undefined
          }
        />
      </section>

      <section className="grid gap-2 rounded-lg border bg-card p-2" aria-label="بحث وترتيب">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="بحث باسم الفرع أو المنطقة"
            placeholder="ابحث باسم الفرع أو المنطقة"
            className="h-11 pr-9 text-base"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="ترتيب الفروع">
          {SORTS.map((s) => (
            <Button
              key={s.key}
              variant={sort === s.key ? "default" : "outline"}
              className="h-10 text-sm font-semibold"
              aria-pressed={sort === s.key}
              onClick={() => setSort(s.key)}
            >
              {s.label}
            </Button>
          ))}
        </div>
      </section>

      {rows.length === 0 ? (
        <EmptyState
          title={board.rows.length === 0 ? "لا توجد طلبات مفتوحة لأي فرع" : "لا توجد فروع مطابقة"}
          {...(board.rows.length === 0 ? {} : { hint: "غيّر البحث." })}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((row) => (
            <BranchCard key={row.branch} row={row} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: string | undefined;
  tone?: "ok" | "warn" | "danger" | undefined;
}) {
  const valueTone =
    tone === "danger"
      ? "text-destructive"
      : tone === "warn"
        ? "text-warning-foreground"
        : tone === "ok"
          ? "text-success"
          : "";
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", valueTone)}>{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function BranchCard({ row }: { row: BranchRow }) {
  const openDoors = row.holdingDoors + row.proccingDoors;
  const total = openDoors + row.readyDoors || 1;
  const pct = (n: number) => `${(n / total) * 100}%`;
  const old = row.oldestAge !== null && row.oldestAge >= DEFAULT_THRESHOLD_DAYS;

  return (
    <li className="grid gap-3 rounded-lg border bg-card p-3 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold" dir="auto">
            {row.branch}
          </h2>
          <p className="text-xs text-muted-foreground" dir="auto">
            {row.region}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          {row.priority ? <Pill tone="dark">{row.priority}</Pill> : null}
          {row.blocked > 0 ? <Pill tone="warn">{row.blocked} متوقف</Pill> : null}
        </div>
      </div>

      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-secondary"
        role="img"
        aria-label={`هولدينج ${row.holdingDoors}، بروسيسنج ${row.proccingDoors}، جاهز ${row.readyDoors}`}
      >
        <div className="h-full bg-warning" style={{ width: pct(row.holdingDoors) }} />
        <div className="h-full bg-primary" style={{ width: pct(row.proccingDoors) }} />
        <div className="h-full bg-success" style={{ width: pct(row.readyDoors) }} />
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Cell label="holding" value={row.holdingDoors} sub={`${row.holdingOrders} طلب`} />
        <Cell label="Proccing" value={row.proccingDoors} sub={`${row.proccingOrders} طلب`} />
        <Cell label="جاهز للتحميل" value={row.readyDoors} sub={`${row.readyOrders} طلب`} />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs">
        <span className={cn("font-semibold", old ? "text-destructive" : "text-muted-foreground")}>
          {row.oldestAge === null ? "لا يوجد انتظار" : `أقدم طلب: ${row.oldestAge} يوم`}
        </span>
        <span className="text-muted-foreground">
          {row.reasons} سبب خلال 30 يوم
          {row.topReason ? <span dir="auto"> · الأكثر: {row.topReason}</span> : null}
        </span>
      </div>
    </li>
  );
}

function Cell({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="rounded-md bg-muted px-1.5 py-2">
      <dt className="text-[11px] font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{value}</dd>
      <dd className="text-[11px] text-muted-foreground">{sub}</dd>
    </div>
  );
}
