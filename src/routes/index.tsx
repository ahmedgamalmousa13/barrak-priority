import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useMemo } from "react";
import { z } from "zod";
import { Pill, ReasonLine } from "@/components/order-bits";
import { OrderMasterDetail, type OrderEntry, type OrderSection } from "@/components/order-master-detail";
import { DataGate, EmptyState } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildPriorities, type HeldOrder, type RankedOrder } from "@/lib/priority";
import type { Order, Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
  product: z.string().optional(),
  branch: z.string().optional(),
  region: z.string().optional(),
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

const ALL = "all";
const uniq = (items: string[]) => [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b));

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
    (!q || x.order.reference.toLowerCase().includes(q) || x.order.saleOrder.toLowerCase().includes(q));

  const set = (key: "product" | "branch" | "region" | "q", value: string) =>
    navigate({
      to: ".",
      replace: true,
      search: (prev) => ({ ...prev, [key]: value && value !== ALL ? value : undefined }),
    });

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
      entries: model.waitingMaterials.filter(keep).map((item) => heldEntry("waiting", "خامات", item)),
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
        <section className="grid gap-2 rounded-lg border bg-card p-2 shadow-xs" aria-label="التصفية">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="بحث بالمرجع أو أمر البيع"
              placeholder="بحث بالمرجع أو أمر البيع"
              className="h-11 pr-9 text-base"
              value={search.q ?? ""}
              onChange={(e) => set("q", e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Filter label="المنتج" value={search.product} options={products} onChange={(v) => set("product", v)} />
            <Filter label="الفرع" value={search.branch} options={branches} onChange={(v) => set("branch", v)} />
            <Filter label="المنطقة" value={search.region} options={regions} onChange={(v) => set("region", v)} />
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
      <Pill tone="warn">حمولة</Pill>
    ) : item.expiredReason ? (
      <Pill tone="danger">عاد</Pill>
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
        <div className="rounded-md border bg-background p-2.5">
          <p className="mb-2 text-xs font-bold text-muted-foreground">تفصيل الدرجة — {score} من 100 · حد التنبيه {item.threshold} يوم</p>
          <ul className="grid gap-2">
            {item.parts.map((part) => (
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
        </div>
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

function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <Select dir="rtl" value={value ?? ALL} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-12 text-sm">
        <SelectValue>{value ?? `${label}: الكل`}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{label}: الكل</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
