import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { OrderEntry } from "@/components/order-master-detail";
import { NAME_KEY } from "@/components/reason-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { bulkReasonChoice } from "@/lib/selection";
import { reasonAsksForDate, type Settings } from "@/lib/sheet-types";
import { saveReasonBulk } from "@/lib/sheets.functions";
import { snapshotQuery } from "@/lib/snapshot-query";
import { cn } from "@/lib/utils";

/** One reason for all selected orders. Each order still gets its own row in Delay_Reasons. */
export function BulkReasonDialog({
  entries,
  settings,
  onClose,
  onSaved,
}: {
  entries: OrderEntry[];
  settings: Settings;
  onClose: () => void;
  /** Called with the order keys that were saved; the rest stay selected. */
  onSaved: (orderKeys: string[]) => void;
}) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveReasonBulk);
  const [code, setCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");

  useEffect(() => {
    setName(window.localStorage.getItem(NAME_KEY) ?? "");
  }, []);

  const doors = entries.reduce((sum, e) => sum + e.order.qty, 0);
  const holding = entries.filter((e) => e.order.stage === "holding").length;
  const proccing = entries.filter((e) => e.order.stage === "Proccing").length;
  const withReason = entries.filter((e) => e.reason).length;
  const choice = bulkReasonChoice(
    entries.map((e) => e.order.stage),
    settings,
  );
  const asksDate = code !== null && reasonAsksForDate(code);

  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: snapshotQuery.queryKey });
      onSaved(result.saved);
      if (result.failed.length === 0) {
        toast.success(`تم حفظ السبب لـ ${result.saved.length} طلب — صف مستقل لكل طلب في Delay_Reasons`);
      } else {
        toast.error(
          `نجح ${result.saved.length} وفشل ${result.failed.length}. ${result.message ?? ""} الطلبات التي فشلت بقيت محددة.`,
          { duration: 10_000 },
        );
      }
      onClose();
    },
    onError: () => toast.error(`فشل حفظ ${entries.length} طلب. تحقق من الاتصال وحاول مرة أخرى. التحديد باقٍ كما هو.`),
  });

  const submit = () => {
    if (code === null) return;
    window.localStorage.setItem(NAME_KEY, name.trim());
    mutation.mutate({
      data: {
        orderKeys: entries.map((e) => e.order.orderKey),
        reasonCode: code,
        note,
        recordedBy: name,
        expectedReadyDate: asksDate && date ? date : null,
      },
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (!open && !mutation.isPending ? onClose() : undefined)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-4 sm:p-6" dir="rtl">
        <DialogHeader className="pr-0 pl-8 text-right sm:text-right">
          <DialogTitle className="leading-snug">تسجيل سبب للمحدد</DialogTitle>
          <DialogDescription>
            {entries.length} طلب — مجموع {doors} باب
            {choice.mixed ? ` · holding ${holding} · Proccing ${proccing}` : ""}. يُحفظ صف مستقل لكل طلب.
          </DialogDescription>
        </DialogHeader>

        {withReason > 0 ? (
          <p className="flex items-start gap-2 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground" data-testid="bulk-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              {withReason} من المحدد له سبب مسجل لم يُحل. السبب الجديد يحل محله، والسبب السابق يُسجَّل كمحلول.
            </span>
          </p>
        ) : null}

        {choice.blocked ? (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-3 text-sm font-semibold text-destructive">
            المحدد يجمع طلبات holding و Proccing ولا يوجد سبب مشترك بين المرحلتين. حدّد طلبات من مرحلة واحدة ثم سجّل السبب.
          </p>
        ) : (
          <div className="grid gap-3">
            {choice.mixed ? (
              <p className="rounded-md bg-muted px-3 py-2 text-sm">
                المحدد يجمع holding و Proccing: تظهر الأسباب المشتركة بين المرحلتين فقط، ويُسجَّل لكل طلب بمرحلته. لأسباب أخرى حدّد مرحلة واحدة.
              </p>
            ) : null}
            <p className="text-sm font-semibold">اختر سبباً واحداً</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="السبب">
              {choice.options.map((option) => (
                <Button
                  key={option.code}
                  type="button"
                  role="radio"
                  aria-checked={code === option.code}
                  variant="outline"
                  disabled={mutation.isPending}
                  className={cn(
                    "h-auto min-h-12 justify-start gap-2 whitespace-normal border-2 px-3 py-2 text-right text-base font-semibold",
                    code === option.code && "border-primary bg-accent hover:bg-accent",
                  )}
                  onClick={() => setCode(option.code)}
                >
                  {code === option.code ? <Check className="size-5 shrink-0" /> : null}
                  {option.label}
                </Button>
              ))}
            </div>
            {asksDate ? (
              <div className="grid gap-1.5">
                <Label htmlFor="bulk-date">تاريخ الجاهزية المتوقع (اختياري)</Label>
                <Input id="bulk-date" type="date" className="h-12 text-base" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="bulk-note">ملاحظة (اختياري)</Label>
              <Textarea id="bulk-note" rows={2} maxLength={500} className="text-base" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bulk-name">اسم المسجِّل (اختياري)</Label>
              <Input id="bulk-name" maxLength={60} className="h-11 text-base" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <Button size="lg" className="h-14 text-base font-bold" disabled={code === null || mutation.isPending} onClick={submit}>
              {mutation.isPending ? <Loader2 className="size-5 animate-spin" /> : null}
              حفظ السبب لـ {entries.length} طلب
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
