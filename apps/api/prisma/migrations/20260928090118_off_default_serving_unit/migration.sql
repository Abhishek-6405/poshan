-- Data fix for cached Open Food Facts products: a whole pack must never be the
-- default portion. Default to "serving" when present, otherwise grams.
UPDATE "ServingUnit" su
SET
  "isDefault" = (
    su."name" = 'serving'
    OR (
      su."name" = 'g'
      AND NOT EXISTS (
        SELECT 1 FROM "ServingUnit" s
        WHERE s."foodId" = su."foodId" AND s."name" = 'serving'
      )
    )
  ),
  "updatedAt" = CURRENT_TIMESTAMP
FROM "Food" f
WHERE su."foodId" = f."id"
  AND f."source" = 'OPEN_FOOD_FACTS';

-- Products cached without a grams unit get one, so there is always a safe default.
INSERT INTO "ServingUnit" ("id", "foodId", "name", "gramsPerUnit", "isDefault", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, f."id", 'g', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Food" f
WHERE f."source" = 'OPEN_FOOD_FACTS'
  AND NOT EXISTS (SELECT 1 FROM "ServingUnit" s WHERE s."foodId" = f."id" AND s."name" = 'g')
  AND NOT EXISTS (SELECT 1 FROM "ServingUnit" s WHERE s."foodId" = f."id" AND s."name" = 'serving');