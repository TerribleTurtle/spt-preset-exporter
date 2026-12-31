# SPT Preset Exporter

100% browser-local web tool for Single Player Tarkov (SPT 3.11 / 4.x / 5.0) modders: drop your profile JSON, pick weapon builds, inspect attachments, and export ready-to-use `ItemPresets` + Locale JSON, Trader Assort (`CustomAssortSchemes` / raw `assort.json`), Quest Reward snippets (`Started` / `Success`), standalone `weaponBuilds` JSON, or one-click WTT `.zip` bundles.

Live URL: [https://spt-presets.terribleturtles.dev](https://spt-presets.terribleturtles.dev)

More on [terribleturtles.dev](https://terribleturtles.dev) · Optional tips on [Ko-fi](https://ko-fi.com/terribleturtles)

## What it does

- **Reads & merges SPT profile and build JSON locally:** supports standard SPT 3.11 / 4.x / 5.0 profiles (`userbuilds.weaponBuilds` plus PMC stash, containers, hideout weapon stands, and equipped weapon slots), legacy lowercase `weaponbuilds`, single weapon build exports, existing `ItemPresets` dictionaries (preserving their preset `_id`s on import/merge), and multi-file **Add / Merge** sessions.
- **Mints collision-free 24-hex MongoIds:** generates fresh preset and item IDs with automatic `parentId` chain remapping, guarantees the root weapon is `_items[0]`, and lets you edit any preset `_id` or regenerate IDs on demand.
- **Cleans stash/profile fields & loaded ammo:** strips `location`, `upd` metadata (`Repairable`, `SpawnedInSession`, grid coordinates), and loaded ammo (`patron_in_weapon*`, `cartridges`, `camora_*`) by default, with per-build toggles to keep ammo or preserve `FireMode` and `Foldable`.
- **Guards against `PresetHelper` crashes:** omits `_encyclopedia` by default and shows a crash warning plus same-weapon duplicate detection whenever `_encyclopedia` is toggled on.
- **Exports presets, locales, trader assorts, quest rewards, standalone builds & WTT `.zip` bundles:** live preview, Copy, editable filename, and Download `.json` for `db/CustomWeaponPresets/*.json` (`globalTable.ItemPresets`), `db/CustomLocales/en.json`, `db/CustomAssortSchemes/*.json` (wrapped by trader alias or custom 24-hex trader ID), raw `assort.json` (with default pricing plus per-weapon currency/price/loyalty/stock/buy-limit overrides), Quest Reward snippets (`Started` / `Success` with `target === items[0]._id`, `StackObjectsCount: 1`, toggleable `findInRaid`, and configurable starting `index`), and standalone `{ Id, Name, Root, Items }` `weaponBuilds` JSON (without obsolete `"type": "weapon"`). WTT formats also offer a zero-dependency browser `.zip` bundle packaging exact `db/` paths.
- **Streamlined 3-step workbench & mobile switcher:** Top-level **Export as** format selector, **More** popover for merge/paste/locale/ID tools, accessible 3-section mobile navigation (`Builds`, `Customize`, `Export`) with error indicators, and clear footer links.
- **Offline part names, slot labels & multi-format mod ID overlays:** bundles static build-time `_tpl -> shortName` and vanilla firearm `_tpl` ID files (plain IDs and short name strings only; zero game icons, textures, models, or lore), maps internal slot IDs to readable labels in the attachment tree, lists copyable non-vanilla mod `_tpl` dependencies, and lets you load one or more local `en.json(c)`, `.sptids*` (v1 or legacy), or WTT `CustomItems` files cumulatively in memory to name custom parts and detect stripped custom stash weapons.

## Companion SPT tools

- **[SPT ID Lens](https://github.com/TerribleTurtle/spt-id-lens):** Offline VS Code extension that adds inline item names and hover stats to exported preset/assort JSON, and exports portable `.sptids.jsonc` files from installed `user/mods/` that you can load right here.
- **[SPT Data Diff](https://github.com/TerribleTurtle/spt-data-diff):** Offline CLI that checks your exported mod JSON files for removed, reparented, or changed 24-hex IDs across SPT updates.

## Privacy

Everything runs locally in your browser. Your SPT profile file is never uploaded to any server, and the deployed site sets `connect-src 'none'` in `public/_headers` to enforce zero outbound runtime network requests.

## Development

```powershell
npm install
npm run dev
```

### Verification

Install the Playwright Chromium browser once before running browser E2E tests locally:

```powershell
npx playwright install chromium
```

Run the full check suite (typecheck, lint, unit tests, production build, and headless Chromium E2E against `dist/` with `public/_headers`):

```powershell
npm run typecheck && npm run lint && npm test -- --run && npm run build && npm run test:e2e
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

GitHub Actions (`.github/workflows/ci.yml` and `.github/workflows/deploy.yml`) runs typecheck, lint, unit tests, audit, build, CSP asset checks, and headless Chromium E2E tests on every push/PR, and deploys automatically on `main` when `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets are set.

## Roadmap

Shipped milestones, verified SPT/WTT schema references, and explicitly out-of-scope decisions are tracked in [BACKLOG.md](BACKLOG.md).

## Contributing

This project is open source under the [MIT License](LICENSE). Bug reports, feature requests, schema fixes, and pull requests are welcome via [GitHub Issues](https://github.com/TerribleTurtle/spt-preset-exporter/issues):

1. When filing a bug report, avoid attaching a full SPT profile — export a clean single-gun build via **Export as → Weapon Builds** (or paste a minimal JSON sample) instead.
2. Fork the repository and run `npm install && npm run dev` to test locally.
3. Run the full verification suite (`npm run typecheck && npm run lint && npm test -- --run && npm run build && npm run test:e2e`) before opening a PR.
4. Keep the app 100% browser-local (zero runtime network requests and no bundled game assets).

## How this is built

AI writes the code; I handle the design, testing, and maintenance.
