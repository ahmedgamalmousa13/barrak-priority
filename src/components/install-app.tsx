import { Download, Share, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const HIDE_KEY = "install-hint-hidden";
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const setDeferred = (event: InstallPromptEvent | null) => {
  deferred = event;
  listeners.forEach((notify) => notify());
};

// The browser may offer installation before the screen is ready, so keep the offer from the start.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    setDeferred(event as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => setDeferred(null));
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

/** «تثبيت التطبيق»: a button when the browser offers installation, a hint on iPhone Safari. */
export function InstallApp({ className }: { className?: string }) {
  const prompt = useSyncExternalStore(
    subscribe,
    () => deferred,
    () => null,
  );
  const [iosHint, setIosHint] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const nav = window.navigator as Navigator & { standalone?: boolean };
    const ios = /iphone|ipad|ipod/i.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
    const installed = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
    setIosHint(ios && !installed);
    setHidden(window.localStorage.getItem(HIDE_KEY) === "1");
  }, []);

  if (prompt === null && (!iosHint || hidden)) return null;

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    setDeferred(null);
  };

  return (
    <div
      data-testid="install-app"
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-primary/25 bg-accent px-3 py-2 text-accent-foreground",
        className,
      )}
    >
      {prompt ? (
        <>
          <p className="min-w-0 text-sm font-medium">ثبّت التطبيق على هذا الجهاز وافتحه من أيقونته مباشرة.</p>
          <Button type="button" className="h-11 shrink-0 font-bold" onClick={install}>
            <Download className="size-4" />
            تثبيت التطبيق
          </Button>
        </>
      ) : (
        <>
          <p className="min-w-0 text-sm font-medium">
            <span className="font-bold">تثبيت التطبيق على الآيفون:</span> افتح الصفحة في Safari، اضغط زر المشاركة{" "}
            <Share className="inline size-4 align-text-bottom" aria-hidden /> ثم «إضافة إلى الشاشة الرئيسية».
          </p>
          <button
            type="button"
            aria-label="إخفاء"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-primary/10"
            onClick={() => {
              window.localStorage.setItem(HIDE_KEY, "1");
              setHidden(true);
            }}
          >
            <X className="size-4" />
          </button>
        </>
      )}
    </div>
  );
}
