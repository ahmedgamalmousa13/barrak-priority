import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Inbox, Loader2, PlugZap } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Snapshot } from "@/lib/sheet-types";
import { snapshotQuery } from "@/lib/snapshot-query";

export function LoadingState() {
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-muted-foreground" role="status">
      <Loader2 className="size-8 animate-spin" />
      <p className="text-base">جارٍ قراءة البيانات من الشيت…</p>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed bg-card px-4 py-10 text-center">
      <Inbox className="size-8 text-muted-foreground" />
      <p className="text-base font-semibold">{title}</p>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Problem({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  const queryClient = useQueryClient();
  return (
    <div className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-lg border bg-card p-6 text-center">
      {icon}
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      <Button
        size="lg"
        className="mt-2 h-12 w-full text-base"
        onClick={() => queryClient.invalidateQueries({ queryKey: snapshotQuery.queryKey })}
      >
        إعادة المحاولة
      </Button>
    </div>
  );
}

/** Renders a page only when the sheet was read; otherwise the connection or error state. */
export function DataGate({ children }: { children: (snapshot: Snapshot) => ReactNode }) {
  const { data } = useSuspenseQuery(snapshotQuery);
  if (data.status === "locked") return null;
  if (data.status === "connection") {
    return (
      <Problem
        icon={<PlugZap className="size-10 text-warning-foreground" />}
        title="يلزم ربط Google Sheets"
        body={`${data.message} لن تُعرض أي طلبات حتى يكتمل الربط — لا توجد بيانات تجريبية في هذا التطبيق.`}
      />
    );
  }
  if (data.status === "error") {
    return (
      <Problem
        icon={<AlertTriangle className="size-10 text-destructive" />}
        title="تعذّر تحميل البيانات"
        body={data.message}
      />
    );
  }
  if (data.snapshot.orders.length === 0) {
    return (
      <EmptyState
        title="لا توجد طلبات مفتوحة في Orders_Mirror"
        hint="ستظهر الطلبات هنا بعد المزامنة القادمة."
      />
    );
  }
  return <>{children(data.snapshot)}</>;
}
