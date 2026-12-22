import { describe, expect, it } from 'vitest';
import { getScreenCameraConfig } from '../../../src/render/chara3d';
import { SL_MEAS } from '../../../src/screens/sociallink/data';
import {
  clampArcanaIndex,
  resolveTarotAnimKeys,
  resolveTarotClipKey,
  resolveTarotClipTime,
  resolveTarotFrontTexKey,
  resolveTarotRootTransform,
} from '../../../src/embed/tarotCard';

describe('embed tarot card (Pp2001, held by Makoto on the social link screen)', () => {
  it('clamps the arcana index into the measured card range and treats junk as the first card', () => {
    const count = SL_MEAS.arcanaEntries.length;
    expect(count).toBeGreaterThan(1);
    expect(clampArcanaIndex(0, count)).toBe(0);
    expect(clampArcanaIndex(count + 5, count)).toBe(count - 1);
    expect(clampArcanaIndex(-3, count)).toBe(0);
    expect(clampArcanaIndex(2.7, count)).toBe(2);
    expect(clampArcanaIndex('x', count)).toBe(0);
    expect(clampArcanaIndex(Number.NaN, count)).toBe(0);
  });

  it('resolves each arcana to its own front texture from the game tarot mapping', () => {
    const first = resolveTarotFrontTexKey(0);
    const sixth = resolveTarotFrontTexKey(5);
    expect(first).toBe(
      `${SL_MEAS.tarot3d.frontTexPrefix}${SL_MEAS.arcanaEntries[0].tarotIndex}${SL_MEAS.tarot3d.frontTexExt}`,
    );
    expect(sixth).not.toBe(first);
    expect(sixth).toMatch(/T_Pp2001_030_0005\.png$/);
  });

  it('uses the list clips in list pose and the detail clips in detail pose, as the game does', () => {
    expect(resolveTarotAnimKeys('list')).toEqual({
      start: SL_MEAS.tarot3d.animListStart,
      loop: SL_MEAS.tarot3d.animListLoop,
    });
    expect(resolveTarotAnimKeys('detail')).toEqual({
      start: SL_MEAS.tarot3d.animCommuStart,
      loop: SL_MEAS.tarot3d.animCommuLoop,
    });
  });

  it('plays the card start clip until the character start has finished, then the loop', () => {
    expect(resolveTarotClipKey(0, 30, 'start', 'loop')).toBe('start');
    expect(resolveTarotClipKey(29, 30, 'start', 'loop')).toBe('start');
    expect(resolveTarotClipKey(30, 30, 'start', 'loop')).toBe('loop');
  });

  it('converts frames since the clip start into seconds at the game frame rate', () => {
    expect(resolveTarotClipTime(120, 60, 60)).toBe(1);
    expect(resolveTarotClipTime(10, 60, 60)).toBe(0);
  });

  it('places the card with the social link screen transform so it moves with Makoto', () => {
    const cfg = getScreenCameraConfig('socialLink');
    const cm = SL_MEAS.screen.cmPerMeter;
    const t = resolveTarotRootTransform();
    expect(t.position).toEqual([cfg.charaPos.X / cm, cfg.charaPos.Z / cm, -cfg.charaPos.Y / cm]);
    expect(t.rotation[1]).toBeCloseTo((-cfg.charaRot.Yaw * Math.PI) / 180, 10);
  });
});
