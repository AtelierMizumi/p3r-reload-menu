import { describe, expect, it } from 'vitest';
import { listAlpha, QUEST_LIST, thumbHeight } from '../../../src/screens/quest/listPage';

describe('Quest list (footage f4386-4600)', () => {
  it('lets the board arrive before the rows, but only fades on a tab change', () => {
    expect(listAlpha(20, null)).toBe(0);
    expect(listAlpha(60, null)).toBe(1);
    expect(listAlpha(200, 0)).toBeGreaterThan(0);
    expect(listAlpha(200, 0)).toBeLessThan(1);
    expect(listAlpha(200, 10)).toBe(1);
  });

  it('sizes the scroll thumb by the number of scroll positions, with a floor', () => {
    expect(thumbHeight(224, 8, 7)).toBe(112);
    expect(thumbHeight(224, 60, 7)).toBe(QUEST_LIST.scrollbar.minThumb);
  });
});
