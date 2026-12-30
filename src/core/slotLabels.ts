const EXACT_SLOT_LABELS: ReadonlyMap<string, string> = new Map([
  ['mod_reciever', 'Receiver'],
  ['mod_receiver', 'Receiver'],
  ['mod_pistol_grip', 'Pistol Grip'],
  ['mod_charge', 'Charging Handle'],
  ['mod_barrel', 'Barrel'],
  ['mod_handguard', 'Handguard'],
  ['mod_stock', 'Stock'],
  ['mod_stock_akms', 'Stock'],
  ['mod_stock_axis', 'Stock'],
  ['mod_magazine', 'Magazine'],
  ['mod_muzzle', 'Muzzle'],
  ['mod_gas_block', 'Gas Block'],
  ['mod_scope', 'Optic'],
  ['mod_sight_front', 'Front Sight'],
  ['mod_sight_rear', 'Rear Sight'],
  ['mod_tactical', 'Tactical'],
  ['mod_foregrip', 'Foregrip'],
  ['mod_mount', 'Mount'],
  ['mod_bipod', 'Bipod'],
  ['mod_launcher', 'Underbarrel'],
  ['mod_flashlight', 'Flashlight'],
  ['mod_nvg', 'NVG'],
  ['mod_trigger', 'Trigger'],
  ['mod_hammer', 'Hammer'],
  ['mod_catch', 'Bolt Catch'],
  ['mod_equipment', 'Attachment'],
  ['patron_in_weapon', 'Chamber'],
  ['cartridges', 'Mag Ammo'],
]);

const PREFIX_SLOT_LABELS: readonly (readonly [string, string])[] = [
  ['mod_stock_', 'Stock'],
  ['mod_scope_', 'Optic'],
  ['mod_tactical_', 'Tactical'],
  ['mod_mount_', 'Mount'],
  ['mod_muzzle_', 'Muzzle'],
  ['mod_pistol_grip_', 'Pistol Grip'],
  ['mod_equipment_', 'Attachment'],
  ['patron_in_weapon_', 'Chamber'],
  ['camora_', 'Cylinder'],
];

export function formatSlotLabel(slotId: string): string {
  const lower = slotId.trim().toLowerCase();
  const exact = EXACT_SLOT_LABELS.get(lower);
  if (exact !== undefined) {
    return exact;
  }

  for (const [prefix, label] of PREFIX_SLOT_LABELS) {
    if (lower.startsWith(prefix)) {
      return label;
    }
  }

  return slotId;
}
