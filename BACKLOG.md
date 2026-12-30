# Backlog

Planned features and improvements for **SPT Preset Exporter**.

## Non-Negotiable Invariants

- **100% browser-local execution:** Zero file uploads and zero outbound runtime network requests, enforced by `connect-src 'none'` (`public/_headers:2`).
- **Zero BSG visual assets:** Bundled data stores plain 24-hex IDs and string names/category flags only (`scripts/sync-item-names.mjs:5-56`)—never icons, textures, models, or lore.
- **`_encyclopedia` crash guard:** Keep `_encyclopedia` omitted by default (`src/core/convertPresets.ts:111`) with same-weapon duplicate detection (`src/core/convertPresets.ts:247-267`). SPT 4.x and 5.0 still throw on duplicate weapon `_tpl` keys in [`PresetHelper.GetDefaultPresetsByTplKey()`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Helpers/Items/PresetHelper.cs#L42-L52).

## Verified Schema Baseline (SPT 3.11 / 4.x / 5.0 & WTT-CommonLib)

- **Profile builds:** `profile.userbuilds.weaponBuilds` uses PascalCase `{ Id, Name, Root, Items }` across SPT 3.11 ([`ISptProfile.ts#L56-L70`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/profile/ISptProfile.ts#L56-L70)), SPT 4.x ([`SptProfile.cs#L112-L140`](https://github.com/sp-tarkov/server-csharp/blob/main/Libraries/SPTarkov.Server.Core/Models/Eft/Profile/SptProfile.cs#L112-L140)), and SPT 5.0 ([`SptProfile.cs#L112-L140`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Profile/SptProfile.cs#L112-L140)). Already supported in `src/core/parseProfile.ts:139-196`.
- **Inventory:** `characters.pmc.Inventory` exposes `items`, `equipment`, `stash`, `questRaidItems`, `questStashItems`, and `hideoutAreaStashes` across 3.11 ([`IBotBase.ts#L167-L177`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/common/tables/IBotBase.ts#L167-L177)) and 4.x/5.0 ([`BotBase.cs#L43-L44`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/BotBase.cs#L43-L44), [`#L419-L439`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/BotBase.cs#L419-L439)).
- **WTT-CommonLib folders:** `db/CustomWeaponPresets/*.json(c)` ([`WTTCustomWeaponPresetService.cs#L27-L46`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomWeaponPresetService.cs#L27-L46)), `db/CustomLocales/<lang>.json(c)` ([`WTTCustomLocaleService.cs#L26-L38`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomLocaleService.cs#L26-L38)), `db/CustomAssortSchemes/*.json(c)` ([`WTTCustomAssortSchemeService.cs#L30-L49`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomAssortSchemeService.cs#L30-L49)), and `db/CustomQuests/{Trader}/Quests/*.json(c)` ([`WTTCustomQuestService.cs#L38-L41`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomQuestService.cs#L38-L41)).
- **Unverified runtime note:** WTT-CommonLib's C# assemblies currently import `SPTarkov.Server.Core` and declare `SptVersion ~4.0.1` ([`README.md#L83`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/README.md#L83)); its runtime compatibility with SPT 5.0 (`SPTushonka.Server.Core`) is `UNVERIFIED`, though its JSON data schemas match SPT 5.0's `Preset`, `TraderAssort`, and `Quest`/`Reward` models.

---

## Promoted (Up Next)

### 1. Trader Assort Export (`CustomAssortSchemes` & Raw `assort.json`)

Add an output format switcher alongside `ItemPresets` + `en.json` to export selected builds as ready-to-sell pre-built weapons for custom or vanilla traders.

**Verified schema contract:**
- **Two distinct outer shapes** (do not conflate them):
  - **WTT-CommonLib (`db/CustomAssortSchemes/*.json`):** `Dictionary<string, TraderAssort>` wrapped by a trader key—either a 24-hex trader MongoId or a case-insensitive alias from [`TraderIds.TraderMap`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Models/TraderIds.cs#L7-L19) (`mechanic`, `skier`, `peacekeeper`, `therapist`, `prapor`, `jaeger`, `ragman`, `fence`, `ref`, `badger`) ([`WTTCustomAssortSchemeService.cs#L49`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomAssortSchemeService.cs#L49), [`#L69-L106`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomAssortSchemeService.cs#L69-L106)).
  - **Raw SPT (`assort.json`):** Bare `TraderAssort` object (`{ items, barter_scheme, loyal_level_items }`, no outer trader key) matching SPT 3.11 ([`ITrader.ts#L82-L96`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/common/tables/ITrader.ts#L82-L96)) and 4.x/5.0 ([`Trader.cs#L240-L268`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/Trader.cs#L240-L268)).
- **Root weapon item in `items`:** Minted 24-hex `_id`, `"parentId": "hideout"`, `"slotId": "hideout"`, and `upd` containing stock fields (`UnlimitedCount: true` + `StackObjectsCount: 999999` when unlimited; `UnlimitedCount: false` + `StackObjectsCount: <count>` when limited; optional `BuyRestrictionMax`) ([`WTT-CommonLib/README.md#L939-L989`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/README.md#L939-L989), [`Item.cs#L136-L168`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/Item.cs#L136-L168)). Child attachments keep remapped `parentId` + `slotId` and strip `location`/`SpawnedInSession`.
- **`barter_scheme`:** Nested 2D array (`Record<MongoId, BarterScheme[][]>`) keyed by the **root weapon's `_id`**: `{ "<rootItemId>": [[{ "count": <price>, "_tpl": "<currencyTpl>" }]] }` ([`Trader.cs#L248-L265`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/Trader.cs#L248-L265)).
- **`loyal_level_items`:** `Record<MongoId, number>` keyed by the **root weapon's `_id`**, values `1`–`4` ([`Trader.cs#L251-L252`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/Trader.cs#L251-L252)).
- **Currency `_tpl` IDs** ([`Money.cs#L7-L10`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Enums/Money.cs#L7-L10)): RUB `5449016a4bdc2d6f028b456f`, USD `5696686a4bdc2da3298b456a`, EUR `569668774bdc2da2298b4568`, GP `5d235b4d86f7742e017bc88a`.

**Acceptance criteria:**
- Output switcher supports both **WTT `CustomAssortSchemes`** (with trader alias dropdown or custom 24-hex trader ID input, validated before export) and **Raw `assort.json`**.
- Supports bulk defaults + per-build overrides for currency (RUB / USD / EUR / GP), positive numeric price, loyalty level (1–4), unlimited vs. finite stock, and optional buy restriction (`BuyRestrictionMax`).
- Every selected weapon emits a unique root `_id` referenced identically across `items`, `barter_scheme`, and `loyal_level_items`, with zero ID collisions across builds and stripped ammo/stash fields.
- Unit tests verify both output shapes, remapped parent chains, invalid custom trader ID rejection, and deterministic per-build ID stability.

### 2. Extract Weapons from Stash & Equipped PMC Gear (with Ammo Stripping)

Scan `characters.pmc.Inventory.items` when a full SPT profile JSON is loaded so users can export guns they built in-stash or equipped on their PMC without saving a Workbench preset first, and strip loaded ammunition cleanly by default.

**Verified schema & offline detection constraints:**
- **Profile paths:** `characters.pmc.Inventory` provides `items[]`, `equipment`, `stash`, and `hideoutAreaStashes` (weapon stand / gear rack items also live in `items[]`) ([`IBotBase.ts#L167-L177`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/common/tables/IBotBase.ts#L167-L177), [`BotBase.cs#L419-L439`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/BotBase.cs#L419-L439)).
- **Offline weapon identification gap:** `src/data/itemNames.json` currently stores `{ [tplId]: shortName }` only (`scripts/sync-item-names.mjs:5-56`) with no `_parent` / `BaseClasses.WEAPON` category metadata, so bare unmodded weapons in stash cannot be detected from `itemNames.json` alone. Detection must combine:
  1. Direct children of `Inventory.equipment` in weapon slots `FirstPrimaryWeapon`, `SecondPrimaryWeapon`, `Holster` ([`EquipmentSlots.cs#L15-L17`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Enums/EquipmentSlots.cs#L15-L17); exclude `Scabbard` melee).
  2. A compact build-time list of vanilla weapon `_tpl` IDs (plain 24-hex IDs only, synced alongside `itemNames.json`, zero BSG assets) to catch bare/unmodded weapons in stash, cases, rigs, backpacks, and hideout weapon stands.
  3. Structural heuristic fallback for custom modded weapons in stash (non-child root items with weapon-only child slots such as `mod_pistol_grip`, `mod_reciever`, `mod_charge`, `mod_gas_block`, or `patron_in_weapon*`, explicitly excluding armor/helmet plate slots and loose receivers/barrels nested inside another weapon).
- **Ammo & cartridge stripping (merged here + shared in `src/core/convertPresets.ts`):** `collectReachableItems` (`src/core/convertPresets.ts:54-99`) currently retains all descendants of the root weapon. Stash/equipped guns carry live rounds in three verified slot patterns ([`BotWeaponGenerator.ts#L209`](https://github.com/sp-tarkov/server/blob/master/project/src/generators/BotWeaponGenerator.ts#L209), [`#L695-L769`](https://github.com/sp-tarkov/server/blob/master/project/src/generators/BotWeaponGenerator.ts#L695-L769), [`ItemHelper.cs#L1554`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Helpers/Items/ItemHelper.cs#L1554)):
  - Chambered rounds: `slotId === "patron_in_weapon"` and multi-barrel `slotId.startsWith("patron_in_weapon_")`
  - Magazine stacks: `slotId === "cartridges"`
  - Revolver cylinders: `slotId.startsWith("camora_")`

**Acceptance criteria:**
- Loaded full profiles group builds clearly into **Saved Builds** and **Stash & Equipped** (including guns inside containers/weapon cases and hideout weapon stands), with disambiguated default labels (e.g., `M4A1 (Primary)`, `AK-74N (Stash #2)`).
- Profiles with zero `userbuilds.weaponBuilds` still load successfully when stash/equipped weapons exist; if neither exists, the empty-state message notes whether `equipmentBuilds` or `magazineBuilds` were detected so the user knows the file parsed (`src/core/parseProfile.ts:276-280`).
- Root `parentId`, `slotId`, `location`, and stash `upd` metadata (`Repairable`, `SpawnedInSession`, `Tag`, etc.) are stripped on export; ammo stripping (`patron_in_weapon*`, `cartridges`, `camora_*`) is **on by default** with a clean opt-out toggle.
- Unit tests cover equipped slots, nested container/case weapons, custom modded weapon heuristics (including non-weapon armor/rig false-positive tests), and all three ammo slot families.

---

## Backlog

### Export Formats & Workflow

- **One-Click Mod Bundle (`.zip`) & Custom Filename**
  - Replace hardcoded download names (`custom-weapon-presets.json`, `en.json` in `src/components/ExportPreview.tsx:74-75`) with an editable base filename and a single-click `.zip` download packaging files into WTT-CommonLib's exact layout (`db/CustomWeaponPresets/<name>.json`, `db/CustomLocales/en.json` when needed, and `db/CustomAssortSchemes/<name>.json` when Assort is active).
  - Use a lightweight zero-network browser ZIP builder (store-only CRC32 or tiny audited library) with deterministic paths and safe filename sanitization.

- **Multi-File Append / Merge Import**
  - Add an **Add / Merge JSON** action to append builds from another SPT profile or an existing `ItemPresets` file (`src/core/parseProfile.ts:190-196`) into the active session.
  - Preserve existing preset `_id`s from imported `ItemPresets` while reserving them in the ID generator (`src/core/convertPresets.ts:131-157`) so newly merged builds never collide.

- **Standalone `weaponBuilds` JSON Export**
  - Export selected builds as clean SPT `WeaponBuild` JSON (`{ Id, Name, Root, Items }`—single object or array—with fresh 24-hex IDs and stripped stash/ammo metadata) for sharing or importing into `profile.userbuilds.weaponBuilds` and **SPT Profile Editor**.
  - Verified schema: **do not emit `"type": "weapon"`**—that field is an obsolete pre-3.7 workaround; SPT 3.11 ([`ISptProfile.ts#L62-L70`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/profile/ISptProfile.ts#L62-L70)), 4.x/5.0 ([`SptProfile.cs#L124-L140`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Profile/SptProfile.cs#L124-L140)), and current SPT Profile Editor ([`Build.cs#L8-L19`](https://github.com/SkiTles55/SPT-AKI-Profile-Editor/blob/master/SPT-AKI%20Profile%20Editor/Core/ProfileClasses/UserBuilds/Build.cs#L8-L19), [`UserBuilds.cs#L76-L83`](https://github.com/SkiTles55/SPT-AKI-Profile-Editor/blob/master/SPT-AKI%20Profile%20Editor/Core/ProfileClasses/UserBuilds/UserBuilds.cs#L76-L83)) all use `{ Id, Name, Root, Items }`. SPT Profile Editor compatibility with SPT 5.0 is `UNVERIFIED`.

- **Quest Reward Weapon Snippets (`Started` / `Success`)**
  - Add a compact `Reward` snippet output format for `quests.json` and WTT-CommonLib's `db/CustomQuests/{Trader}/Quests/*.json` ([`WTTCustomQuestService.cs#L38-L41`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomQuestService.cs#L38-L41), [`#L114`](https://github.com/WelcomeToThursday/WTT-CommonLib/blob/main/WTT-ServerCommonLib/Services/WTTCustomQuestService.cs#L114)).
  - Verified identical across SPT 3.11 ([`IQuest.ts#L147-L155`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/common/tables/IQuest.ts#L147-L155), [`IReward.ts#L4-L24`](https://github.com/sp-tarkov/server/blob/master/project/src/models/eft/common/tables/IReward.ts#L4-L24), [`RewardHelper.ts#L222-L303`](https://github.com/sp-tarkov/server/blob/master/project/src/helpers/RewardHelper.ts#L222-L303)) and 4.x/5.0 ([`Reward.cs#L9-L83`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Eft/Common/Tables/Reward.cs#L9-L83), [`QuestStatusEnum.cs#L3-L16`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Models/Enums/QuestStatusEnum.cs#L3-L16), [`RewardHelper.cs#L365-L465`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Helpers/Commerce/RewardHelper.cs#L365-L465)):
    - Reward stage keys are **`Started`** or **`Success`** (never `"Start"`).
    - Emits `{ id, index, type: "Item", target: <rootItemId>, value: "1", findInRaid, unknown: false, items }` where `target === items[0]._id` and `items[0].upd` sets `StackObjectsCount: 1`.

### Modder Ergonomics

- **Landing Profile Path Hint:** Add a single-line path hint on the empty dropzone showing `SPT/user/profiles/<id>.json` (SPT 4.x/5.0; [`SaveServer.cs#L31`](https://github.com/SP-Tushonka/server-csharp/blob/5.0x-dev/Libraries/SPTushonka.Server.Core/Servers/SaveServer.cs#L31)) and `user/profiles/<id>.json` (SPT 3.11).
- **Friendly Slot Labels & Custom Mod-Dependency List:** Map raw internal slot IDs (e.g., `mod_reciever` → `Receiver`, `mod_pistol_grip` → `Pistol Grip`, `mod_charge` → `Charging Handle`) in the attachment tree while keeping raw IDs inspectable, and surface a copyable deduplicated list of custom (non-vanilla) `_tpl` IDs whenever selected builds contain modded parts (`src/components/BuildInspector.tsx:46-49`).
- **Local Custom-Item Name Loader (Memory-Only):** Allow dropping a local mod `en.json` locale file (never persisted or uploaded) supporting both SPT locale keys (`"<24-hex> ShortName"` with `"<24-hex> Name"` fallback) and plain `{ "<24-hex>": "Name" }` maps. Layer it over `BUNDLED_LOOKUP` in `src/core/itemNames.ts:19-38` (which currently short-circuits bundled lookups when `customMap` is passed) while still marking non-vanilla `_tpl` IDs as custom for dependency tracking.

---

## Explicitly Cut / Out of Scope

- **"What Was Cleaned" summary strip:** Redundant UI chrome—automatic sanitization, live counts, and actionable warnings (orphans, invalid IDs, `_encyclopedia` conflicts) are already surfaced in `src/components/BuildInspector.tsx` and `src/components/ExportPreview.tsx`.
- **Collapsible "Where Does This Go?" output guide:** Redundant with the existing path bar in `src/components/ExportPreview.tsx:272-304`, which should simply update per selected output format.
- **Bulk toggles for `changeWeaponName` / `keepWeaponState`:** Low-value UI clutter (defaults already fit almost all presets; bulk controls belong in Trader Assort pricing/loyalty instead).
- **Standalone `equipmentBuilds` / `magazineBuilds` export:** Out of scope for a weapon preset exporter (different armor-plate/rig schemas); only minimal empty-state detection belongs under Promoted #2.
- **Legacy `"type": "weapon"` and archived `Andern`-specific fields:** `"type": "weapon"` is obsolete across SPT 3.11–5.0 and current SPT Profile Editor, and `barlog-m/spt-andern` is archived (`Parent` category metadata is unnecessary for standard `WeaponBuild` files).
