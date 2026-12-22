import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { measurements, sprites } from '../../../src/generated';
import {
  createCharaBlitMaterial,
  setCharaBlitShadow,
  setCharaBlitShadowSurfaceMask,
  type CharaDropShadowConfig,
} from '../../../src/render/charaBlit';
import { createSpriteBatch } from '../../../src/render/spr';
import { drawKeyHelpBar, drawSpriteWithShadow } from '../../../src/screens/shared/keyhelp';

describe('Global Hard Drop Shadow (BUG-SHADE-02)', () => {
  it('configures drop shadow and hero mask uniforms on createCharaBlitMaterial without magic numbers', () => {
    const equipMeas = measurements['equip-layout'] as {
      chara: {
        clipTopX: number;
        clipBotX: number;
        clipFeather: number;
        dropShadow: CharaDropShadowConfig;
      };
    };

    expect(equipMeas.chara.dropShadow.enabled).toBe(true);
    expect(equipMeas.chara.dropShadow.offsetX).toBeGreaterThan(0);

    const mat = createCharaBlitMaterial({
      clipTopX: equipMeas.chara.clipTopX,
      clipBotX: equipMeas.chara.clipBotX,
      clipFeather: equipMeas.chara.clipFeather,
      dropShadow: equipMeas.chara.dropShadow,
    });

    expect(mat.uniforms.uShadowEnabled.value).toBe(1);
    expect((mat.uniforms.uShadowOffsetPx.value as THREE.Vector2).x).toBeCloseTo(
      equipMeas.chara.dropShadow.offsetX,
      4,
    );
    expect((mat.uniforms.uShadowOffsetPx.value as THREE.Vector2).y).toBeCloseTo(
      equipMeas.chara.dropShadow.offsetY,
      4,
    );
    expect(mat.uniforms.uShadowOpacity.value).toBeCloseTo(equipMeas.chara.dropShadow.opacity, 4);
    expect(mat.fragmentShader).toContain('uHeroMaskTex');
    expect(mat.fragmentShader).toContain('uShadowOffsetPx');
    expect(mat.fragmentShader).toMatch(/chara\.rgb\s*\/\s*chara\.a/);

    setCharaBlitShadow(mat, null);
    expect(mat.uniforms.uShadowEnabled.value).toBe(0);

    mat.dispose();
  });

  it('draws shadow sprite before foreground sprite in drawSpriteWithShadow and drawKeyHelpBar', () => {
    const batch = createSpriteBatch();
    const spr = sprites.SPR_UI_Camp.frames['0'][176]!;
    const rootMeas = measurements['root-layout'] as {
      colors: { white: [number, number, number, number]; helpShadow: [number, number, number, number] };
      keyhelp: { shadowOffsetX: number; shadowOffsetY: number };
    };

    // Footage: the outline is baked into the KeyHelp glyphs, so the bar's shadow sits exactly behind them.
    expect(rootMeas.keyhelp.shadowOffsetX).toBe(0);
    expect(rootMeas.keyhelp.shadowOffsetY).toBe(0);
    const offset = { x: 3, y: 2 };

    drawSpriteWithShadow(
      batch,
      spr,
      { x: 100, y: 200, color: rootMeas.colors.white },
      {
        color: rootMeas.colors.helpShadow,
        offsetX: offset.x,
        offsetY: offset.y,
      },
    );

    const meshGroup = batch.buildMeshes(() => null);
    expect(meshGroup.children.length).toBeGreaterThan(0);
    const mesh = meshGroup.children[0] as THREE.Mesh;
    // 2 quads = 8 vertices (shadow quad first, foreground quad second)
    const pos = mesh.geometry.getAttribute('position');
    expect(pos.count).toBe(8);
    expect(pos.getX(0) - pos.getX(4)).toBeCloseTo(offset.x, 4);
    expect(Math.abs(pos.getY(0) - pos.getY(4))).toBeCloseTo(offset.y, 4);

    const khBatch = createSpriteBatch();
    drawKeyHelpBar(khBatch, [{ button: 'B', label: 'confirm' }]);
    const khGroup = khBatch.buildMeshes(() => null);
    // 1 button (on Button sheet) + 1 label (on Keyhelp_Camp sheet), each with shadow + foreground = 16 vertices total
    const totalVertices = khGroup.children.reduce(
      (sum, child) => sum + (child as THREE.Mesh).geometry.getAttribute('position').count,
      0,
    );
    expect(totalVertices).toBe(16);
  });
});

describe('character surface-masked drop shadow', () => {
  it('masks character drop shadow to a white-surface mask texture when provided', () => {
    const mat = createCharaBlitMaterial();
    expect(mat.uniforms.uHasShadowSurfaceMask.value).toBe(0);
    expect(mat.uniforms.uShadowSurfaceMaskTex.value).toBeNull();

    const maskTex = new THREE.Texture();
    setCharaBlitShadowSurfaceMask(mat, maskTex);
    expect(mat.uniforms.uHasShadowSurfaceMask.value).toBe(1);
    expect(mat.uniforms.uShadowSurfaceMaskTex.value).toBe(maskTex);

    setCharaBlitShadowSurfaceMask(mat, null);
    expect(mat.uniforms.uHasShadowSurfaceMask.value).toBe(0);
    expect(mat.uniforms.uShadowSurfaceMaskTex.value).toBeNull();

    expect(mat.vertexShader).toContain('vScreenUv');
    expect(mat.fragmentShader).toContain('uShadowSurfaceMaskTex');
    expect(mat.fragmentShader).toContain('texture2D(uShadowSurfaceMaskTex, vScreenUv)');
    expect(mat.fragmentShader).toContain('surfaceMaskSample.r * surfaceMaskSample.a');
    expect(mat.fragmentShader).toMatch(/surfaceMask\s*\*/);

    mat.dispose();
  });
});
