import { describe, expect, it } from 'vitest';
import { buildHeroLayerStack } from '../../../src/embed/hero';
import { create2DCamera } from '../../../src/render/compositor';
import { createCampBackdrop } from '../../../src/screens/shared/backdrop';
import { meta } from '../../../src/generated';

describe('embedded hero compositor', () => {
  it('composites the Camp shards under the character and white wedge, so they show only through transparent parts', () => {
    const camera = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({ screenKey: 'Top', waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight', hologramRowKey: 'Top' });
    const base = backdrop.buildLayers(camera);
    const character = { ...base[0], id: 'embed-hero-chara3d' };
    try {
      // Footage root idle (frame 520): shards appear on the blue ground and at the character edge, never over
      // the white skin, hair or wedge. Shards therefore sit between the backdrop and the foreground layers.
      expect(buildHeroLayerStack(base, [], [character], backdrop, camera).map(l => l.id)).toEqual([
        ...base.map(l => l.id), 'camp-hologram-multiply', 'camp-hologram-add', character.id,
      ]);
    } finally {
      backdrop.dispose();
    }
  });
});
