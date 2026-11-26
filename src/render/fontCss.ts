/**
 * CSS font-family list for canvas `ctx.font`. Named families are quoted and always get a
 * generic fallback, so a not-yet-loaded face degrades to sans-serif instead of the browser default (Serif).
 * Generic names stay bare.
 */
export function cssFontFamily(family: string): string {
  return family === 'sans-serif' ? family : `"${family}", sans-serif`;
}
