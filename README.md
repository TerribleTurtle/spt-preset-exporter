# SPT Preset Exporter

100% browser-local web tool for Single Player Tarkov (SPT 3.11 / 4.x / 5.0) modders: drop your profile JSON, pick weapon builds, inspect attachments, and export ready-to-use `ItemPresets` + Locale JSON or Trader Assort (`CustomAssortSchemes` / raw `assort.json`).

Live URL: [https://spt-presets.terribleturtles.dev](https://spt-presets.terribleturtles.dev)

## What it does

- **Reads & merges SPT profile and build JSON locally:** supports standard SPT 3.11 / 4.x / 5.0 profiles (`userbuilds.weaponBuilds` plus PMC stash, containers, hideout weapon stands, and equipped weapon slots), legacy lowercase `weaponbuilds`, single weapon build exports, existing `ItemPresets` dictionaries (preserving their preset `_id`s on import/merge), and multi-file **Add / Merge** sessions.
- **Mints collision-free 24-hex MongoIds:** generates fresh preset and item IDs with automatic `parentId` chain remapping, guarantees the root weapon is `_items[0]`, and lets you edit any preset `_id` or regenerate IDs on demand.
- **Cleans stash/profile fields & loaded ammo:** strips `location`, `upd` metadata (`Repairable`, `SpawnedInSession`, grid coordinates), and loaded ammo (`patron_in_weapon*`, `cartridges`, `camora_*`) by default, with per-build toggles to keep ammo or preserve `FireMode` and `Foldable`.
- **Guards against `PresetHelper` crashes:** omits `_encyclopedia` by default and shows a crash warning plus same-weapon duplicate detection whenever `_encyclopedia` is toggled on.
- **Exports presets, locales, and trader assorts:** live preview, Copy, and Download `.json` for `db/CustomWeaponPresets/*.json` (`globalTable.ItemPresets`), `db/CustomLocales/en.json`, `db/CustomAssortSchemes/*.json` (wrapped by trader alias or custom 24-hex trader ID), and raw `assort.json` with bulk defaults plus per-weapon currency/price/loyalty/stock/buy-limit overrides.
- **Offline part names, slot labels & mod dependencies:** bundles static build-time `_tpl -> shortName` and vanilla firearm `_tpl` ID files (plain IDs and short name strings only; zero game icons, textures, models, or lore), maps internal slot IDs to readable labels in the attachment tree, lists copyable non-vanilla mod `_tpl` dependencies, and lets you load a local mod `en.json` in memory for custom part names.

## Privacy

Everything runs locally in your browser. Your SPT profile file is never uploaded to any server, and the deployed site sets `connect-src 'none'` in `public/_headers` to enforce zero outbound runtime network requests.

## Development

```powershell
npm install
npm run dev
```

### Verification

```powershell
npm run typecheck && npm run lint && npm test -- --run && npm run build
```

### Refreshing offline item names & weapon templates

Refresh `src/data/itemNames.json` and `src/data/weaponTemplates.json` from Tarkov.dev's public static JSON endpoints (`https://json.tarkov.dev/regular/items_en` for `<24-hex-id> ShortName` entries and `https://json.tarkov.dev/regular/items` for plain 24-hex firearm template IDs only):

```powershell
npm run sync:names
```

GitHub Actions (`.github/workflows/sync-item-names.yml`) also runs this on the 1st of each month (or manually via **Run workflow**) and opens a Pull Request only when `src/data/itemNames.json` changes.

## Deploying to Cloudflare Workers Static Assets

This repo deploys as a pure static site using Cloudflare Workers Static Assets (`wrangler.jsonc` + `public/_headers`, with zero Worker runtime code):

```powershell
npm run build
npx wrangler deploy --dry-run
npx wrangler deploy
```

GitHub Actions (`.github/workflows/ci.yml` and `.github/workflows/deploy.yml`) runs typecheck, lint, tests, audit, build, and CSP asset checks on every push/PR, and deploys automatically on `main` when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets are set.

## Roadmap

Planned work is tracked in [BACKLOG.md](BACKLOG.md) — next up are standalone `weaponBuilds` export, quest reward snippets, editable filenames, and one-click WTT `.zip` bundles.

## How this is built

AI writes the code; I handle the design, testing, and maintenance.
