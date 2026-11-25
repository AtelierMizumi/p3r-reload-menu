import { describe, expect, it } from 'vitest';
import { fonts, text } from '../../../src/generated';
import {
  layoutText,
  renderGlyphRunToTexture,
  resolveText,
} from '../../../src/render/text';

describe('2D text layout & font metrics', () => {
  it('resolves textId across BMD, DataTable, and UITextDataAsset tables', () => {
    expect(resolveText('BMD_CampSystem.SYS_PERSONA_SET')).toBe(
      text.bmd.BMD_CampSystem.SYS_PERSONA_SET,
    );
    expect(resolveText('DT_UIUseTextName.100')).toBe('No usable skills.');
    expect(resolveText('UITextDataAsset.KW_NEXT')).toBe('Go to the Next Floor');
    expect(() => resolveText('NONEXISTENT_SHEET.MISSING_KEY')).toThrow();
  });

  it('computes glyph advances honoring FSA_FontStyle presets and FontAdjustmentDataAsset', () => {
    const adjMap = new Map(
      fonts.adjustments.map((a) => [a.Value.Code, a.Value]),
    );
    const jAdj = adjMap.get('j'.charCodeAt(0))!;
    const oAdj = adjMap.get('o'.charCodeAt(0))!;
    expect(jAdj.Left_Adjustment).toBe(-1.5);
    expect(oAdj.Left_Adjustment).toBe(-1.0);
    expect(oAdj.Right_Adjustment).toBe(-1.5);

    const fixedAdvance = 12;
    const run = layoutText('Font_FOT-SkipPro-E', 'DT_UIUseTextName.100', {
      stylePreset: 'MediumStyle',
      measureAdvance: () => fixedAdvance,
    });

    const baseLegacy = fonts.assets['Font_FOT-SkipPro-E'].legacyFontSize;
    expect(run.fontFamily).toBe('FOT-SkipPro-E');
    expect(run.fontSize).toBeCloseTo(baseLegacy * fonts.styles.MediumStyle.Scale, 5);
    expect(run.widthScale).toBe(fonts.styles.MediumStyle.WidthScale);
    expect(run.columnOffset).toBe(fonts.styles.MediumStyle.ColumnOffset);
    expect(run.rowOffset).toBe(fonts.styles.MediumStyle.RowOffset);
    expect(run.text).toBe('No usable skills.');
    expect(run.glyphs.length).toBe('No usable skills.'.length);

    // Check glyph 'o' (index 1) has exact Left/Right adjustment and ColumnOffset applied
    const g0 = run.glyphs[0]; // 'N'
    const g1 = run.glyphs[1]; // 'o'
    expect(g1.char).toBe('o');
    expect(g1.leftAdjustment).toBe(oAdj.Left_Adjustment);
    expect(g1.rightAdjustment).toBe(oAdj.Right_Adjustment);
    expect(g1.x).toBeCloseTo(g0.advance + oAdj.Left_Adjustment, 5);
    expect(g1.advance).toBeCloseTo(
      fixedAdvance * run.widthScale +
        oAdj.Left_Adjustment +
        oAdj.Right_Adjustment +
        run.columnOffset,
      5,
    );
  });

  it('handles multiline BMD strings, SmallStyle/SSmallStyle, and italic offset', () => {
    const run = layoutText('Font_Amrys-Medium', 'BMD_CampSystem.SYS_KEYCONFIG_OVERWRITE', {
      stylePreset: 'SmallStyle',
      italic: true,
      measureAdvance: () => 10,
    });

    expect(run.fontFamily).toBe('Amrys-Medium');
    expect(run.italicOffset).toBe(fonts.styles.ItalicOffset);
    expect(run.lineCount).toBeGreaterThanOrEqual(2);
    const secondLineGlyph = run.glyphs.find((g) => g.line === 1);
    expect(secondLineGlyph).toBeDefined();
    expect(secondLineGlyph!.y).toBeCloseTo(run.fontSize + run.rowOffset, 5);
  });

  it('renders a GlyphRun onto a 2D canvas and returns a THREE.CanvasTexture', () => {
    const run = layoutText('Font_FOT-SkipPro-E', 'UITextDataAsset.KW_NEXT', {
      stylePreset: 'SSmallStyle',
      italic: 'PersonaStatus',
      measureAdvance: () => 14,
    });

    const drawn: Array<{ text: string; x: number; y: number }> = [];
    const ctxRecord = {
      font: '',
      fillStyle: '',
      textBaseline: '',
      save: () => {},
      restore: () => {},
      clearRect: () => {},
      translate: () => {},
      scale: () => {},
      transform: () => {},
      fillText: (ch: string, x: number, y: number) => {
        drawn.push({ text: ch, x, y });
      },
    };

    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ctxRecord,
    } as unknown as HTMLCanvasElement;

    const tex = renderGlyphRunToTexture(run, { canvas: fakeCanvas });
    expect(tex.image).toBe(fakeCanvas);
    expect(fakeCanvas.width).toBeGreaterThan(0);
    expect(fakeCanvas.height).toBeGreaterThan(0);
    expect(drawn.length).toBe(run.glyphs.length);
    expect(drawn.map((d) => d.text).join('')).toBe('Go to the Next Floor');
  });
});
