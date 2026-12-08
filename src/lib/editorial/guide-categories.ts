import { CATEGORIES } from '../../utils/categories.ts';

/**
 * The nine active LifeMode Guides categories, in official site order.
 * This is the single source of truth for Guide category validation, editor
 * selectors, draft storage, frontmatter and public destination URLs.
 *
 * Tools and Checklists use their own taxonomies and must not use this list.
 */
export const GUIDE_CATEGORY_SLUGS = [
  'food-kitchen',
  'home-garden',
  'health-wellness',
  'beauty-personal-care',
  'travel',
  'everyday-essentials',
  'money-personal-finance',
  'pets-pet-care',
  'deals-coupons',
] as const;

export type GuideCategory = (typeof GUIDE_CATEGORY_SLUGS)[number];

export interface GuideCategoryDefinition {
  slug: GuideCategory;
  name: string;
}

export const GUIDE_CATEGORIES: GuideCategoryDefinition[] = GUIDE_CATEGORY_SLUGS.map(
  (slug) => ({ slug, name: CATEGORIES[slug]?.title || slug })
);

export const VALID_GUIDE_CATEGORIES: GuideCategory[] = [...GUIDE_CATEGORY_SLUGS];

export const GUIDE_CATEGORY_NAMES: Record<GuideCategory, string> = GUIDE_CATEGORIES.reduce(
  (result, category) => {
    result[category.slug] = category.name;
    return result;
  },
  {} as Record<GuideCategory, string>
);

/**
 * Archived Guide categories that still exist in historical content.
 * Fitness & Active Living was merged into Health & Wellness; it is never an
 * active option and always resolves to its replacement category.
 */
export const LEGACY_GUIDE_CATEGORY_MAP: Record<string, GuideCategory> = {
  'fitness-active-living': 'health-wellness',
};

/**
 * Normalizes an input category to an active Guide category slug.
 * Returns null for unknown or inactive values.
 */
export function normalizeGuideCategory(input?: string | null): GuideCategory | null {
  if (!input || typeof input !== 'string') return null;
  const slug = input.trim().toLowerCase();
  if (!slug) return null;
  if ((GUIDE_CATEGORY_SLUGS as readonly string[]).includes(slug)) {
    return slug as GuideCategory;
  }
  return LEGACY_GUIDE_CATEGORY_MAP[slug] || null;
}

export function isGuideCategory(input?: string | null): input is GuideCategory {
  return normalizeGuideCategory(input) !== null;
}

/**
 * Human-readable label for a category slug (falls back to the raw value).
 */
export function guideCategoryLabel(input?: string | null): string {
  const normalized = normalizeGuideCategory(input);
  if (normalized) return GUIDE_CATEGORY_NAMES[normalized];
  return (input || '').trim();
}

/**
 * Canonical public Guide destination used by publishing (no competing
 * convention): `/{category-slug}/{article-slug}/`.
 */
export function guidePublicPath(category?: string | null, slug?: string | null): string {
  const normalizedCategory = normalizeGuideCategory(category);
  if (!normalizedCategory) {
    throw new Error(
      `Unsupported Guide category: ${(category || '(empty)').toString()}. Expected one of: ${VALID_GUIDE_CATEGORIES.join(', ')}.`
    );
  }
  const cleanSlug = (slug || '').trim();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
    throw new Error(`Invalid Guide slug: ${cleanSlug || '(empty)'}.`);
  }
  return `/${normalizedCategory}/${cleanSlug}/`;
}

/**
 * Filters a Guide list by category, returning every Guide when the filter is
 * empty or not an active category.
 */
export function filterGuidesByCategory<T extends { category?: string | null }>(
  guides: T[],
  category?: string | null
): T[] {
  const normalized = normalizeGuideCategory(category);
  if (!normalized) return guides;
  return guides.filter((guide) => normalizeGuideCategory(guide.category) === normalized);
}

const GUIDE_CATEGORY_KEYWORDS: Record<GuideCategory, string[]> = {
  'food-kitchen': ['food', 'kitchen', 'cook', 'cooking', 'recipe', 'cookware', 'knife', 'pan', 'baking', 'pantry', 'meal'],
  'home-garden': ['home', 'garden', 'cleaning', 'laundry', 'organiz', 'declutter', 'plant', 'houseplant', 'maintenance', 'hvac', 'storage'],
  'health-wellness': ['health', 'wellness', 'sleep', 'fitness', 'workout', 'exercise', 'nutrition', 'protein', 'stress', 'habit', 'recovery', 'hydration'],
  'beauty-personal-care': ['beauty', 'skincare', 'skin', 'hair', 'grooming', 'cosmetic', 'personal care', 'makeup'],
  travel: ['travel', 'trip', 'hotel', 'vacation', 'flight', 'itinerary', 'destination'],
  'everyday-essentials': ['essential', 'everyday', 'household', 'amazon', 'product'],
  'money-personal-finance': ['money', 'finance', 'budget', 'debt', 'credit', 'saving', 'invest', 'tax', 'spending'],
  'pets-pet-care': ['pet', 'dog', 'cat', 'puppy', 'kitten', 'animal', 'litter'],
  'deals-coupons': ['deal', 'coupon', 'discount', 'sale', 'bargain', 'price', 'black friday', 'cyber monday'],
};

/**
 * Deterministic fallback for legacy pipelines that only carry a topic title and
 * tags: maps text to one of the nine active Guide categories.
 */
export function inferGuideCategoryFromText(
  text: string,
  defaultCategory: GuideCategory = 'home-garden'
): GuideCategory {
  const lower = (text || '').toLowerCase();
  let best: GuideCategory = defaultCategory;
  let bestScore = 0;

  for (const category of GUIDE_CATEGORY_SLUGS) {
    let score = 0;
    for (const keyword of GUIDE_CATEGORY_KEYWORDS[category]) {
      if (lower.includes(keyword)) score += keyword.length > 6 ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = category;
    }
  }

  return best;
}
