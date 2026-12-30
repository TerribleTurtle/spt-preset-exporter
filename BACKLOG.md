# Backlog

Feature roadmap, schema notes, and shipped milestones for **SPT Preset Exporter**.

## Non-Negotiable Invariants

- **100% browser-local execution:** Zero file uploads and zero outbound runtime network requests, enforced by `connect-src 'none'` (`public/_headers`).
- **Zero BSG visual assets:** Bundled data stores plain 24-hex IDs and string names only (`scripts/sync-item-names.mjs`)—never icons, textures, models, or lore.
- **`_encyclopedia` crash guard:** Keep `_encyclopedia` omitted by default (`src/core/convertPresets.ts`) with same-weapon duplicate detection. SPT 4.x and 5.0 still throw on duplicate weapon `_tpl` keys in [`PresetHelper.GetDefaultPresetsByTplKey()`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Helpers/Items/PresetHelper.cs#L42-L52).

## Verified Schema Baseline (SPT 3.11 / 4.x / 5.0 & WTT-CommonLib)

- **Profile builds:** `profile.userbuilds.weaponBuilds` uses PascalCase `{ Id, Name, Root, Items }` across SPT 3.11 ([`ISptProfile.ts#L56-L70`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/profile/ISptProfile.ts#L56-L70)), SPT 4.x ([`SptProfile.cs#L112-L140`](https://github.com/sp-tarkov/server-csharp/blob/main/Libraries/SPTarkov.Server.Core/Models/Eft/Profile/SptProfile.cs#L112-L140)), and SPT 5.0 ([`SptProfile.cs#L112-L140`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Profile/SptProfile.cs#L112-L140)), parsed in `src/core/parseProfile.ts`.
- **Inventory:** `characters.pmc.Inventory` exposes `items`, `equipment`, `stash`, `questRaidItems`, `questStashItems`, and `hideoutAreaStashes` across 3.11 ([`IBotBase.ts#L167-L177`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/common/tables/IBotBase.ts#L167-L177)) and 4.x/5.0 ([`BotBase.cs#L43-L44`](https://github.com/sp-tarkov/server-csharp/blob/main/Libraries/SPTarkov.Server.Core/Models/Eft/Common/Tables/BotBase.cs#L43-L44), [`#L419-L439`](https://github.com/sp-tarkov/server-csharp/blob/main/Libraries/SPTarkov.Server.Core/Models/Eft/Common/Tables/BotBase.cs#L419-L439)).
- **WTT-CommonLib folders:** `db/CustomWeaponPresets/*.json(c)` ([`WTTCustomWeaponPresetService.cs#L27-L46`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomWeaponPresetService.cs#L27-L46)), `db/CustomLocales/<lang>.json(c)` ([`WTTCustomLocaleService.cs#L26-L38`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomLocaleService.cs#L26-L38)), `db/CustomAssortSchemes/*.json(c)` ([`WTTCustomAssortSchemeService.cs#L30-L49`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomAssortSchemeService.cs#L30-L49)), and `db/CustomQuests/{Trader}/Quests/*.json(c)` ([`WTTCustomQuestService.cs#L38-L41`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomQuestService.cs#L38-L41)).
- **Unverified runtime note:** WTT-CommonLib's C# assemblies currently import `SPTarkov.Server.Core` and declare `SptVersion ~4.0.1` ([`README.md#L83`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/README.md#L83)); its runtime compatibility with SPT 5.0 (`SPTushonka.Server.Core`) is `UNVERIFIED`, though its JSON data schemas match SPT 5.0's `Preset`, `TraderAssort`, and `Quest`/`Reward` models.

---

## Shipped Recently

- **Browser-Level UI & End-to-End Regression Suite (Playwright Chromium):** Added a 17-test Playwright suite (`e2e/*.spec.ts`) serving the production `dist/` bundle with live `public/_headers` CSP enforcement (`e2e/static-server.mjs`), covering desktop (`1280×800`) and mobile (`320px`/`390px`) layouts, file/paste/drag-drop/merge intake, picker groups & mod `en.json` overlay, all 4 export formats, WTT `.zip` download integrity via shared `tests/helpers/parseStoreZip.ts`, `_encyclopedia` crash guards, keyboard/focus restoration, and zero-network / `connect-src 'none'` verification, wired into `.github/workflows/ci.yml`.
- **Streamlined 3-Step Workbench, Mobile Navigation & Accessibility Polish:** Added a top-level **Export as** format bar, consolidated header utilities into a **More** popover, built a sticky 3-section mobile switcher (`1. Builds`, `2. Customize`, `3. Export`) with scroll reset and heading focus restoration, hardened error-state messaging (`.zip` conflict/partial-pack warnings, auto-opening invalid default assort pricing, override-scoped mobile error dots), fixed toggle `aria-pressed` and popover `focusout` bugs, and added footer links (`terribleturtles.dev`, GitHub, Ko-fi).
- **One-Click WTT Mod Bundle (`.zip`) & Custom Filename:** Added a sanitized editable filename control across formats and a zero-dependency store-only CRC32 browser ZIP builder (`src/core/zipBuilder.ts`) packaging exact WTT-CommonLib `db/` paths (`db/CustomWeaponPresets/<name>.json`, `db/CustomLocales/en.json` when needed, and `db/CustomAssortSchemes/<name>.json` when Assort is active or opted-in).
- **Standalone `weaponBuilds` JSON Export:** Exports selected builds as clean `{ Id, Name, Root, Items }` JSON (single object with optional array wrapper toggle, or array for multiple builds; fresh 24-hex IDs, stripped stash/ammo metadata, and strictly omitting obsolete pre-3.7 `"type": "weapon"`).
- **Quest Reward Weapon Snippets (`Started` / `Success`):** Exports `{ "Success": [...] }` or `{ "Started": [...] }` reward entries (`{ id, index, type: "Item", target, value: "1", findInRaid, unknown: false, items }` with `target === items[0]._id`, `StackObjectsCount: 1`, toggleable `findInRaid`, configurable starting `index`, and default-on ammo stripping) for `quests.json` and `db/CustomQuests/{Trader}/Quests/*.json`.
- **Trader Assort Export (`CustomAssortSchemes` & Raw `assort.json`):** Output format switcher with WTT trader alias/24-hex ID validation, default pricing + per-build currency/price/loyalty/stock/buy-limit overrides, and default-on ammo stripping (`patron_in_weapon*`, `cartridges`, `camora_*`).
- **Stash & Equipped PMC Weapon Extraction:** Scans `characters.pmc.Inventory.items` for equipped weapon slots (`FirstPrimaryWeapon`, `SecondPrimaryWeapon`, `Holster`, excluding `Scabbard`), bundled vanilla firearm `_tpl` IDs (`src/data/weaponTemplates.json`), and custom modded weapon heuristics, grouped into **Saved builds** and **Stash & equipped**.
- **Multi-File Merge Import & Modder Ergonomics:** Supports **Add / Merge** multi-file/paste sessions (preserving imported `ItemPresets` `_id`s with collision reservation), landing SPT profile path hint, friendly slot labels alongside raw `slotId`s, copyable custom mod-dependency `_tpl` list, and a memory-only local mod `en.json` name overlay.

---

## Backlog

- _No open items right now — new requests and SPT/WTT schema updates will be tracked here as they come up._

---

## Explicitly Cut / Out of Scope

- **"What Was Cleaned" summary strip:** Redundant UI chrome—automatic sanitization, live counts, and actionable warnings (orphans, invalid IDs, `_encyclopedia` conflicts) are already surfaced in `src/components/BuildInspector.tsx` and `src/components/ExportPreview.tsx`.
- **Collapsible "Where Does This Go?" output guide:** Redundant with the existing path bar in `src/components/ExportPreview.tsx`, which updates per selected output format.
- **Bulk toggles for `changeWeaponName` / `keepWeaponState`:** Low-value UI clutter (defaults already fit almost all presets; bulk controls belong in Trader Assort pricing/loyalty instead).
- **Standalone `equipmentBuilds` / `magazineBuilds` export:** Out of scope for a weapon preset exporter (different armor-plate/rig schemas); empty-state detection already informs users when a profile only contains equipment or magazine builds.
- **Legacy `"type": "weapon"` and archived `Andern`-specific fields:** `"type": "weapon"` is obsolete across SPT 3.11–5.0 and current SPT Profile Editor, and `barlog-m/spt-andern` is archived (`Parent` category metadata is unnecessary for standard `WeaponBuild` files).
