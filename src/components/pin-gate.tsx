import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BRAND_AR, BRAND_EN, BrandMark } from "@/components/brand";
import { InstallApp } from "@/components/install-app";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidPin, type PinResult } from "@/lib/pin";
import { changePinFn, lockDeviceFn, setupPinFn, unlockPinFn } from "@/lib/pin.functions";
import { snapshotQuery } from "@/lib/snapshot-query";

const FORMAT_ERROR = "الرقم السري من 4 إلى 6 أرقام.";
const MISMATCH_ERROR = "الرقمان غير متطابقين.";
const NETWORK_ERROR = "تعذّر الاتصال. حاول مرة أخرى.";

function PinField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        inputMode="numeric"
        dir="ltr"
        maxLength={6}
        autoComplete={autoComplete}
        autoFocus={autoFocus ?? false}
        className="h-14 text-center text-2xl tracking-[0.4em]"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
    </div>
  );
}

/** Shown instead of the app until this device is unlocked. Sets the PIN on first run. */
export function PinGate({ configured }: { configured: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setup = useServerFn(setupPinFn);
  const unlock = useServerFn(unlockPinFn);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (): Promise<PinResult> => (configured ? unlock({ data: { pin } }) : setup({ data: { pin } })),
    onSuccess: async (result) => {
      setPin("");
      setConfirm("");
      if (!result.ok) {
        setError(result.message);
        if (!configured) await router.invalidate();
        return;
      }
      queryClient.removeQueries({ queryKey: snapshotQuery.queryKey });
      await router.invalidate();
    },
    onError: () => setError(NETWORK_ERROR),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isValidPin(pin)) return setError(FORMAT_ERROR);
    if (!configured && pin !== confirm) return setError(MISMATCH_ERROR);
    setError(null);
    mutation.mutate();
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 py-8">
      <form onSubmit={submit} className="grid w-full max-w-sm gap-4 rounded-lg border bg-card p-5 shadow-sm">
        <div className="hazard-stripe -mx-5 -mt-5 h-1.5 rounded-t-lg" />
        <div className="grid justify-items-center gap-2 text-center">
          <BrandMark className="size-16" />
          <div>
            <p className="text-lg font-bold text-primary">{BRAND_AR}</p>
            <p className="text-xs font-semibold tracking-wide text-muted-foreground" dir="ltr">
              {BRAND_EN}
            </p>
          </div>
          <p className="text-sm font-semibold text-muted-foreground">أولويات الإنتاج وأسباب التأخير</p>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            {configured ? <Lock className="size-5 text-primary" /> : <ShieldCheck className="size-5 text-primary" />}
            {configured ? "أدخل الرقم السري" : "تعيين الرقم السري"}</h1>
          <p className="text-sm text-muted-foreground">
            {configured
              ? "يبقى هذا الجهاز مفتوحاً 30 يوماً بعد الإدخال الصحيح."
              : "اختر رقماً سرياً من 4 إلى 6 أرقام. سيُطلب على كل جهاز جديد."}
          </p>
        </div>
        <PinField
          id="pin"
          label="الرقم السري"
          value={pin}
          onChange={setPin}
          autoComplete={configured ? "current-password" : "new-password"}
          autoFocus
        />
        {configured ? null : (
          <PinField id="pin-confirm" label="تأكيد الرقم السري" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        )}
        {error ? (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="h-14 text-base font-bold" disabled={mutation.isPending}>
          {mutation.isPending ? <Loader2 className="size-5 animate-spin" /> : null}
          {configured ? "دخول" : "حفظ الرقم السري"}
        </Button>
      </form>
      <InstallApp className="w-full max-w-sm bg-card" />
    </div>
  );
}

const ICON_BUTTON =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-primary-foreground/10 transition-colors hover:bg-primary-foreground/20 disabled:opacity-60";

/** Header buttons: lock this device, and change the PIN (needs the current one). */
export function PinControls() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const lock = useServerFn(lockDeviceFn);
  const change = useServerFn(changePinFn);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setCurrent("");
    setNext("");
    setConfirm("");
    setError(null);
  };

  const lockMutation = useMutation({
    mutationFn: () => lock(),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: snapshotQuery.queryKey });
      await router.invalidate();
    },
    onError: () => toast.error(NETWORK_ERROR),
  });

  const changeMutation = useMutation({
    mutationFn: () => change({ data: { currentPin: current, nextPin: next } }),
    onSuccess: (result) => {
      if (!result.ok) {
        setError(result.message);
        setCurrent("");
        return;
      }
      toast.success("تم تغيير الرقم السري. الأجهزة الأخرى ستطلب الرقم الجديد.");
      close();
    },
    onError: () => setError(NETWORK_ERROR),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isValidPin(current) || !isValidPin(next)) return setError(FORMAT_ERROR);
    if (next !== confirm) return setError(MISMATCH_ERROR);
    setError(null);
    changeMutation.mutate();
  };

  return (
    <>
      <button type="button" className={ICON_BUTTON} aria-label="تغيير الرقم السري" title="تغيير الرقم السري" onClick={() => setOpen(true)}>
        <KeyRound className="size-4" />
      </button>
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label="قفل التطبيق"
        title="قفل التطبيق"
        disabled={lockMutation.isPending}
        onClick={() => lockMutation.mutate()}
      >
        <Lock className="size-4" />
      </button>
      <Dialog open={open} onOpenChange={(value) => (!value && !changeMutation.isPending ? close() : undefined)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto p-4 sm:p-6" dir="rtl">
          <DialogHeader className="pr-0 pl-8 text-right sm:text-right">
            <DialogTitle>تغيير الرقم السري</DialogTitle>
            <DialogDescription>أدخل الرقم الحالي ثم الرقم الجديد (4 إلى 6 أرقام).</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <PinField id="pin-current" label="الرقم السري الحالي" value={current} onChange={setCurrent} autoComplete="current-password" />
            <PinField id="pin-next" label="الرقم السري الجديد" value={next} onChange={setNext} autoComplete="new-password" />
            <PinField id="pin-next-confirm" label="تأكيد الرقم الجديد" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            {error ? (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive">
                {error}
              </p>
            ) : null}
            <Button type="submit" size="lg" className="h-12 text-base" disabled={changeMutation.isPending}>
              {changeMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              حفظ الرقم الجديد
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
