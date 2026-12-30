export const SAMPLE_PROFILE_JSON = JSON.stringify(
  {
    info: {
      id: '66f0c0ffee00000000000001',
      username: 'DemoOperator',
      edition: 'SPT Sample Profile',
    },
    userbuilds: {
      weaponBuilds: [
        {
          Id: '66f0a0000000000000000001',
          Name: 'M4A1 Recce Block II',
          Root: '66f0a1000000000000000001',
          Items: [
            {
              _id: '66f0a1000000000000000001',
              _tpl: '5447a9cd4bdc2dbd208b4567',
              upd: {
                Repairable: { MaxDurability: 100, Durability: 96.2 },
                FireMode: { FireMode: 'fullauto' },
                SpawnedInSession: true,
              },
            },
            {
              _id: '66f0a1000000000000000002',
              _tpl: '55d4b9964bdc2d1d4e8b456e',
              parentId: '66f0a1000000000000000001',
              slotId: 'mod_pistol_grip',
            },
            {
              _id: '66f0a1000000000000000003',
              _tpl: '55d4887d4bdc2d962f8b4570',
              parentId: '66f0a1000000000000000001',
              slotId: 'mod_magazine',
            },
            {
              _id: '66f0a1000000000000000004',
              _tpl: '55d355e64bdc2d962f8b4569',
              parentId: '66f0a1000000000000000001',
              slotId: 'mod_reciever',
            },
            {
              _id: '66f0a1000000000000000005',
              _tpl: '55d3632e4bdc2d972f8b4569',
              parentId: '66f0a1000000000000000004',
              slotId: 'mod_barrel',
            },
            {
              _id: '66f0a1000000000000000006',
              _tpl: '5ae30e795acfc408fb139a0b',
              parentId: '66f0a1000000000000000005',
              slotId: 'mod_gas_block',
            },
            {
              _id: '66f0a1000000000000000007',
              _tpl: '55d459824bdc2d892f8b4573',
              parentId: '66f0a1000000000000000004',
              slotId: 'mod_handguard',
            },
            {
              _id: '66f0a1000000000000000008',
              _tpl: '55d4ae6c4bdc2d8b2f8b456e',
              parentId: '66f0a1000000000000000001',
              slotId: 'mod_stock',
            },
            {
              _id: '66f0a1000000000000000009',
              _tpl: '55d44fd14bdc2d962f8b456e',
              parentId: '66f0a1000000000000000001',
              slotId: 'mod_charge',
            },
            {
              _id: '66f0a100000000000000000a',
              _tpl: '58d399e486f77442e0016fe7',
              parentId: '66f0a1000000000000000004',
              slotId: 'mod_scope',
            },
          ],
        },
        {
          Id: '66f0a0000000000000000002',
          Name: 'AK-74N Night Scout',
          Root: '66f0b1000000000000000001',
          Items: [
            {
              _id: '66f0b1000000000000000001',
              _tpl: '5644bd2b4bdc2d3b4c8b4572',
              location: { x: 0, y: 0, r: 0 },
              upd: {
                Repairable: { MaxDurability: 100, Durability: 91.5 },
                FireMode: { FireMode: 'single' },
                Foldable: { Folded: false },
              },
            },
            {
              _id: '66f0b1000000000000000002',
              _tpl: '5649aa744bdc2ded0b8b457e',
              parentId: '66f0b1000000000000000001',
              slotId: 'mod_muzzle',
            },
            {
              _id: '66f0b1000000000000000003',
              _tpl: '5649ad3f4bdc2df8348b4585',
              parentId: '66f0b1000000000000000001',
              slotId: 'mod_pistol_grip',
            },
            {
              _id: '66f0b1000000000000000004',
              _tpl: '5649af094bdc2df8348b4586',
              parentId: '66f0b1000000000000000001',
              slotId: 'mod_reciever',
            },
            {
              _id: '66f0b1000000000000000005',
              _tpl: '5649b0544bdc2d1b2b8b458a',
              parentId: '66f0b1000000000000000001',
              slotId: 'mod_sight_rear',
            },
            {
              _id: '66f0b1000000000000000006',
              _tpl: '5649b1c04bdc2d16268b457c',
              parentId: '66f0b1000000000000000001',
              slotId: 'mod_stock',
            },
            {
              _id: '66f0b1000000000000000007',
              _tpl: '564ca99c4bdc2d16268b4589',
              parentId: '66f0b1000000000000000001',
              slotId: 'mod_magazine',
            },
          ],
        },
        {
          Id: '66f0a0000000000000000003',
          Name: 'Custom Modded Carbine (Unlisted Parts)',
          Root: '66f0c1000000000000000001',
          Items: [
            {
              _id: '66f0c1000000000000000001',
              _tpl: '5447a9cd4bdc2dbd208b4567',
              upd: {
                FireMode: { FireMode: 'fullauto' },
              },
            },
            {
              _id: '66f0c1000000000000000002',
              _tpl: '69ff9999aaaa000011112222',
              parentId: '66f0c1000000000000000001',
              slotId: 'mod_handguard',
            },
            {
              _id: '66f0c1000000000000000003',
              _tpl: '69ff9999aaaa000011113333',
              parentId: '66f0c1000000000000000002',
              slotId: 'mod_muzzle',
            },
          ],
        },
      ],
    },
  },
  null,
  2,
);
