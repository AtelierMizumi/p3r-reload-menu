/** Kept apart from the hero itself, so the page can decide what to load before loading any of it. */
export function isHeroEmbedMode(search: string): boolean {
  return new URLSearchParams(search).get('embed') === 'hero';
}
