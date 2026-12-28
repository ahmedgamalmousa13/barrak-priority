import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, ListChecks, Search, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { BulkReasonDialog } from "@/components/bulk-reason";
import { DuplicateWarning, Pill, ReasonLine } from "@/components/order-bits";
import { ALL, ColorFilter, Filter } from "@/components/order-filters";
import type { OrderEntry } from "@/components/order-master-detail";
import { ReasonPicker, ResolveButton } from "@/components/reason-picker";
import { DataGate, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { buildPriorities, type HeldOrder, type RankedOrder, type ScorePart } from "@/lib/priority";
import { colorKey } from "@/lib/selection";
import type { DelayReason, Order, Settings, Snapshot } from "@/lib/sheet-types";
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
      {
        name: "description",
        content: "الطلبات مرتبة حسب الأولوية، مع تسجيل سبب التأخير من نفس الكارت.",
      },
      { property: "og:title", content: "أولويات اليوم — أولويات الإنتاج" },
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

type Tab = "ranked" | "waiting" | "postponed";

const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: "ranked", label: "الترتيب", hint: "الطلبات المتنافسة على الأولوية، الأعلى أولاً." },
  {
    key: "waiting",
    label: "بانتظار الخامات",
    hint: "خارج الترتيب حتى يحل تاريخ الجاهزية أو يُحل السبب.",
  },
  {
    key: "postponed",
    label: "مؤجلة",
    hint: "أجّلها المشرف بتسجيل سبب، وتعود للترتيب عند حل السبب.",
  },
];

/** One order as shown on a card. Ranked and held orders both map to this shape. */
interface Card {
  key: string;
  order: Order;
  region: string;
  ageDays: number | null;
  threshold: number | null;
  rank: number | null;
  score: number | null;
  parts: ScorePart[];
  reason: DelayReason | null;
  canRecord: boolean;
  status: { label: string; tone: "muted" | "danger" | "warn" } | null;
  notice: { text: string; tone: "danger" | "warn" | "muted" } | null;
}

function rankedCard(item: RankedOrder, rank: number): Card {
  const over = item.ageDays !== null && item.ageDays > item.threshold;
  return {
    key: `ranked:${item.order.orderKey}`,
    order: item.order,
    region: item.region,
    ageDays: item.ageDays,
    threshold: item.threshold,
    rank,
    score: item.score,
    parts: item.parts,
    reason: item.expiredReason ?? item.boostReason,
    canRecord: true,
    status: item.boostReason
      ? { label: "بانتظار حمولة", tone: "warn" }
      : item.expiredReason
        ? { label: "رجع للترتيب", tone: "danger" }
        : over
          ? { label: "متأخر", tone: "danger" }
          : null,
    notice: item.expiredReason
      ? { text: "حلّ تاريخ الجاهزية المتوقع، فعاد الطلب للترتيب.", tone: "danger" }
      : item.boostReason
        ? {
            text: "بانتظار حمولة المنطقة. السبب يرفع الدرجة مع اقتراب اكتمال الحمولة.",
            tone: "warn",
          }
        : null,
  };
}

function heldCard(item: HeldOrder, tab: "waiting" | "postponed"): Card {
  return {
    key: `${tab}:${item.order.orderKey}`,
    order: item.order,
    region: item.region,
    ageDays: item.ageDays,
    threshold: null,
    rank: null,
    score: null,
    parts: [],
    reason: item.reason,
    canRecord: false,
    status: { label: tab === "waiting" ? "بانتظار الخامات" : "مؤجل", tone: "muted" },
    notice: null,
  };
}

const uniq = (items: string[]) =>
  [...new Set(items.filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .map((v) => ({ value: v, label: v }));

function Priorities({ snapshot }: { snapshot: Snapshot }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const model = useMemo(() => buildPriorities(snapshot), [snapshot]);
  const [tab, setTab] = useState<Tab>("ranked");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);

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
    (!q ||
      x.order.reference.toLowerCase().includes(q) ||
      x.order.saleOrder.toLowerCase().includes(q));

  const set = (key: "product" | "branch" | "region" | "color" | "q", value: string) =>
    navigate({
      to: ".",
      replace: true,
      search: (prev) => ({ ...prev, [key]: value && value !== ALL ? value : undefined }),
    });

  // Rank is the order's place in the full ranking, so a filter does not renumber it.
  const cards: Record<Tab, Card[]> = {
    ranked: model.ranked
      .map((item, i) => ({ item, rank: i + 1 }))
      .filter(({ item }) => keep(item))
      .map(({ item, rank }) => rankedCard(item, rank)),
    waiting: model.waitingMaterials.filter(keep).map((item) => heldCard(item, "waiting")),
    postponed: model.postponed.filter(keep).map((item) => heldCard(item, "postponed")),
  };
  const visible = cards[tab];
  const activeHint = TABS.find((t) => t.key === tab)?.hint ?? "";
  const chosen = visible.filter((c) => c.canRecord && selected.has(c.order.orderKey));

  const switchTab = (next: Tab) => {
    setTab(next);
    setSelected(new Set());
  };

  const toggleSelect = (orderKey: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(orderKey);
      else next.delete(orderKey);
      return next;
    });

  const activeFilters = [search.product, search.branch, search.region, search.color].filter(
    Boolean,
  ).length;
  const filtered = activeFilters > 0 || q !== "";

  return (
    <div className="grid gap-4">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">أولويات اليوم</h1>
          <p className="text-sm text-muted-foreground">تاريخ اليوم: {snapshot.today}</p>
        </div>
        <Button
          variant={selectMode ? "default" : "outline"}
          className="h-11 shrink-0 gap-1.5 px-3 text-sm font-semibold"
          aria-pressed={selectMode}
          onClick={() => {
            setSelectMode((v) => !v);
            setSelected(new Set());
          }}
        >
          {selectMode ? <X className="size-4" /> : <ListChecks className="size-4" />}
          {selectMode ? "إلغاء التحديد" : "تحديد متعدد"}
        </Button>
      </header>

      <div
        role="tablist"
        aria-label="قوائم الطلبات"
        className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => switchTab(t.key)}
            className={cn(
              "flex min-h-14 flex-col items-center justify-center rounded-lg px-1 text-center leading-tight transition-colors",
              tab === t.key ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
            )}
          >
            <span className="text-sm font-bold">{t.label}</span>
            <span className="text-lg font-bold tabular-nums">{cards[t.key].length}</span>
          </button>
        ))}
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">{activeHint}</p>

      <section className="flex items-center gap-2" aria-label="بحث وتصفية">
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
      </section>

      {selectMode && chosen.length > 0 ? (
        <div className="sticky top-2 z-10 flex items-center justify-between gap-2 rounded-lg border bg-card p-2 shadow-md">
          <span className="pr-1 text-sm font-bold">{chosen.length} طلب محدد</span>
          <Button className="h-11 text-sm font-bold" onClick={() => setBulkOpen(true)}>
            سجّل سبب للمحدد
          </Button>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          title={emptyTitle(tab, model.ranked.length)}
          {...(filtered ? { hint: "غيّر التصفية أو البحث." } : {})}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((card) => (
            <PriorityCard
              key={card.key}
              card={card}
              settings={snapshot.settings}
              selectMode={selectMode}
              checked={selected.has(card.order.orderKey)}
              onCheck={(on) => toggleSelect(card.order.orderKey, on)}
            />
          ))}
        </ul>
      )}

      {bulkOpen ? (
        <BulkReasonDialog
          entries={chosen.map(toEntry)}
          settings={snapshot.settings}
          onClose={() => setBulkOpen(false)}
          onSaved={(orderKeys) =>
            setSelected((prev) => {
              const next = new Set(prev);
              for (const key of orderKeys) next.delete(key);
              return next;
            })
          }
        />
      ) : null}
    </div>
  );
}

function emptyTitle(tab: Tab, rankedTotal: number): string {
  if (tab === "waiting") return "لا توجد طلبات بانتظار الخامات";
  if (tab === "postponed") return "لا توجد طلبات مؤجلة";
  return rankedTotal ? "لا توجد طلبات مطابقة" : "لا توجد طلبات في المنافسة على الأولوية الآن";
}

/** Adapter so the bulk-reason dialog, which works on OrderEntry, can take the same card data. */
function toEntry(card: Card): OrderEntry {
  return {
    key: card.key,
    order: card.order,
    region: card.region,
    ageDays: card.ageDays,
    ...(card.rank !== null ? { rank: card.rank } : {}),
    metric: null,
    reason: card.reason,
    canRecord: card.canRecord,
  };
}

function PriorityCard({
  card,
  settings,
  selectMode,
  checked,
  onCheck,
}: {
  card: Card;
  settings: Settings;
  selectMode: boolean;
  checked: boolean;
  onCheck: (on: boolean) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [details, setDetails] = useState(false);
  const { order } = card;
  const over = card.ageDays !== null && card.threshold !== null && card.ageDays > card.threshold;
  const showPicker = !selectMode && card.canRecord;

  return (
    <li className="grid gap-3 rounded-xl border bg-card p-3 shadow-xs">
      <div className="flex items-start gap-3">
        {selectMode && card.canRecord ? (
          <Checkbox
            className="mt-3 size-5"
            checked={checked}
            onCheckedChange={(v) => onCheck(v === true)}
            aria-label={`تحديد ${order.reference}`}
          />
        ) : null}
        {card.rank !== null ? (
          <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary text-lg font-bold text-primary-foreground tabular-nums">
            {card.rank}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-base font-bold" dir="auto">
              {order.reference}
            </p>
            {card.status ? <Pill tone={card.status.tone}>{card.status.label}</Pill> : null}
          </div>
          <p className="truncate text-sm font-semibold" dir="auto">
            {order.productTab}
            {order.color ? ` · ${order.color}` : ""}
          </p>
          <p className="truncate text-xs text-muted-foreground" dir="auto">
            {order.branch} · {card.region}
          </p>
        </div>
        {card.score !== null ? <ScoreBadge score={card.score} /> : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span
          className={cn("font-bold tabular-nums", over ? "text-destructive" : "text-foreground")}
        >
          {card.ageDays === null ? "بدون تاريخ مسجل" : `${card.ageDays} يوم في المرحلة`}
        </span>
        {card.threshold !== null ? (
          <span className="text-xs text-muted-foreground">حد التنبيه {card.threshold} يوم</span>
        ) : null}
      </div>

      <DuplicateWarning order={order} />

      {card.notice ? (
        <p
          className={cn(
            "rounded-md px-2.5 py-2 text-xs font-semibold",
            card.notice.tone === "danger" && "bg-destructive/10 text-destructive",
            card.notice.tone === "warn" && "bg-warning/25 text-warning-foreground",
            card.notice.tone === "muted" && "bg-muted text-muted-foreground",
          )}
        >
          {card.notice.text}
        </p>
      ) : null}

      {card.reason ? (
        <div className="grid gap-2 rounded-md border bg-background p-2.5">
          <ReasonLine reason={card.reason} />
          <div>
            <ResolveButton reasonId={card.reason.reasonId} />
          </div>
        </div>
      ) : null}

      {showPicker ? (
        choosing ? (
          <ReasonPicker
            order={order}
            settings={settings}
            onDone={() => setChoosing(false)}
            onCancel={() => setChoosing(false)}
          />
        ) : (
          <Button className="h-12 text-base font-bold" onClick={() => setChoosing(true)}>
            سجّل سبب التأخير
          </Button>
        )
      ) : null}

      {card.parts.length > 0 ? (
        <div className="border-t pt-2">
          <button
            type="button"
            aria-expanded={details}
            onClick={() => setDetails((v) => !v)}
            className="flex w-full items-center justify-between py-1 text-sm font-semibold text-muted-foreground"
          >
            ليه الترتيب ده؟
            <ChevronDown className={cn("size-4 transition-transform", details && "rotate-180")} />
          </button>
          {details ? <ScoreParts parts={card.parts} threshold={card.threshold ?? 0} /> : null}
        </div>
      ) : null}
    </li>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const tone =
    score >= 65
      ? "bg-destructive text-destructive-foreground"
      : score >= 40
        ? "bg-warning text-warning-foreground"
        : "bg-secondary text-secondary-foreground";
  return (
    <div className="shrink-0 text-center" title="درجة الأولوية من 100">
      <span
        className={cn(
          "inline-flex h-10 min-w-12 items-center justify-center rounded-md px-2 text-lg font-bold tabular-nums",
          tone,
        )}
      >
        {score}
      </span>
      <p className="mt-0.5 text-[10px] font-semibold text-muted-foreground">من 100</p>
    </div>
  );
}

function ScoreParts({ parts, threshold }: { parts: ScorePart[]; threshold: number }) {
  return (
    <ul className="grid gap-2 pt-2">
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
              style={{
                width: `${part.weight > 0 ? Math.min(100, (part.points / part.weight) * 100) : 0}%`,
              }}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{part.detail}</p>
        </li>
      ))}
      {threshold > 0 ? (
        <li className="text-xs text-muted-foreground">حد التنبيه لهذه المرحلة {threshold} يوم.</li>
      ) : null}
    </ul>
  );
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
  products: { value: string; label: string }[];
  branches: { value: string; label: string }[];
  regions: { value: string; label: string }[];
  orders: Order[];
  search: {
    product?: string | undefined;
    branch?: string | undefined;
    region?: string | undefined;
    color?: string | undefined;
  };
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
          <Filter
            label="المنتج"
            value={search.product}
            options={products}
            onChange={(v) => set("product", v)}
          />
          <Filter
            label="الفرع"
            value={search.branch}
            options={branches}
            onChange={(v) => set("branch", v)}
          />
          <Filter
            label="المنطقة"
            value={search.region}
            options={regions}
            onChange={(v) => set("region", v)}
          />
          <ColorFilter orders={orders} value={search.color} onChange={(v) => set("color", v)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
