import type { Food } from '../db/types'
import { portionsFrom, round } from './nutrition'

// Open Food Facts: free, open data (ODbL). Reads are limited to about 15 products and
// 10 searches a minute per phone, so search runs on demand, never as you type.

const PRODUCT = 'https://world.openfoodfacts.org/api/v2/product/'
const SEARCH = 'https://search.openfoodfacts.org/search'
const FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'image_front_small_url',
  'nutriments',
  'serving_size',
  'serving_quantity',
  'product_quantity',
  'product_quantity_unit',
  'quantity',
].join(',')

/** The product as Open Food Facts sends it (only the parts we use). */
export interface OffProduct {
  code: string
  product_name?: string
  product_name_en?: string
  generic_name?: string
  brands?: string | string[]
  image_front_small_url?: string
  nutriments?: Record<string, number | string | undefined>
  serving_size?: string
  serving_quantity?: number | string
  product_quantity?: number | string
  product_quantity_unit?: string
  quantity?: string
}

export type Lookup = { found: true; product: OffProduct } | { found: false }

export class OffError extends Error {}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new OffError("Couldn't reach Open Food Facts. Check your connection.")
  }
  if (res.status === 404) return null
  if (res.status === 429 || res.status === 503) throw new OffError('Open Food Facts is busy. Try again in a minute.')
  if (!res.ok) throw new OffError(`Open Food Facts answered ${res.status}.`)
  return res.json()
}

export async function lookupBarcode(code: string, signal?: AbortSignal): Promise<Lookup> {
  const data = (await getJson(`${PRODUCT}${encodeURIComponent(code)}?fields=${FIELDS}`, signal)) as
    | { status?: number; product?: OffProduct }
    | null
  if (!data || data.status !== 1 || !data.product) return { found: false }
  return { found: true, product: { ...data.product, code: data.product.code || code } }
}

export async function searchProducts(q: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const url = `${SEARCH}?q=${encodeURIComponent(q)}&page_size=25&fields=${FIELDS}`
  const data = (await getJson(url, signal)) as { hits?: OffProduct[] } | null
  return (data?.hits ?? []).filter((p) => p.code && nameOf(p))
}

const n = (v: unknown): number | null => {
  const x = typeof v === 'string' ? Number(v.replace(',', '.')) : (v as number)
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null
}

/** kcal per 100 g; some products only give kJ (energy_100g is always kJ). */
export function kcalPer100(nut: OffProduct['nutriments']): number | null {
  if (!nut) return null
  const kcal = n(nut['energy-kcal_100g'])
  if (kcal != null) return round(kcal, 1)
  const kj = n(nut['energy-kj_100g']) ?? n(nut['energy_100g'])
  return kj != null ? round(kj / 4.184, 1) : null
}

export function nameOf(p: OffProduct): string {
  return (p.product_name || p.product_name_en || p.generic_name || '').trim()
}

/** First brand, without the "xx:" language tags search results carry. */
export function brandOf(p: OffProduct): string | null {
  const list = Array.isArray(p.brands) ? p.brands : (p.brands ?? '').split(',')
  const b = list.map((x) => x.replace(/^[a-z]{2}:/, '').trim()).find(Boolean)
  return b ? b.replace(/\b\w/g, (c) => c.toUpperCase()) : null
}

/** Our food row (without id or sync fields) from an Open Food Facts product. */
export function toFood(p: OffProduct): Omit<Food, 'id' | 'user_id' | 'updated_at'> {
  const nut = p.nutriments ?? {}
  const g = (key: string, digits = 1) => {
    const v = n(nut[`${key}_100g`])
    return v == null ? null : round(v, digits)
  }
  // Keep a small, readable copy of what OFF sent, for later fixes; not the whole record.
  const per100 = Object.fromEntries(Object.entries(nut).filter(([k]) => k.endsWith('_100g')))
  return {
    source: 'off',
    barcode: p.code,
    name: nameOf(p) || `Product ${p.code}`,
    brand: brandOf(p),
    image_url: p.image_front_small_url ?? null,
    kcal_100g: kcalPer100(nut),
    protein_100g: g('proteins'),
    carbs_100g: g('carbohydrates'),
    sugars_100g: g('sugars'),
    fat_100g: g('fat'),
    sat_fat_100g: g('saturated-fat'),
    fiber_100g: g('fiber'),
    salt_100g: g('salt', 2),
    portions: portionsFrom(p),
    off_raw: {
      code: p.code,
      quantity: p.quantity ?? null,
      serving_size: p.serving_size ?? null,
      serving_quantity: p.serving_quantity ?? null,
      nutriments: per100,
      fetched_at: new Date().toISOString(),
    },
  }
}

/** Link to the product page, to fix or add data there. */
export const productPage = (code: string) => `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`
