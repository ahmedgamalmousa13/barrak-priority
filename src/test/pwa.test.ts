import { describe, expect, it } from "vitest";
import { isPreviewHost } from "@/lib/pwa";

describe("service worker host rule", () => {
  it("refuses Lovable preview addresses", () => {
    expect(isPreviewHost("id-preview--dc1ef1c1-b340-47b3-8d6a-1b410d737454.lovable.app")).toBe(true);
    expect(isPreviewHost("preview-12--my-app.lovable.app")).toBe(true);
    expect(isPreviewHost("abc.lovableproject.com")).toBe(true);
  });

  it("allows the published app and custom domains", () => {
    expect(isPreviewHost("barrak-priorities.lovable.app")).toBe(false);
    expect(isPreviewHost("preview-v2--shop.example.com")).toBe(false);
    expect(isPreviewHost("ops.albarrak.com")).toBe(false);
  });
});
