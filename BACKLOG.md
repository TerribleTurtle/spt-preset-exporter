# Backlog

Planned features and improvements for **SPT Preset Exporter**. Every item stays 100% browser-local (zero uploads, zero runtime network requests, zero BSG visual assets).

## Promoted (Up Next)

1. **Trader Assort Export (Pre-built Guns on Custom Traders)**
   - Add an output format switcher alongside `ItemPresets` + `en.json` to generate ready-to-use trader offers (`assort.json` / WTT-CommonLib `CustomAssortSchemes`).
   - Emit remapped `items` with `"parentId": "hideout"` and `"slotId": "hideout"` on the root weapon, plus `barter_scheme` and `loyal_level_items`.
   - Include per-build or bulk controls for currency (RUB / USD / EUR), price, loyalty level (LL1–LL4), and stock count / unlimited.

2. **Extract Guns Directly from Stash & Equipped PMC Gear**
   - When a full SPT profile JSON is loaded, scan `characters.pmc.Inventory.items` in addition to `userbuilds.weaponBuilds`.
   - Let users browse and select weapons from **Saved Builds** or **Stash & Equipped**, so they can still export a gun they forgot to save as a Workbench preset.

## Needs Scope Decision

3. **Sharing & Transferring Builds (Friends, Wipes, and Bot Packs)**
   - **Standalone shareable build files:** Export selected builds as clean `weaponBuilds` JSON (including `"type": "weapon"` and fresh IDs) for Discord/Reddit sharing, **SPT Profile Editor** imports, or bot-pack mods like **Andern**.
   - **Two-profile browser transfer (candidate):** Load a source profile (or build pack) plus a target profile, pick which builds to copy into `userbuilds.weaponBuilds` with fresh non-colliding IDs and custom-part warnings, and download the updated target profile without needing a desktop app.

## Backlog

### Export Formats & Workflow
- **Quest Reward Weapon Snippets:** Export a weapon build as a quest `Start` / `Success` item reward block for `quests.json` / WTT `CustomQuestService` (verify exact SPT 3.11 vs. 4.x `target` and `items` schema before building).
- **One-Click Mod Bundle (`.zip`) & Custom Filename:** Download `db/CustomWeaponPresets/<name>.json` and `db/CustomLocales/en.json` together in the right folder structure, plus a gentle reminder if someone downloads only `Presets JSON` while `en.json` is needed.
- **Bulk Controls & Multi-File Merge:** Bulk-toggle `Show this name in-game` and `Keep fire mode & folded stock` across selected builds, plus an **Add / Merge JSON** flow to combine multiple profiles or append new builds into an existing `ItemPresets` file without ID collisions.
- **Ammo & Cartridge Strip Toggle:** Option (default on) to strip chambered rounds (`patron_in_weapon`) and loaded magazine stacks (`cartridges`)—especially useful when exporting guns pulled from Stash or Equipped slots.
- **Smart Detection for `equipmentBuilds` & `magazineBuilds`:** Detect and clearly report when a profile has equipment kits or magazine builds (instead of only saying "zero weapon builds"), with optional gear-kit export later.

### Clarity & Modder Ergonomics
- **Profile Path Hint & "Where Does This Go?" Guide:** Show the typical SPT profile path (`SPT/user/profiles/<your-id>.json`) on the landing screen, and add a collapsible Output guide explaining where each export format goes (WTT-CommonLib, standalone SPT server mods, SPT Profile Editor).
- **Friendly Slot Labels & Mod-Dependency Summary:** Display human-readable slot labels (`Receiver`, `Pistol Grip`, `Gas Block`, `Charging Handle`) alongside raw internal IDs like `mod_reciever`, plus a copyable list of custom modded `_tpl` IDs used across selected builds.
- **"What Was Cleaned" Summary Strip:** Show a compact receipt in the Output panel (fresh IDs minted, stash/FiR metadata stripped, crash checks passed) so users immediately see what changed and why.
- **Optional Local Custom-Item Name Loader:** Let modders drop their own mod's `en.json` locale file (kept strictly in browser memory) to resolve their custom `_tpl` names inside the inspector alongside the built-in vanilla dictionary.
