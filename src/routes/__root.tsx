import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AppShell } from "../components/app-shell";
import { PinGate } from "../components/pin-gate";
import { Toaster } from "../components/ui/sonner";
import type { PinStatus } from "../lib/pin";
import { getPinStatus } from "../lib/pin.functions";
import { snapshotQuery } from "../lib/snapshot-query";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { registerServiceWorker } from "../lib/pwa";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">الصفحة غير موجودة</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          هذه الصفحة غير موجودة أو تم نقلها.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            الرئيسية
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          تعذّر تحميل الصفحة
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          حدث خطأ غير متوقع. أعد المحاولة أو ارجع إلى الرئيسية.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            إعادة المحاولة
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            الرئيسية
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "أولويات الإنتاج وأسباب التأخير" },
      {
        name: "description",
        content: "متابعة أولويات الإنتاج في المصنع، تنبيهات التأخير وأسبابها، والأبواب الجاهزة بانتظار التحميل.",
      },
      { property: "og:title", content: "أولويات الإنتاج وأسباب التأخير" },
      {
        property: "og:description",
        content: "متابعة أولويات الإنتاج في المصنع، تنبيهات التأخير وأسبابها، والأبواب الجاهزة بانتظار التحميل.",
      },
      { property: "og:type", content: "website" },
      { name: "theme-color", content: "#033470" },
      { name: "application-name", content: "أولويات الإنتاج" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "أولويات الإنتاج" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  // The PIN is checked first; the sheet is read only for an unlocked device, once on the server,
  // and its result travels to the browser with the page.
  loader: async ({ context }) => {
    const pin = await getPinStatus();
    const snapshot = pin.unlocked ? await context.queryClient.ensureQueryData(snapshotQuery) : null;
    return { pin, snapshot };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const { pin, snapshot } = Route.useLoaderData();
  useEffect(() => {
    void registerServiceWorker();
  }, []);
  // Seed the browser's cache from the server read, so the first paint matches the server's.
  if (snapshot && queryClient.getQueryData(snapshotQuery.queryKey) === undefined) {
    queryClient.setQueryData(snapshotQuery.queryKey, snapshot);
  }

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Gate pin={pin} />
      <Toaster position="top-center" dir="rtl" richColors />
    </QueryClientProvider>
  );
}

/** Shows the PIN screen until this device is unlocked, and again if its session ends. */
function Gate({ pin }: { pin: PinStatus }) {
  const { data } = useQuery({ ...snapshotQuery, enabled: pin.unlocked });
  if (!pin.unlocked || data?.status === "locked") return <PinGate configured={pin.configured} />;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
