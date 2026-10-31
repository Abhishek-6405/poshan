INSERT INTO "BuddyShopItem" ("id", "code", "name", "slot", "price", "color", "createdAt", "updatedAt") VALUES
  (gen_random_uuid(), 'buddy-cap', 'Buddy cap', 'hat', 60, '#D34463', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'dupatta', 'Dupatta', 'outfit', 80, '#DE5E99', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'cricket-jersey', 'Cricket jersey', 'outfit', 120, '#328CB8', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'sunglasses', 'Sunglasses', 'accessory', 80, '#304249', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'cosy-sofa', 'Cosy sofa', 'sofa', 90, '#36958B', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'cloud-bed', 'Cloud bed', 'bed', 90, '#769BCC', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'little-bookshelf', 'Little bookshelf', 'bookshelf', 70, '#B37562', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;