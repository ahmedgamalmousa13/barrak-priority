import { createFileRoute } from "@tanstack/react-router";
import { PauseCircle, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { DuplicateWarning, OrderFacts, Pill, ReasonLine } from "@/components/order-bits";
import { ReasonDialog, ResolveButton } from "@/components/reason-dialog";
import { DataGate, EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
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
  const [target, setTarget] = useState<Order | null>(null);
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

  const ranked = model.ranked.filter(keep);
  const waiting = model.waitingMaterials.filter(keep);
  const postponed = model.postponed.filter(keep);
  const set = (key: "product" | "branch" | "region" | "q", value: string) =>
    navigate({
      to: ".",
      replace: true,
      search: (prev) => ({ ...prev, [key]: value && value !== ALL ? value : undefined }),
    });

  return (
    <div className="grid gap-4">
      <section className="grid gap-2 rounded-lg border bg-card p-3" aria-label="التصفية">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="بحث بالمرجع أو أمر البيع"
            placeholder="بحث بالمرجع أو أمر البيع"
            className="h-12 pr-9 text-base"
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

      <section className="grid gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          ترتيب الأولوية <Pill tone="dark">{ranked.length}</Pill>
        </h2>
        {ranked.length === 0 ? (
          <EmptyState
            title="لا توجد طلبات holding مطابقة"
            hint={model.ranked.length ? "غيّر التصفية أو البحث." : "لا توجد طلبات في المنافسة على الأولوية الآن."}
          />
        ) : (
          ranked.map((item, i) => (
            <RankedCard key={item.order.orderKey} item={item} rank={i + 1} onPostpone={() => setTarget(item.order)} />
          ))
        )}
      </section>

      {waiting.length > 0 ? (
        <HeldSection
          title="بانتظار الخامات"
          hint="خارج المنافسة حتى يحل تاريخ الجاهزية المتوقع أو يُحل السبب."
          items={waiting}
        />
      ) : null}
      {postponed.length > 0 ? (
        <HeldSection title="مؤجلة بسبب مسجل" hint="أجّلها المشرف بتسجيل سبب. تعود للترتيب عند حل السبب." items={postponed} />
      ) : null}

      <ReasonDialog order={target} settings={snapshot.settings} onClose={() => setTarget(null)} />
    </div>
  );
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

function RankedCard({ item, rank, onPostpone }: { item: RankedOrder; rank: number; onPostpone: () => void }) {
  const { order, score } = item;
  const tone = score >= 65 ? "bg-destructive text-destructive-foreground" : score >= 40 ? "bg-warning text-warning-foreground" : "bg-secondary text-secondary-foreground";
  const over = item.ageDays !== null && item.ageDays > item.threshold;
  return (
    <article className="grid gap-3 rounded-lg border bg-card p-3 shadow-xs" data-testid="priority-card">
      <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <div className={cn("flex size-16 shrink-0 flex-col items-center justify-center rounded-md", tone)}>
          <span className="text-2xl font-bold leading-none tabular-nums" data-testid="score">
            {score}
          </span>
          <span className="text-[10px] font-semibold">من 100</span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-bold">
            <span className="text-muted-foreground">#{rank}</span> {order.productTab}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Pill tone={over ? "danger" : "muted"}>
              {item.ageDays === null ? "العمر غير معروف" : `${item.ageDays} يوم في holding`}
            </Pill>
            {item.boostReason ? <Pill tone="warn">بانتظار حمولة المنطقة</Pill> : null}
          </div>
        </div>
      </header>

      <OrderFacts order={order} region={item.region} />
      <DuplicateWarning order={order} />
      {item.expiredReason ? (
        <div>
          <p className="mb-1 text-xs font-semibold text-destructive">حلّ تاريخ الجاهزية المتوقع — عاد الطلب للترتيب</p>
          <ReasonLine reason={item.expiredReason} />
        </div>
      ) : null}

      <div className="rounded-md border bg-background p-2.5">
        <p className="mb-2 text-xs font-bold text-muted-foreground">تفصيل الدرجة</p>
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

      <Button variant="outline" className="h-12 gap-2 text-base font-semibold" onClick={onPostpone}>
        <PauseCircle className="size-5" />
        تأجيل بتسجيل سبب
      </Button>
    </article>
  );
}

function HeldSection({ title, hint, items }: { title: string; hint: string; items: HeldOrder[] }) {
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold">
          {title} <Pill>{items.length}</Pill>
        </h2>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      {items.map((item) => (
        <article key={item.order.orderKey} className="grid gap-3 rounded-lg border border-dashed bg-card p-3" data-testid="held-card">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-bold">{item.order.productTab}</p>
            <Pill>{item.ageDays === null ? "العمر غير معروف" : `${item.ageDays} يوم في holding`}</Pill>
          </div>
          <OrderFacts order={item.order} region={item.region} />
          <DuplicateWarning order={item.order} />
          <ReasonLine reason={item.reason} />
          <ResolveButton reasonId={item.reason.reasonId} />
        </article>
      ))}
    </section>
  );
}
