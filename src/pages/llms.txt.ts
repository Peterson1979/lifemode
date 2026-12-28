import { getCollection } from 'astro:content';
import { isPubliclyVisibleGuide, guideSlug } from '../utils/guides';
import { isPubliclyVisiblePicksArticle, picksArticleSlug } from '../utils/picks';

export async function GET() {
  const site = 'https://lifemode.site';
  const guides = (await getCollection('guides', isPubliclyVisibleGuide))
    .sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
  const checklists = await getCollection('checklists');
  const picks = (await getCollection('picks', isPubliclyVisiblePicksArticle))
    .sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());

  const lines: string[] = [
    '# LifeMode',
    '',
    '> LifeMode publishes practical, calm guides, printable checklists and researched product picks for women: home, food, health and wellness, beauty, money and personal finance, pets, travel and everyday essentials. Content is written by LifeMode Editorial, dated, and updated when it changes. Editorial standards: https://lifemode.site/editorial-standards/',
    '',
    'LifeMode also makes the Everyday Reset for Women mini app bundle and the free 7-Day Gentle Reset email program at https://reset.lifemode.site/.',
    '',
    '## Key pages',
    '',
    `- [About LifeMode](${site}/about/): who publishes LifeMode and how.`,
    `- [Editorial Standards](${site}/editorial-standards/): how content is researched, dated and corrected.`,
    `- [Money, Calmly pillar guide](${site}/guides/money-calmly-a-beginners-guide-to-budgeting-saving-and-spending-without-shame/): budgeting, saving and spending without shame.`,
    `- [Free 7-Day Gentle Reset](https://reset.lifemode.site/free/): free email program, one small step a day.`,
    '',
    '## Guides',
    '',
  ];
  for (const g of guides) {
    const desc = (g.data.quickSummary || g.data.description || '').replace(/\s+/g, ' ').trim();
    lines.push(`- [${g.data.title}](${site}/guides/${guideSlug(g.id)}/): ${desc}`);
  }
  lines.push('', '## Printable checklists', '');
  for (const c of checklists) {
    const slug = c.id.replace(/\.[^/.]+$/, '');
    lines.push(`- [${c.data.title}](${site}/checklists/${slug}/): ${c.data.summary}`);
  }
  lines.push('', '## LifeMode Picks (researched product guides)', '');
  for (const p of picks) {
    lines.push(`- [${p.data.title}](${site}/picks/articles/${picksArticleSlug(p.id)}/): ${p.data.description}`);
  }
  lines.push(
    '',
    '## Optional',
    '',
    `- [Sitemap](${site}/sitemap-index.xml)`,
    `- [Search index](${site}/search.json)`,
    '',
  );

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
