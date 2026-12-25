import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Resolves a guide's hero image from its markdown frontmatter when the caller
 * did not pass articleImage explicitly. The guide pipeline builds topicIds as
 * "lm-guide-<slug>", so the slug maps back to src/content/guides/<slug>.md.
 * Returns undefined when the file or image field cannot be found.
 */
export function resolveArticleImageFromTopic(
  topicId: string,
  baseDir?: string
): string | undefined {
  const slug = topicId.replace(/^lm-guide-/, '');
  if (!slug || slug === topicId) return undefined;
  const root = baseDir || process.cwd();
  const file = path.resolve(root, 'src/content/guides', `${slug}.md`);
  try {
    const text = fs.readFileSync(file, 'utf-8');
    const frontmatter = text.split('---')[1] || '';
    const match = frontmatter.match(/^image:\s*"?([^"\n]+?)"?\s*$/m);
    const image = match?.[1]?.trim();
    return image && image.length > 0 ? image : undefined;
  } catch {
    return undefined;
  }
}
