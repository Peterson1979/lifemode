// @ts-check
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import sharp from 'sharp';

/**
 * The default OG image is referenced as /og-default.png because social
 * platforms do not reliably render SVG previews. The PNG is generated at
 * build time from the tracked public/og-default.svg source (1200x630)
 * instead of committing a binary file to the repository.
 */
async function renderOgDefaultPng() {
  const svgPath = fileURLToPath(new URL('./public/og-default.svg', import.meta.url));
  const svg = await readFile(svgPath);
  return sharp(svg).resize(1200, 630).png().toBuffer();
}

/** @type {import('astro').AstroIntegration} */
const ogDefaultPng = {
  name: 'og-default-png',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const png = await renderOgDefaultPng();
      const outPath = fileURLToPath(new URL('og-default.png', dir));
      await writeFile(outPath, png);
      logger.info(`Generated og-default.png (1200x630, ${png.length} bytes) from public/og-default.svg`);
    },
    'astro:server:setup': ({ server }) => {
      /** @type {Buffer | undefined} */
      let cached;
      server.middlewares.use('/og-default.png', async (_req, res, next) => {
        try {
          cached ??= await renderOgDefaultPng();
          res.setHeader('Content-Type', 'image/png');
          res.end(cached);
        } catch (error) {
          next(error);
        }
      });
    },
  },
};

// https://astro.build/config
export default defineConfig({
  site: 'https://lifemode.site',
  integrations: [mdx(), sitemap(), ogDefaultPng],
  output: 'static',
  redirects: {
    // Consolidated home categories (permanent redirects to Home & Garden)
    '/home-maintenance': '/home-garden',
    '/cleaning-laundry': '/home-garden',
    '/home-organization': '/home-garden',
    '/smart-home': '/home-garden',
    // Legacy category aliases
    '/storage-organization': '/home-garden',
    '/everyday-how-to': '/home-garden',
    // Merged Fitness category into Health & Wellness
    '/fitness-active-living': '/health-wellness',
    // Removed duplicate Target guide (title was the article's opening paragraph);
    // its URLs permanently redirect to the canonical article.
    '/deals-coupons/shopping-for-household-essentials-groceries-clothing-beauty-products-and-home-ac':
      '/deals-coupons/how-to-save-money-at-target',
    '/guides/shopping-for-household-essentials-groceries-clothing-beauty-products-and-home-ac':
      '/guides/how-to-save-money-at-target',
    // Merged duplicate Pet Essentials guide into the longer article;
    // its URLs permanently redirect to the canonical article.
    '/pets-pet-care/everyday-pet-essentials-useful-products-dogs-cats':
      '/pets-pet-care/pet-essentials-practical-everyday-picks-for-dogs-and-cats',
    '/guides/everyday-pet-essentials-useful-products-dogs-cats':
      '/guides/pet-essentials-practical-everyday-picks-for-dogs-and-cats',
  },
  markdown: {
    shikiConfig: {
      theme: 'github-light',
    },
  },
});
