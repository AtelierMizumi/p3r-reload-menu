import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '..', '..');

function readRepoFile(relPath: string): string {
  const fullPath = join(REPO_ROOT, relPath);
  expect(existsSync(fullPath), `Expected ${relPath} to exist`).toBe(true);
  return readFileSync(fullPath, 'utf8');
}

function getMetaContent(html: string, attrName: 'name' | 'property', attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagRe = new RegExp(`<meta\\b[^>]*\\b${attrName}=["']${escaped}["'][^>]*>`, 'i');
  const tag = html.match(tagRe)?.[0];
  if (!tag) return null;
  const contentMatch = tag.match(/\bcontent=(?:"([^"]*)"|'([^']*)')/i);
  return contentMatch?.[1] ?? contentMatch?.[2] ?? null;
}

function getLinkHref(html: string, rel: string): string | null {
  const escaped = rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagRe = new RegExp(`<link\\b[^>]*\\brel=["']${escaped}["'][^>]*>`, 'i');
  const tag = html.match(tagRe)?.[0];
  if (!tag) return null;
  const hrefMatch = tag.match(/\bhref=(?:"([^"]*)"|'([^']*)')/i);
  return hrefMatch?.[1] ?? hrefMatch?.[2] ?? null;
}

function getJsonLd(html: string): Record<string, unknown> {
  const match = html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
  expect(match, 'Expected JSON-LD <script type="application/ld+json">').not.toBeNull();
  return JSON.parse(match![1].trim()) as Record<string, unknown>;
}

describe('SEO & social card metadata', () => {
  it('index.html has complete SEO, Open Graph, Twitter Card, icons, manifest, and WebApplication JSON-LD', () => {
    const html = readRepoFile('index.html');

    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
    expect(title).toContain('Persona 3 Reload');

    const description = getMetaContent(html, 'name', 'description');
    expect(description).toBeTruthy();
    expect(description!.length).toBeGreaterThanOrEqual(80);

    expect(getMetaContent(html, 'name', 'robots')).toBe('index, follow, max-image-preview:large');
    expect(getMetaContent(html, 'name', 'theme-color')).toBe('#0077ff');

    expect(getLinkHref(html, 'canonical')).toBe('https://p3r-menu.minhthuan.dev/');
    expect(getLinkHref(html, 'icon')).toBe('/favicon.svg');
    expect(getLinkHref(html, 'apple-touch-icon')).toBe('/@p3r/reports/story/apple-touch-icon.png');
    expect(getLinkHref(html, 'manifest')).toBe('/site.webmanifest');

    expect(getMetaContent(html, 'property', 'og:type')).toBe('website');
    expect(getMetaContent(html, 'property', 'og:site_name')).toBeTruthy();
    expect(getMetaContent(html, 'property', 'og:url')).toBe('https://p3r-menu.minhthuan.dev/');
    expect(getMetaContent(html, 'property', 'og:title')).toBeTruthy();
    expect(getMetaContent(html, 'property', 'og:description')).toBeTruthy();
    expect(getMetaContent(html, 'property', 'og:image')).toBe(
      'https://p3r-menu.minhthuan.dev/@p3r/reports/story/og-camp-menu.jpg',
    );
    expect(getMetaContent(html, 'property', 'og:image:type')).toBe('image/jpeg');
    expect(getMetaContent(html, 'property', 'og:image:width')).toBe('1200');
    expect(getMetaContent(html, 'property', 'og:image:height')).toBe('630');
    expect(getMetaContent(html, 'property', 'og:image:alt')).toBeTruthy();

    expect(getMetaContent(html, 'name', 'twitter:card')).toBe('summary_large_image');
    expect(getMetaContent(html, 'name', 'twitter:title')).toBeTruthy();
    expect(getMetaContent(html, 'name', 'twitter:description')).toBeTruthy();
    expect(getMetaContent(html, 'name', 'twitter:image')).toBe(
      'https://p3r-menu.minhthuan.dev/@p3r/reports/story/og-camp-menu.jpg',
    );
    expect(getMetaContent(html, 'name', 'twitter:image:alt')).toBeTruthy();

    const jsonLd = getJsonLd(html);
    expect(jsonLd['@type']).toBe('WebApplication');
    expect(jsonLd.url).toBe('https://p3r-menu.minhthuan.dev/');
  });

  it('public/story/index.html has complete article SEO, Open Graph, Twitter Card, and TechArticle JSON-LD', () => {
    const html = readRepoFile('public/story/index.html');

    const description = getMetaContent(html, 'name', 'description');
    expect(description).toBeTruthy();
    expect(description!.length).toBeGreaterThanOrEqual(80);

    expect(getLinkHref(html, 'canonical')).toBe('https://p3r-menu.minhthuan.dev/story/');
    expect(getLinkHref(html, 'icon')).toBe('/favicon.svg');
    expect(getLinkHref(html, 'apple-touch-icon')).toBe('/@p3r/reports/story/apple-touch-icon.png');

    expect(getMetaContent(html, 'property', 'og:type')).toBe('article');
    expect(getMetaContent(html, 'property', 'og:url')).toBe('https://p3r-menu.minhthuan.dev/story/');
    expect(getMetaContent(html, 'property', 'og:title')).toBeTruthy();
    expect(getMetaContent(html, 'property', 'og:description')).toBeTruthy();
    expect(getMetaContent(html, 'property', 'og:image')).toBe(
      'https://p3r-menu.minhthuan.dev/@p3r/reports/story/og-story.jpg',
    );
    expect(getMetaContent(html, 'property', 'og:image:width')).toBe('1200');
    expect(getMetaContent(html, 'property', 'og:image:height')).toBe('630');

    expect(getMetaContent(html, 'name', 'twitter:card')).toBe('summary_large_image');
    expect(getMetaContent(html, 'name', 'twitter:image')).toBe(
      'https://p3r-menu.minhthuan.dev/@p3r/reports/story/og-story.jpg',
    );

    const jsonLd = getJsonLd(html);
    expect(jsonLd['@type']).toBe('TechArticle');
  });

  it('provides valid static SEO files (favicon.svg, robots.txt, sitemap.xml, site.webmanifest)', () => {
    const svg = readRepoFile('public/favicon.svg');
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox');

    const robots = readRepoFile('public/robots.txt');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Sitemap: https://p3r-menu.minhthuan.dev/sitemap.xml');

    const sitemap = readRepoFile('public/sitemap.xml');
    expect(sitemap).toContain('https://p3r-menu.minhthuan.dev/');
    expect(sitemap).toContain('https://p3r-menu.minhthuan.dev/story/');

    const manifest = JSON.parse(readRepoFile('public/site.webmanifest')) as {
      name?: string;
      short_name?: string;
      start_url?: string;
      theme_color?: string;
      icons?: Array<{ src?: string }>;
    };
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.start_url).toBe('/');
    expect(manifest.theme_color).toBeTruthy();
    const iconSrcs = (manifest.icons ?? []).map((icon) => icon.src);
    expect(iconSrcs).toContain('/favicon.svg');
    expect(iconSrcs).toContain('/@p3r/reports/story/apple-touch-icon.png');
  });
});
