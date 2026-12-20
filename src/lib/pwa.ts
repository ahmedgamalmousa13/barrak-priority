// The only place the service worker is registered. It never runs in dev, in an embedded
// preview or on Lovable preview addresses, and `?sw=off` removes it.
const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const LOVABLE_SUFFIXES = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];
const PREVIEW_DOMAINS = ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"];
const DEV_LABEL = "project--dc1ef1c1-b340-47b3-8d6a-1b410d737454-dev";
const SW_PATH = "/sw.js";

export function isPreviewHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  if (LOVABLE_SUFFIXES.some((suffix) => host.endsWith(suffix)) && (PREVIEW_LABEL.test(label) || label === DEV_LABEL)) {
    return true;
  }
  return PREVIEW_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export async function registerServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const refused =
    !import.meta.env.PROD ||
    window.self !== window.top ||
    isPreviewHost(window.location.hostname) ||
    new URLSearchParams(window.location.search).get("sw") === "off";
  try {
    if (refused) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((r) => (r.active ?? r.waiting ?? r.installing)?.scriptURL.endsWith(SW_PATH))
          .map((r) => r.unregister()),
      );
      return;
    }
    await navigator.serviceWorker.register(SW_PATH);
  } catch {
    // Installing still works without the worker.
  }
}
