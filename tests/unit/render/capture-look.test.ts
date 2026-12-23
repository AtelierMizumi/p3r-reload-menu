import { describe, expect, it } from 'vitest';
import { TOON_FRAGMENT_SHADER } from '../../../src/render/chara3d';
import { measurements } from '../../../src/generated/measurements';

describe('Item silhouette drawn lines (RT_UI_CampSceneCapture2D, SRGB off)', () => {
  it('shows the shaded capture unencoded and tinted instead of thresholding the ink', () => {
    expect(TOON_FRAGMENT_SHADER).toContain('srgbToLinearSafe(gl_FragColor.rgb) * uItemSkinCobalt');
    expect(TOON_FRAGMENT_SHADER).not.toContain('uItemInk');
  });
});

describe('colours over the Skill head shadow', () => {
  it('uses the opaque grey read from footage', () => {
    const { colors } = measurements['skill-layout'] as unknown as { colors: { silhouetteGrey: readonly number[] } };
    const footage = [154, 163, 182].map((v) => v / 255);
    footage.forEach((v, i) => expect(Math.abs(colors.silhouetteGrey[i] - v)).toBeLessThan(0.01));
    expect(colors.silhouetteGrey[3]).toBe(1);
  });

  it('gives each screen its own hologram gradient phase', () => {
    const { backdrop } = measurements['root-layout'] as unknown as {
      backdrop: { hologramColorOffsets: Record<string, number> };
    };
    expect(backdrop.hologramColorOffsets.Top).toBeCloseTo(0.12, 6);
    expect(backdrop.hologramColorOffsets.Skill).toBeCloseTo(0.5, 6);
    expect(backdrop.hologramColorOffsets.Item).toBeUndefined();
  });
});
