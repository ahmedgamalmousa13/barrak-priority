import { cn } from "@/lib/utils";

export const BRAND_AR = "البراك لأبواب الكراجات";
export const BRAND_EN = "Al Barrak Garage Doors";

/** Al Barrak "B" mark. `inverted` is for use on the blue header. */
export function BrandMark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" role="img" aria-label={BRAND_EN} className={cn("shrink-0", className)}>
      <rect width="512" height="512" rx="112" fill={inverted ? "var(--primary-foreground)" : "var(--primary)"} />
      <path
        fill={inverted ? "var(--primary)" : "var(--primary-foreground)"}
        fillRule="evenodd"
        d="M150 112H282A72 72 0 0 1 282 256H150ZM150 256H296A72 72 0 0 1 296 400H150ZM206 164H281A27 27 0 0 1 281 218H206ZM206 270H293A39 39 0 0 1 293 348H206Z"
      />
    </svg>
  );
}
