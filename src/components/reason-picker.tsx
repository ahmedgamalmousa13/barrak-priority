import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { reasonAsksForDate, type Order, type ReasonOption, type Settings } from "@/lib/sheet-types";
import { resolveReason, saveReason } from "@/lib/sheets.functions";
import { snapshotQuery } from "@/lib/snapshot-query";

export const NAME_KEY = "supervisor-name";

/** Inline reason buttons: one tap saves. Material, colour and accessories reasons first offer a date. */
export function ReasonPicker({
  order,
  settings,
  onDone,
  onCancel,
}: {
  order: Order;
  settings: Settings;
  onDone: () => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveReason);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [dated, setDated] = useState<ReasonOption | null>(null);
  const [date, setDate] = useState("");

  useEffect(() => {
    setName(window.localStorage.getItem(NAME_KEY) ?? "");
  }, []);

  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: snapshotQuery.queryKey });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("تم حفظ السبب في Delay_Reasons");
      onDone();
    },
    onError: () => toast.error("تعذّر حفظ السبب. تحقق من الاتصال وحاول مرة أخرى."),
  });

  if (order.stage === "done") return null;
  const stage = order.stage;
  const options = stage === "holding" ? settings.holdingReasons : settings.proccingReasons;

  const submit = (option: ReasonOption, expected: string) => {
    window.localStorage.setItem(NAME_KEY, name.trim());
    mutation.mutate({
      data: {
        orderKey: order.orderKey,
        stage,
        reasonCode: option.code,
        note,
        recordedBy: name,
        expectedReadyDate: expected || null,
      },
    });
  };

  return (
    <section className="grid gap-3 rounded-md border-2 border-primary bg-background p-3" aria-label="اختيار سبب التأخير">
      <h3 className="text-base font-bold">سبب التأخير — {stage}</h3>
      {dated ? (
        <>
          <p className="rounded-md bg-muted px-3 py-2 text-sm font-semibold">{dated.label}</p>
          <div className="grid gap-1.5">
            <Label htmlFor="expected-date">تاريخ الجاهزية المتوقع (اختياري)</Label>
            <Input id="expected-date" type="date" className="h-12 text-base" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <Button size="lg" className="h-12 text-base" disabled={mutation.isPending} onClick={() => submit(dated, date)}>
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {date ? "حفظ مع التاريخ" : "حفظ بدون تاريخ"}
          </Button>
          <Button variant="outline" size="lg" className="h-12 text-base" disabled={mutation.isPending} onClick={() => setDated(null)}>
            رجوع للأسباب
          </Button>
        </>
      ) : (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="reason-note">ملاحظة (اختياري)</Label>
            <Textarea id="reason-note" rows={2} maxLength={500} className="text-base" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="reason-name">اسم المسجِّل (اختياري)</Label>
            <Input id="reason-name" maxLength={60} className="h-11 text-base" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <p className="text-sm font-semibold">اضغط على السبب للحفظ مباشرة</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {options.map((option) => (
              <Button
                key={option.code}
                variant="outline"
                disabled={mutation.isPending}
                className="h-auto min-h-14 justify-start whitespace-normal px-3 py-2 text-right text-base font-semibold"
                onClick={() => (reasonAsksForDate(option.code) ? setDated(option) : submit(option, ""))}
              >
                {option.label}
              </Button>
            ))}
          </div>
          {mutation.isPending ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> جارٍ الحفظ…
            </p>
          ) : null}
          <Button variant="ghost" className="h-11 text-sm" disabled={mutation.isPending} onClick={onCancel}>
            إلغاء
          </Button>
        </>
      )}
    </section>
  );
}

export function ResolveButton({ reasonId }: { reasonId: string }) {
  const queryClient = useQueryClient();
  const resolve = useServerFn(resolveReason);
  const mutation = useMutation({
    mutationFn: resolve,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: snapshotQuery.queryKey });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("تم تسجيل حل السبب");
    },
    onError: () => toast.error("تعذّر تسجيل الحل. حاول مرة أخرى."),
  });
  return (
    <Button
      variant="outline"
      className="h-11 gap-2 text-sm font-semibold"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate({ data: { reasonId } })}
    >
      {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
      تم حل السبب
    </Button>
  );
}
