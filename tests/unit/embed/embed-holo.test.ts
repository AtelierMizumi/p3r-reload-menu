import { describe, expect, it } from 'vitest';
import { buildHeroLayerStack } from '../../../src/embed/hero';
import { create2DCamera } from '../../../src/render/compositor';
import { createCampBackdrop } from '../../../src/screens/shared/backdrop';
import { meta } from '../../../src/generated';

describe('embedded hero compositor', () => {
  it('composites the Camp shards over the last character layer', () => {
    const camera = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({ screenKey: 'Top', waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight', hologramRowKey: 'Top' });
    const base = backdrop.buildLayers(camera);
    const character = { ...base[0], id: 'embed-hero-chara3d' };
    try {
      expect(buildHeroLayerStack(base, [character], backdrop, camera).map(l => l.id)).toEqual([
        ...base.map(l => l.id), character.id, 'camp-hologram-multiply', 'camp-hologram-add',
      ]);
    } finally {
      backdrop.dispose();
    }
  });
});
