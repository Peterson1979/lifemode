import type { CollectionEntry } from 'astro:content';

/**
 * Publication-state convention (see src/lib/editorial/storage/publishing-adapter.ts):
 * - DRAFT / REVIEWED / APPROVED: internal editorial pipeline states.
 * - STORED: article is only confirmed as stored on the filesystem; it does not
 *   claim external publication.
 * - PUBLISHED: article is publicly published.
 * - ARCHIVED: retired content; never publicly listed.
 *
 * A guide is therefore publicly visible only when it is not marked as a draft
 * and its lifecycleStatus is exactly 'PUBLISHED'. Anything else (including
 * DRAFT and ARCHIVED) is excluded from public listing and static route
 * generation.
 */
export function isPubliclyVisibleGuide(entry: CollectionEntry<'guides'>): boolean {
  if (entry.data.draft === true || entry.data.lifecycleStatus !== 'PUBLISHED') return false;
  // Scheduled publishing: a guide with a future pubDate stays hidden until the
  // daily rebuild on/after that date (Europe/Budapest calendar day).
  const todayBudapest = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const pubDay = entry.data.pubDate.toISOString().slice(0, 10);
  return pubDay <= todayBudapest;
}

/**
 * Extracts the URL slug from a guides collection entry id
 * (e.g. "small-kitchen-organization.md" -> "small-kitchen-organization").
 */
export function guideSlug(id: string): string {
  return id.replace(/\.[^/.]+$/, '');
}
