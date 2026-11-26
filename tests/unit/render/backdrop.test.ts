import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { measurements, meta } from '../../../src/generated';
import { create2DCamera } from '../../../src/render/compositor';
import { createCampBackdrop } from '../../../src/screens/shared/backdrop';

describe('CampBackdrop WaterLight blur and Wave attenuation (BUG-SHADE-01)', () => {
  it('routes WaterLight_b and WaterLight_a through VeryWeak1 separable blur passes into RT_UI_Camp_Temp1', () => {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });

    const layers = backdrop.buildLayers(cam);
    const ids = layers.map((l) => l.id);

    expect(ids).toContain('backdrop-water-b');
    expect(ids).toContain('backdrop-water-a');
    expect(ids).toContain('backdrop-water-blur-h');
    expect(ids).toContain('backdrop-water-blur-v');

    const waterB = layers.find((l) => l.id === 'backdrop-water-b')!;
    const waterA = layers.find((l) => l.id === 'backdrop-water-a')!;
    const blurH = layers.find((l) => l.id === 'backdrop-water-blur-h')!;
    const blurV = layers.find((l) => l.id === 'backdrop-water-blur-v')!;

    expect(waterB.target).toBe('RT_UI_Camp_WaterTemp');
    expect(waterB.clear).toBe(true);
    expect(waterA.target).toBe('RT_UI_Camp_WaterTemp');
    expect(blurH.target).toBe('RT_UI_Camp_WaterBlurH');
    expect(blurH.clear).toBe(true);
    expect(blurV.target).toBe('RT_UI_Camp_Temp1');
    expect(blurV.blendMode).toBe('AddBlend');

    const waveIdx = ids.indexOf('backdrop-wave');
    const blurVIdx = ids.indexOf('backdrop-water-blur-v');
    expect(blurVIdx).toBeLessThan(waveIdx);

    backdrop.dispose();
  });

  it('attenuates waveMesh vertex color and alpha in update() from root-layout measurements', () => {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });

    const layers = backdrop.buildLayers(cam);
    const waveLayer = layers.find((l) => l.id === 'backdrop-wave')!;
    const waveMesh = waveLayer.scene!.children[0] as THREE.Mesh;

    const rootMeas = measurements['root-layout'] as {
      backdrop: {
        campInStartFrame: number;
        waveColorScale: number;
        waveOpacity: number;
        waterBlurRadiusPx: number;
        waterCompositeAlpha: number;
      };
    };

    expect(rootMeas.backdrop.waterBlurRadiusPx).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waterCompositeAlpha).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waveColorScale).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waveColorScale).toBeLessThan(1);
    expect(rootMeas.backdrop.waveOpacity).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waveOpacity).toBeLessThan(1);

    backdrop.update(rootMeas.backdrop.campInStartFrame + 10, rootMeas.backdrop.campInStartFrame);

    const colorAttr = waveMesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    expect(colorAttr).toBeDefined();
    expect(colorAttr.getX(0)).toBeCloseTo(rootMeas.backdrop.waveColorScale, 4);
    expect(colorAttr.getW(0)).toBeCloseTo(rootMeas.backdrop.waveOpacity, 4);

    const waveMat = waveMesh.material as THREE.ShaderMaterial;
    const tint = waveMat.uniforms.u_TintColor.value as THREE.Vector4;
    expect(tint.x).toBeCloseTo(rootMeas.backdrop.waveColorScale, 4);
    expect(tint.w).toBeCloseTo(rootMeas.backdrop.waveOpacity, 4);

    backdrop.dispose();
  });
});
