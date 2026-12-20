<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- The Google Sheet is the only store for operations data, reached server-side through the Lovable connector gateway in `src/lib/sheets.server.ts`; all writes go through that file and only to the `Delay_Reasons` tab. Why: the production system owns order stages.
- The PIN gate lives in `src/lib/pin.server.ts`: the salted hash is in the Lovable Cloud table `pin_settings` (service role only, no policies), the unlocked device is an encrypted cookie, and attempts are counted in the database. Every server function that touches the sheet calls `isUnlocked()` first. Why: the app has no accounts, so the server check is the only protection.
- Installable app: `public/manifest.webmanifest` plus a `vite-plugin-pwa` (generateSW) worker registered only from `src/lib/pwa.ts`, never in dev or previews; it precaches the app's own script and style files only and never caches pages or responses. Why: cached pages would show sheet data on a locked device.
- Scoring, alert, loading and dashboard rules are pure functions in `src/lib/priority.ts`, tested in `src/test/priority.test.ts`; screens only render their output. Why: the rules must be checkable without the sheet.
