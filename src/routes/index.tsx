import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { Pill, ReasonLine } from "@/components/order-bits";
import { ALL, ColorFilter, Filter, type FilterOption } from "@/components/order-filters";
import { OrderMasterDetail, type OrderEntry, type OrderSection } from "@/components/order-master-detail";
import { DataGate, EmptyState } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { buildPriorities, type HeldOrder, type RankedOrder } from "@/lib/priority";
import { colorKey } from "@/lib/selection";
import type { Order, Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
  product: z.string().optional(),
  branch: z.string().optional(),
  region: z.string().optional(),
  color: z.string().optional(),
  q: z.string().optional(),
});

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(snapshotQuery),
  head: () => ({
    meta: [
      { title: "أولويات اليوم — أولويات الإنتاج وأسباب التأخير" },
      { name: "description", content: "طلبات holding مرتبة حسب درجة الأولوية مع تفصيل أسباب الدرجة." },
      { property: "og:title", content: "أولويات اليوم — أولويات الإنتاج" },
      { property: "og:description", content: "طلبات holding مرتبة حسب درجة الأولوية مع تفصيل أسباب الدرجة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrioritiesPage,
  errorComponent: () => <EmptyState title="تعذّر تحميل الصفحة" hint="حدّث الصفحة وحاول مرة أخرى." />,
  notFoundComponent: () => <EmptyState title="الصفحة غير موجودة" />,
});

function PrioritiesPage() {
  return <DataGate>{(snapshot) => <Priorities snapshot={snapshot} />}</DataGate>;
}

const uniq = (items: string[]) =>
  [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v }));

function Priorities({ snapshot }: { snapshot: Snapshot }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const model = useMemo(() => buildPriorities(snapshot), [snapshot]);

  const everything = [...model.ranked, ...model.waitingMaterials, ...model.postponed];
  const products = uniq(everything.map((x) => x.order.productTab));
  const branches = uniq(everything.map((x) => x.order.branch));
  const regions = uniq(everything.map((x) => x.region));

  const q = (search.q ?? "").trim().toLowerCase();
  const keep = (x: { order: Order; region: string }) =>
    (!search.product || x.order.productTab === search.product) &&
    (!search.branch || x.order.branch === search.branch) &&
    (!search.region || x.region === search.region) &&
    (!search.color || colorKey(x.order.color) === search.color) &&
    (!q || x.order.reference.toLowerCase().includes(q) || x.order.saleOrder.toLowerCase().includes(q));

  const set = (key: "product" | "branch" | "region" | "color" | "q", value: string) =>
    navigate({
      to: ".",
      replace: true,
      search: (prev) => ({ ...prev, [key]: value && value !== ALL ? value : undefined }),
    });

  const activeFilters = [search.product, search.branch, search.region, search.color].filter(Boolean).length;

  const sections: OrderSection[] = [
    {
      id: "ranked",
      title: "ترتيب الأولوية",
      countTone: "dark",
      // Rank is the order's place in the full ranking, so a filter does not renumber it.
      entries: model.ranked.map((item, i) => ({ item, rank: i + 1 })).filter(({ item }) => keep(item)).map(rankedEntry),
      empty: {
        title: "لا توجد طلبات holding مطابقة",
        hint: model.ranked.length ? "غيّر التصفية أو البحث." : "لا توجد طلبات في المنافسة على الأولوية الآن.",
      },
    },
    {
      id: "waiting",
      title: "بانتظار الخامات",
      hint: "خارج المنافسة حتى يحل تاريخ الجاهزية المتوقع أو يُحل السبب.",
      entries: model.waitingMaterials.filter(keep).map((item) => heldEntry("waiting", "انتظار خامات", item)),
    },
    {
      id: "postponed",
      title: "مؤجلة بسبب مسجل",
      hint: "أجّلها المشرف بتسجيل سبب. تعود للترتيب عند حل السبب.",
      entries: model.postponed.filter(keep).map((item) => heldEntry("postponed", "مؤجل", item)),
    },
  ];

  return (
    <OrderMasterDetail
      sections={sections}
      settings={snapshot.settings}
      toolbar={
        <section className="grid gap-2 rounded-lg border bg-card p-2 shadow-xs" aria-label="البحث والتصفية">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="بحث بالمرجع أو أمر البيع"
                placeholder="ابحث بالمرجع أو أمر البيع"
                className="h-11 pr-9 text-base"
                value={search.q ?? ""}
                onChange={(e) => set("q", e.target.value)}
              />
            </div>
            <FilterSheet
              activeCount={activeFilters}
              products={products}
              branches={branches}
              regions={regions}
              orders={everything.map((x) => x.order)}
              search={search}
              set={set}
            />
          </div>
        </section>
      }
    />
  );
}

function rankedEntry({ item, rank }: { item: RankedOrder; rank: number }): OrderEntry {
  const { score } = item;
  const tone =
    score >= 65
      ? "bg-destructive text-destructive-foreground"
      : score >= 40
        ? "bg-warning text-warning-foreground"
        : "bg-secondary text-secondary-foreground";
  const over = item.ageDays !== null && item.ageDays > item.threshold;
  return {
    key: `ranked:${item.order.orderKey}`,
    order: item.order,
    region: item.region,
    ageDays: item.ageDays,
    rank,
    metric: (
      <span
        className={cn("inline-flex h-9 min-w-11 items-center justify-center rounded-md px-1.5 text-base font-bold tabular-nums", tone)}
        data-testid="score"
        title="درجة الأولوية من 100"
      >
        {score}
      </span>
    ),
    status: item.boostReason ? (
      <Pill tone="warn">انتظار حمولة</Pill>
    ) : item.expiredReason ? (
      <Pill tone="danger">رجع للترتيب</Pill>
    ) : over ? (
      <Pill tone="danger">متأخر</Pill>
    ) : undefined,
    reason: item.expiredReason ?? item.boostReason,
    canRecord: true,
    extra: (
      <div className="grid gap-2">
        {item.expiredReason ? (
          <p className="text-xs font-semibold text-destructive">حلّ تاريخ الجاهزية المتوقع — عاد الطلب للترتيب</p>
        ) : null}
        {item.boostReason ? (
          <p className="text-xs font-semibold text-warning-foreground">بانتظار حمولة المنطقة — السبب يرفع الدرجة مع اقتراب اكتمال الحمولة</p>
        ) : null}
        <ScoreBreakdown score={score} threshold={item.threshold} parts={item.parts} />
      </div>
    ),
  };
}

function heldEntry(section: string, label: string, item: HeldOrder): OrderEntry {
  return {
    key: `${section}:${item.order.orderKey}`,
    order: item.order,
    region: item.region,
    ageDays: item.ageDays,
    metric: <Pill>{label}</Pill>,
    reason: item.reason,
    canRecord: false,
    extra: (
      <p className="text-xs font-semibold text-muted-foreground">
        خارج ترتيب الأولوية بسبب السبب المسجل أدناه. يعود للترتيب عند حل السبب أو حلول تاريخ الجاهزية.
      </p>
    ),
  };
}

function FilterSheet({
  activeCount,
  products,
  branches,
  regions,
  orders,
  search,
  set,
}: {
  activeCount: number;
  products: FilterOption[];
  branches: FilterOption[];
  regions: FilterOption[];
  orders: Order[];
  search: { product?: string | undefined; branch?: string | undefined; region?: string | undefined; color?: string | undefined };
  set: (key: "product" | "branch" | "region" | "color", value: string) => void;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-11 shrink-0 gap-1.5 px-3 text-sm font-semibold">
          <SlidersHorizontal className="size-4" />
          فلترة
          {activeCount > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
              {activeCount}
            </span>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-xl" dir="rtl">
        <SheetHeader>
          <SheetTitle>فلترة الطلبات</SheetTitle>
          <SheetDescription>اختار المنتج أو الفرع أو المنطقة أو اللون.</SheetDescription>
        </SheetHeader>
        <div className="grid gap-3 px-1 pb-6">
          <Filter label="المنتج" value={search.product} options={products} onChange={(v) => set("product", v)} />
          <Filter label="الفرع" value={search.branch} options={branches} onChange={(v) => set("branch", v)} />
          <Filter label="المنطقة" value={search.region} options={regions} onChange={(v) => set("region", v)} />
          <ColorFilter orders={orders} value={search.color} onChange={(v) => set("color", v)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Score breakdown is collapsed by default so the card stays scannable. */
function ScoreBreakdown({
  score,
  threshold,
  parts,
}: {
  score: number;
  threshold: number;
  parts: RankedOrder["parts"];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border bg-background">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-sm font-semibold"
      >
        ليه الترتيب ده؟ <span className="text-xs font-normal text-muted-foreground">{score} من 100 · حد التنبيه {threshold} يوم</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ul className="grid gap-2 border-t px-2.5 py-2.5">
          {parts.map((part) => (
            <li key={part.key}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold">{part.label}</span>
                <span className="shrink-0 font-bold tabular-nums">
                  {part.points} / {part.weight}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${part.weight > 0 ? Math.min(100, (part.points / part.weight) * 100) : 0}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{part.detail}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
