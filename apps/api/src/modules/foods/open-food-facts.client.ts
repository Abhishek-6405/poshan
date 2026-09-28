import { Injectable, Logger } from '@nestjs/common';
import type { OffProduct } from './open-food-facts.parser';

export const OFF_BASE_URL = 'https://world.openfoodfacts.org';
export const OFF_TIMEOUT_MS = 5000;
const DEFAULT_USER_AGENT = 'Poshan/0.0.1 (local development)';

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'brands',
  'nutriments',
  'ingredients_analysis_tags',
  'labels_tags',
  'allergens_tags',
  'serving_quantity',
  'serving_quantity_unit',
  'serving_size',
  'product_quantity',
  'product_quantity_unit',
  'quantity',
].join(',');

export type OffLookupResult =
  | { status: 'found'; product: OffProduct }
  | { status: 'not_found' }
  | { status: 'unavailable' };

/** Thin HTTP client for the Open Food Facts product API (read-only). */
@Injectable()
export class OpenFoodFactsClient {
  private readonly logger = new Logger(OpenFoodFactsClient.name);

  async fetchProduct(barcode: string): Promise<OffLookupResult> {
    const url = `${OFF_BASE_URL}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}`;
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            process.env.OPEN_FOOD_FACTS_USER_AGENT?.trim() ||
            DEFAULT_USER_AGENT,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(OFF_TIMEOUT_MS),
      });
      if (res.status === 404) {
        return { status: 'not_found' };
      }
      if (!res.ok) {
        this.logger.warn(
          `Open Food Facts returned ${res.status} for ${barcode}`,
        );
        return { status: 'unavailable' };
      }
      const body = (await res.json()) as {
        status?: number;
        product?: OffProduct;
      };
      return body.status === 1 && body.product
        ? { status: 'found', product: body.product }
        : { status: 'not_found' };
    } catch (err) {
      this.logger.warn(
        `Open Food Facts lookup failed for ${barcode}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { status: 'unavailable' };
    }
  }
}
