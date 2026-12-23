import { describe, expect, it } from 'vitest';
import { params } from '../../../src/generated';
import { charaShadowOffset } from '../../../src/screens/shared/charaShadow';

type Row = Record<string, unknown>;
const item = params.DT_CampParamItem.NewRow as Row;
const skill = params.DT_CampParamSkill.NewRow as Row;

describe('character shadow slides out from behind the character', () => {
  it('Item: hidden until f608 (20 frames), rests up-left of Makoto 40 frames later', () => {
    expect(charaShadowOffset(item, 'Item', 19)).toBeNull();
    const first = charaShadowOffset(item, 'Item', 21)!;
    expect(first.x).toBeLessThan(0);
    expect(first.x).toBeGreaterThan(-90);
    expect(charaShadowOffset(item, 'Item', 60)).toEqual({ x: -90, y: -110 });
    expect(charaShadowOffset(item, 'Item', 500)).toEqual({ x: -90, y: -110 });
  });

  it('Skill: hidden until 46 frames, rests below the head 20 frames later', () => {
    expect(charaShadowOffset(skill, 'Skill', 45)).toBeNull();
    expect(charaShadowOffset(skill, 'Skill', 66)).toEqual({ x: 10, y: 170 });
  });
});
