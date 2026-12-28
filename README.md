# Barrak Priority

Build version 1 of an Arabic RTL, mobile-first factory operations web app called "أولويات الإنتاج وأسباب التأخير".

DATA SOURCE (critical):
- Read/write ONLY this external Google Sheet: spreadsheet ID 1-EbUgqigKV5iDe1apmaC-uzvCbtBqgF-8cdlgRxYMMM
- Tabs: Orders_Mirror, Delay_Reasons, Settings, Branch_Region, Region_Ready_Qty, Sync_Log.
- NEVER read or write the original production sheet. The app must never change holding to Proccing or mark Done; those stay in the existing system.
- Use the Google Sheets connector available in this workspace. If connector authorization is required inside Lovable, build the full UI/logic and clearly show a connection-needed state instead of fake data. Do not invent orders.

Orders_Mirror columns include: order_key, product_tab, stage, branch_salesperson, sale_order, reference, product, qty, width_cm, height_cm, color_ral, start_date, production_date, production_situation, done_situation, done_date, loading_situation, loading_date, note, origin_note, source_row, synced_at, duplicate_reference_count, duplicate_meaning.
Delay_Reasons columns: reason_id, order_key, product_tab, stage, reason_code, reason_label_ar, note, recorded_by, recorded_at, reason_status, expected_ready_date, resolved_at.
Settings contains per-product holding/proccing alert thresholds, reason lists/effects, priority weights and vehicle parameters. Branch_Region maps branch to region and route_order. Region_Ready_Qty has ready doors awaiting loading by region.

FOUR SCREENS:
1) أولويات اليوم — holding orders ranked by priority score 0-100 with visible score breakdown/reasons, filters by product, branch and region, search by reference/sale order. Each card: product, branch, region, qty, dimensions, colour, reference, sale order, holding age in days, duplicate warning if any.
2) تنبيهات التأخير — holding and Proccing orders older than Settings threshold for their product, separated by stage. One-tap reason buttons, optional note, save to Delay_Reasons. For material/colour/accessories reasons ask optional expected_ready_date. Saved reason removes alert until expected date or resolution; provide resolve action.
3) بانتظار التحميل — Done awaiting loading grouped by region then branch, ready qty, oldest waiting age, truck capacity 25 / trailer 70 progress.
4) لوحة المتابعة — counts by stage, oldest orders, delay reasons last 7/30 days by stage/product/branch, likely-rework count clearly labelled unconfirmed until supervisor confirms.

PRIORITY LOGIC:
- Weights from Settings, defaults: holding age vs product threshold 35, regional ready qty/truck urgency 30, grouping similar product+colour+dimensions 15, branch priority 10, load contribution qty 10.
- Recorded active holding reason is a gate: material not ready / colour unavailable / accessories not ready excludes order from priority competition into a separate "بانتظار الخامات" section until expected_ready_date arrives or reason resolved.
- Waiting-for-regional-load reason boosts as Region_Ready_Qty grows toward truck capacity 25 and oldest ready wait approaches 10 days.
- Supervisor can postpone a high-priority order only by recording a holding reason.

REASONS:
Holding: الخامة غير جاهزة، اللون غير متوفر، الإكسسوارات غير جاهزة، بانتظار اكتمال حمولة المنطقة، أولوية أقل من طلبات أخرى، طاقة الخط ممتلئة، بيانات الطلب غير مكتملة، توقف من العميل/الفرع، سبب آخر.
Proccing (keep this exact spelling): عطل ماكينة، نقص عمالة، نقص خامة أثناء التنفيذ، تعديل مواصفة الباب، إعادة عمل/جودة مؤكدة من المشرف، بانتظار الدهان، بانتظار إكسسوارات، حمل زائد على الخط، سبب آخر.

DUPLICATE REFERENCE RULE:
duplicate_meaning is only a probability: qty-1 repeated rows = likely rework; differing larger quantities = likely planned split across days. Never count rework in reports unless supervisor selects إعادة عمل/جودة مؤكدة من المشرف.

UX:
Arabic RTL, large touch targets, fast one-tap recording, clear empty/error/loading states, last sync time from Sync_Log, refresh button. No login screen in v1 unless platform requires it. Clean industrial design, works well on phone and desktop.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://barrak-priority.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/dc1ef1c1-b340-47b3-8d6a-1b410d737454).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
