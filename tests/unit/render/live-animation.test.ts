import { describe, expect, it } from 'vitest';
import { characters, measurements } from '../../../src/generated';
import { resolveClipTimeSec } from '../../../src/render/chara3d';

const anims = characters.players.PC0051.anims as Record<
  string,
  { numFrames: number; framesPerSecond: number; durationSec: number }
>;

describe('character clip time', () => {
  it('holds the last pose of a one-shot clip instead of rewinding to its first frame', () => {
    const id = 'A_PC0051_UIA0003_BASE_CampSkillStart';
    const def = anims[id]!;
    const end = def.durationSec * 60;
    for (const late of [0, 1, 5, 40, 600]) {
      const t = resolveClipTimeSec(id, end + late, 0, def);
      expect(t).toBeLessThan(def.durationSec);
      expect(t).toBeGreaterThan(def.durationSec - 1 / 60);
    }
  });

  it('never moves a one-shot clip backwards, whatever the frame spacing', () => {
    const id = 'A_PC0051_UIA0001_BASE_CampTopStart';
    let last = -1;
    for (let f = 0; f < 600; f += 0.37) {
      const t = resolveClipTimeSec(id, f, 0, anims[id]!);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
  });

  it('repeats idle loops', () => {
    for (const id of ['A_PC0051_UIA0002_BASE_CampTopLoop', 'A_PC0051_UIA0024_BASE_SYSTEMTOPLOOP']) {
      const def = anims[id]!;
      expect(resolveClipTimeSec(id, def.durationSec * 60 + 30, 0, def)).toBeCloseTo(0.5, 3);
    }
  });

  it('lets every entry clip finish before its idle loop starts', () => {
    const m = measurements as unknown as Record<string, Record<string, Record<string, unknown>>>;
    const systemTop = m['system-layout']!.systemTop!.hero as Record<string, unknown>;
    const config = m['system-layout']!.config!.hero as Record<string, unknown>;
    const pairs: ReadonlyArray<readonly [unknown, unknown]> = [
      [m['quest-layout']!.hero!.animIn, m['quest-layout']!.hero!.animInFrames],
      [m['equip-layout']!.chara!.entryAnim, m['equip-layout']!.chara!.entryAnimFrames],
      [systemTop.animIn, systemTop.animInFrames],
      [config.animIn, config.animInFrames],
      [config.animBgmIn, config.animBgmInFrames],
      ['A_PC0051_UIA0001_BASE_CampTopStart', m['root-layout']!.backdrop!.charaStartAnimFrames],
      ['A_PC0051_UIA0003_BASE_CampSkillStart', m['skill-layout']!.backdrop!.charaStartAnimFrames],
      ['A_PC0051_UIA0005_BASE_CampItemStart', m['item-layout']!.hero!.startAnimFrames],
    ];
    for (const [clip, frames] of pairs) {
      expect(frames, String(clip)).toBe(Math.round(anims[String(clip)]!.durationSec * 60));
    }
  });
});
