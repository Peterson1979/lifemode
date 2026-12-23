import { PICKS_CATEGORIES } from './picks-categories.ts';

/**
 * Explicit Picks category assignment, keyed by product id.
 *
 * Why this exists (2026-12-23): category membership used to be decided by
 * keyword regexes over the product text, without word boundaries. That put
 * a meat thermometer ("instant read") and a handheld vacuum ("ready to
 * use") into Learning & Education, a balm ("targeted" contains "cat")
 * into Pets, and left real tech products (TP-Link) in no category at all:
 * 139 assignments for 58 products, 41 of them in several categories.
 *
 * MAINTENANCE: when a new product becomes eligible for Picks
 * (eligibleForPicks in data/commerce/products.json), add its id here with
 * the category slug(s) it belongs to. One category is the norm; a second
 * one only when the product genuinely serves both (e.g. a smart lamp is
 * both Home & Living and Tech & Smart Home). The regression test
 * tests/picks-product-categories.test.ts fails until every eligible
 * product is listed here or in PICKS_CATEGORY_EXCLUSIONS, so a new product
 * cannot silently land in a wrong category.
 *
 * Long term this belongs in the product record itself (a picksCategories
 * field); it lives in code for now because products.json currently has
 * uncommitted local edits that must not be conflicted with.
 */
export type PicksCategorySlug = keyof typeof PICKS_CATEGORIES;

export const PICKS_PRODUCT_CATEGORIES: Record<string, PicksCategorySlug[]> = {
  // Kitchen & Cooking
  'rechargeable-milk-frother-handheld': ['kitchen-cooking'],
  'bella-fits-anywheretm-2-slice-slim-toaster': ['kitchen-cooking'],
  'rechargeable-automatic-stirring-coffee-mug': ['kitchen-cooking'],
  'cuisinart-large-stainless-steel-roasting-pan-with-rack': ['kitchen-cooking'],
  'meat-thermometer-digital': ['kitchen-cooking'],

  // Home & Living
  'fast-drying-cotton-washcloths-for-bathroom': ['home-living'],
  'hotel-diffuser-oil-no-1014-iconic-5-star-hotel-blend-10-ml': ['home-living'],
  '3-piece-bed-sheet-set': ['home-living'],
  'top-fill-humidifiers-for-bedroom-2-5l-tank-for-large-room-25db': ['home-living'],
  'space-heater-portable-electric-heaters-for-indoor-use-with-thermostat': ['home-living'],
  'madamelique-turkish-towels': ['home-living'],
  'lagraty-chunky-knit-blanket': ['home-living'],
  'lifewit-clothes-storage-bins': ['home-living'],
  'elegant-comfort-king-fitted-sheet': ['home-living'],
  'nintiue-dimmable-arc-floor-lamp': ['home-living'],
  'the-beer-valley-yellow-chindi-rug': ['home-living'],
  'mulwr-travertine-bathroom-tray': ['home-living'],
  'alpine-corporation-tabletop-water-fountain': ['home-living'],
  'lifewit-60l-underbed-storage-bags': ['home-living'],
  'truly-soft-everyday-full-sheet-set': ['home-living'],
  'kozyfly-cotton-braided-area-rug': ['home-living'],
  'wlive-4-drawer-dresser-nightstand': ['home-living'],
  'black-decker-dustbuster-advancedclean-handheld-vacuum-cordless': ['home-living'],
  // Smart lighting / projector: home decor that is also a tech product.
  'northern-galaxy-aurora-projector': ['home-living', 'tech-smart-home'],
  'frideko-home-smart-rgb-floor-lamp': ['home-living', 'tech-smart-home'],
  'govee-lantern-floor-lamp': ['home-living', 'tech-smart-home'],
  // Decor that is also a typical gift.
  'oliruim-abstract-thinker-statues': ['home-living', 'gifts-occasions'],
  'botanicals-orchid-artificial': ['home-living', 'gifts-occasions'],
  'yankee-candle-balsam-cedar-scented-candle': ['home-living', 'gifts-occasions'],

  // Beauty & Personal Care
  'jelly-gel-mask-with-salmon-dna-pdrn-pink-collagen': ['beauty-personal-care'],
  'pdrn-hyaluronic-acid-100-moisturizing-cream-2-02-fl-oz': ['beauty-personal-care'],
  'dr-melaxin-cemenrete-calcium-multi-balm': ['beauty-personal-care'],
  'celimax-pore-dark-spot-brightening-cream': ['beauty-personal-care'],
  'ezbasics-facial-steamer': ['beauty-personal-care'],
  'pritech-facial-cleansing-brush': ['beauty-personal-care'],

  // Fashion & Accessories
  'womens-fuzzy-open-toe-slippers-memory-foam-indoor-house-shoes': ['fashion-accessories'],
  'iuv-western-cowgirl-boots': ['fashion-accessories'],
  'trendy-queen-oversized-fleece-hoodie': ['fashion-accessories'],
  'buffway-slim-rfid-wallet': ['fashion-accessories'],

  // Pets
  'innovation-award-winner-stainless-steel-cat-water-fountain': ['pets'],
  'washable-dog-bed-medium-size-dog-crate-bed-plush-pet-mat': ['pets'],
  'meohui-interactive-cat-toy-set': ['pets'],
  'eheyciga-orthopedic-dog-bed': ['pets'],

  // Tech & Smart Home
  'tp-link-deco-be63': ['tech-smart-home'],
  'tp-link-tapo-p110m': ['tech-smart-home'],
  'amazon-basics-aa-alkaline-batteries-20-pack': ['tech-smart-home'],

  // Health & Fitness
  'renpho-eyeris-1-eye-massager': ['health-fitness'],
  'triggerpoint-grid-foam-roller': ['health-fitness'],
  'gaiam-premium-yoga-mat': ['health-fitness'],
  'band-aid-flexible-fabric-adhesive-bandages-100-count': ['health-fitness'],
  // Insulated bottle: hydration at home/gym and on the road.
  'stanley': ['health-fitness', 'travel-experiences'],

  // Travel & Experiences
  'compression-packing-cubes': ['travel-experiences'],
  'digital-luggage-scale': ['travel-experiences'],
  // Laptop backpack: travel gear and everyday carry.
  'matein-travel-laptop-backpack': ['travel-experiences', 'fashion-accessories'],

  // Outdoor & Garden
  'addlon-solar-string-lights': ['outdoor-garden'],
  'solpex-solar-deck-lights': ['outdoor-garden'],

  // Gifts & Special Occasions
  'needoh-nice-cube': ['gifts-occasions'],

  // Intentionally empty for now: learning-education and
  // digital-tools-software have no products. Their category pages show
  // editorial articles only until a real book/course/software pick exists.
  // That is honest; the old regex filled them with a vacuum and a balm.
};

/**
 * Products deliberately kept off every category page, with the reason.
 * Since 2026-12-23 they are also kept off the main Picks list
 * (isExcludedFromPicksList below), so a duplicate record or an
 * out-of-season product does not show anywhere on Picks. Removing an
 * entry here puts the product back. Keep this list short and dated.
 */
export const PICKS_CATEGORY_EXCLUSIONS: Record<string, string> = {
  // Duplicate record of jelly-gel-mask-with-salmon-dna-pdrn-pink-collagen
  // (same affiliate URL). The offer list already deduplicates by URL, this
  // keeps exactly one card even if record order changes. Delete this entry
  // together with the duplicate record once products.json is reconciled;
  // if the other record is deleted instead, move the category assignment
  // to this id and drop the exclusion.
  'medicube-jelly-gel-mask-with-salmon-dna-pdrn-pink-collagen':
    'duplicate product record, see jelly-gel-mask-with-salmon-dna-pdrn-pink-collagen',
  // Seasonal: Halloween decor shown in December undermines trust.
  // Remove this entry in September 2027 and assign outdoor-garden +
  // gifts-occasions, or retire the product in products.json.
  'cyskxyi-swinging-ghost-decoration':
    'seasonal Halloween product, hidden from category pages until September 2027',
};

/**
 * Editorial display-title overrides for products whose stored title is a
 * raw marketplace string (e.g. just the brand). Display only: the stored
 * record in products.json is untouched. Add an entry when a card title
 * would otherwise read as a brand name or keyword stuffing.
 */
export const PICKS_DISPLAY_TITLES: Record<string, string> = {
  stanley: 'STANLEY Insulated Stainless Steel Water Bottle',
};

export function getPicksDisplayTitle(product: {
  id: string;
  title?: string;
  name?: string;
}): string {
  return PICKS_DISPLAY_TITLES[product.id] ?? product.title ?? product.name ?? product.id;
}

/**
 * True when a product must not appear anywhere on Picks (main list or
 * category pages): duplicate records and out-of-season products listed
 * in PICKS_CATEGORY_EXCLUSIONS.
 */
export function isExcludedFromPicksList(product: { id: string }): boolean {
  return product.id in PICKS_CATEGORY_EXCLUSIONS;
}

export interface PicksCategorizableProduct {
  id: string;
  category?: string;
}

/**
 * Categories for a Picks product. Explicit map first; for an unmapped
 * product, fall back to its own category field only when that is already
 * a valid Picks slug (newer records carry one). Otherwise return no
 * category and warn at build time instead of guessing by keyword: the
 * product still shows in the main Picks list, and the regression test
 * fails until it is added to the map above.
 */
export function getPicksProductCategories(
  product: PicksCategorizableProduct,
): PicksCategorySlug[] {
  if (product.id in PICKS_CATEGORY_EXCLUSIONS) return [];
  const mapped = PICKS_PRODUCT_CATEGORIES[product.id];
  if (mapped) return mapped;
  const own = product.category?.trim().toLowerCase();
  if (own && own in PICKS_CATEGORIES) return [own as PicksCategorySlug];
  console.warn(
    `[picks] Product "${product.id}" has no Picks category assignment. ` +
      'Add it to src/utils/picks-product-categories.ts.',
  );
  return [];
}

export function isProductInPicksCategory(
  product: PicksCategorizableProduct,
  categorySlug: string,
): boolean {
  return getPicksProductCategories(product).includes(categorySlug as PicksCategorySlug);
}
