import { ArrowRight, ChevronLeft, ChevronRight, Copy, ListChecks } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DuplicateWarning, Fact, Pill, ReasonLine, dims } from "@/components/order-bits";
import { ReasonPicker, ResolveButton } from "@/components/reason-picker";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import type { DelayReason, Order, Settings } from "@/lib/sheet-types";
import { cn } from "@/lib/utils";

export interface OrderEntry {
  /** Unique across all sections of the screen. */
  key: string;
  order: Order;
  region: string;
  ageDays: number | null;
  rank?: number;
  /** Priority score or alert age, shown in the row and in the details. */
  metric: ReactNode;
  /** Small status indicator next to the product. */
  status?: ReactNode;
  /** Why the order ranks or alerts as it does; details only. */
  extra?: ReactNode;
  /** The unresolved recorded reason, if any. */
  reason?: DelayReason | null;
  /** Whether a new delay reason may be recorded from the details. */
  canRecord: boolean;
}

export interface OrderSection {
  id: string;
  title: string;
  hint?: string;
  countTone?: "muted" | "danger" | "ok" | "dark";
  entries: OrderEntry[];
  /** Shown when the section has no entries; a section without it is hidden when empty. */
  empty?: { title: string; hint?: string };
}

const age = (days: number | null) => (days === null ? "العمر ؟" : `${days} يوم`);

/** Compact order list with the selected order's details beside it (desktop) or over it (phone). */
export function OrderMasterDetail({
  sections,
  settings,
  toolbar,
}: {
  sections: OrderSection[];
  settings: Settings;
  toolbar?: ReactNode;
}) {
  const flat = useMemo(() => sections.flatMap((s) => s.entries), [sections]);
  const [picked, setPicked] = useState<{ key: string; index: number } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);

  // When the picked order leaves the list (a reason was saved), stay at the same position.
  let index = picked ? flat.findIndex((e) => e.key === picked.key) : -1;
  if (index < 0) index = Math.min(picked?.index ?? 0, flat.length - 1);
  const current = flat[index];
  const showSheet = sheetOpen && current !== undefined;

  const go = (i: number) => {
    const entry = flat[i];
    if (!entry) return;
    setPicked({ key: entry.key, index: i });
    setChoosing(false);
  };

  useEffect(() => {
    if (!showSheet || !window.matchMedia("(max-width: 767px)").matches) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [showSheet]);

  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="grid min-w-0 gap-4">
        {toolbar ? (
          <div className="sticky top-[68px] z-30 -mx-3 -mt-4 bg-background px-3 pt-3 pb-2 md:top-[116px] md:mx-0 md:px-0">
            {toolbar}
          </div>
        ) : null}
        {sections.map((section) =>
          section.entries.length === 0 && !section.empty ? null : (
            <section key={section.id} className="grid gap-2" aria-label={section.title}>
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  {section.title} <Pill tone={section.countTone ?? "muted"}>{section.entries.length}</Pill>
                </h2>
                {section.hint ? <p className="text-sm text-muted-foreground">{section.hint}</p> : null}
              </div>
              {section.entries.length === 0 && section.empty ? (
                <EmptyState title={section.empty.title} {...(section.empty.hint ? { hint: section.empty.hint } : {})} />
              ) : (
                <ul className="divide-y overflow-hidden rounded-lg border bg-card">
                  {section.entries.map((entry) => {
                    const isCurrent = entry === current;
                    return (
                      <li key={entry.key}>
                        <button
                          type="button"
                          data-testid="order-row"
                          data-section={section.id}
                          aria-current={isCurrent ? "true" : undefined}
                          onClick={() => {
                            go(flat.indexOf(entry));
                            setSheetOpen(true);
                          }}
                          className={cn(
                            "grid min-h-14 w-full grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2 border-r-4 border-r-transparent px-2 py-2 text-right transition-colors hover:bg-muted",
                            isCurrent && "md:border-r-warning md:bg-accent",
                          )}
                        >
                          <span className="text-center text-xs font-bold text-muted-foreground tabular-nums">
                            {entry.rank ?? "·"}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold">{entry.order.productTab}</span>
                              {entry.order.duplicateCount > 1 ? (
                                <Copy className="size-3.5 shrink-0 text-warning-foreground" aria-label="مرجع مكرر" />
                              ) : null}
                              {entry.status ? <span className="shrink-0">{entry.status}</span> : null}
                            </span>
                            <span className="flex gap-1 text-xs text-muted-foreground">
                              <span className="truncate">{entry.order.branch || "—"}</span>
                              <span className="shrink-0">
                                · {entry.order.qty} باب · {age(entry.ageDays)}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0">{entry.metric}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ),
        )}
      </div>

      <aside
        data-testid="order-details"
        aria-label="تفاصيل الطلب"
        className={cn(
          showSheet ? "fixed inset-0 z-50 overflow-y-auto bg-background" : "hidden",
          "md:sticky md:inset-auto md:top-[128px] md:z-auto md:block md:max-h-[calc(100dvh-140px)] md:overflow-y-auto md:rounded-lg md:border md:bg-card",
        )}
      >
        {current ? (
          <>
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-2 py-2">
              <Button variant="ghost" className="h-11 gap-1 px-2 text-base font-semibold md:hidden" onClick={() => setSheetOpen(false)}>
                <ArrowRight className="size-5" />
                رجوع
              </Button>
              <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-muted-foreground tabular-nums md:text-right">
                {index + 1} من {flat.length}
              </p>
              <Button variant="outline" className="h-11 shrink-0 gap-1 px-3" disabled={index <= 0} onClick={() => go(index - 1)}>
                <ChevronRight className="size-4" />
                السابق
              </Button>
              <Button
                variant="outline"
                className="h-11 shrink-0 gap-1 px-3"
                disabled={index >= flat.length - 1}
                onClick={() => go(index + 1)}
              >
                التالي
                <ChevronLeft className="size-4" />
              </Button>
            </div>
            <Details
              key={current.key}
              entry={current}
              settings={settings}
              choosing={choosing}
              setChoosing={setChoosing}
            />
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-16 text-center text-muted-foreground">
            <ListChecks className="size-8" />
            <p className="text-sm">لا يوجد طلب لعرض تفاصيله.</p>
          </div>
        )}
      </aside>
    </div>
  );
}

function Details({
  entry,
  settings,
  choosing,
  setChoosing,
}: {
  entry: OrderEntry;
  settings: Settings;
  choosing: boolean;
  setChoosing: (value: boolean) => void;
}) {
  const { order } = entry;
  return (
    <div className="grid gap-3 p-3">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">
            {entry.rank ? <span className="text-muted-foreground">#{entry.rank} </span> : null}
            {order.productTab}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Pill tone="dark">{order.stage}</Pill>
            <Pill>{entry.ageDays === null ? "العمر غير معروف" : `${entry.ageDays} يوم في ${order.stage}`}</Pill>
            {entry.status}
          </div>
        </div>
        <div className="shrink-0">{entry.metric}</div>
      </header>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-md border bg-background p-2.5 sm:grid-cols-3">
        <Fact label="الفرع">{order.branch || "—"}</Fact>
        <Fact label="المنطقة">{entry.region}</Fact>
        <Fact label="الكمية">{order.qty} باب</Fact>
        <Fact label="المقاس">{dims(order)}</Fact>
        <Fact label="اللون">{order.color || "—"}</Fact>
        <Fact label="المنتج">{order.product || "—"}</Fact>
        <Fact label="المرجع">{order.reference || "—"}</Fact>
        <Fact label="أمر البيع">{order.saleOrder || "—"}</Fact>
        <Fact label="تاريخ البدء">{order.startDate ?? "—"}</Fact>
        <Fact label="تاريخ الإنتاج">{order.productionDate ?? "—"}</Fact>
      </dl>

      {entry.extra}

      {order.note || order.originNote ? (
        <div className="rounded-md bg-muted px-2.5 py-2 text-sm">
          {order.note ? (
            <p dir="auto">
              <span className="font-semibold">ملاحظة: </span>
              {order.note}
            </p>
          ) : null}
          {order.originNote ? (
            <p dir="auto" className="text-xs text-muted-foreground">
              <span className="font-semibold">ملاحظة المصدر: </span>
              {order.originNote}
            </p>
          ) : null}
        </div>
      ) : null}

      <DuplicateWarning order={order} />

      {entry.reason ? (
        <div className="grid gap-2">
          <p className="text-xs font-bold text-muted-foreground">السبب المسجل الحالي</p>
          <ReasonLine reason={entry.reason} />
          <ResolveButton reasonId={entry.reason.reasonId} />
        </div>
      ) : null}

      {entry.canRecord ? (
        choosing ? (
          <ReasonPicker order={order} settings={settings} onDone={() => setChoosing(false)} onCancel={() => setChoosing(false)} />
        ) : (
          <Button className="h-14 text-base font-bold" onClick={() => setChoosing(true)}>
            اختيار سبب التأخير
          </Button>
        )
      ) : null}
    </div>
  );
}
