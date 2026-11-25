# Two-pass CaRtOp character silhouette, inverted-hull OlOpCamp outlines, and animated WaterLight backdrop

## Context

Initial Camp Screen implementations rendered character `CaRtOp` materials (`MI_PC0051_C002_00_CaRtOp`, `MI_PC0051_H000_00_CaRtOp`) as opaque dark-blue fills, left `HeroBlur` permanently active on idle frames (causing multi-ghost afterimages), used minimal `FrontSide` outline extrusion (`OlOpCamp`), attenuated `WaterLight_a/b` by `NamiAlpha = 0.05` twice with linear-vs-sRGB mismatches, and compensated with per-screen 2D crop/clip hacks (e.g. diagonal `CHARA_MASK_FRAG` cuts and 3-shard quads in `quest`).

## Decision

1. **True 2-pass UE4-style `CaRtOp`**: Sample the live Camp backdrop Render Target (`RT_UI_Camp_Temp1` / final composited backdrop) using `ScreenAlignedUVs` (`gl_FragCoord.xy / uViewportSize`), combine with per-screen `DT_CampCharaLookAdjust` shading, and preserve real 3D Z-buffer occlusion (`depthTest: true, depthWrite: true`) so masked hair/jacket cut out solid faces/hands while revealing the classroom + water caustics even across 2D white wedges. Never fake this with simple `alpha = 0` cutouts.
2. **Crisp inverted-hull `OlOpCamp`**: Extrude `MI_PC0051_OlOpCamp` / `MB_CH_OlOpCamp` along normals at visible distance-calibrated width with proper winding (`BackSide` / inverted hull).
3. **Transition-only `HeroBlur`**: Default `heroBlurStrength = 0` on steady-state idle frames so no static triple-ghost trails appear unless an explicit transition pulse activates them.
4. **Faithful `WaterLight_a/b` and Monochrome colorspace**: Fix sRGB-to-linear `toDirectRgb` conversion and remove double attenuation so the dual 30-frame animated UIM water caustic overlays render crisply over the cobalt field backdrop.
5. **No per-screen character crop/clip hacks**: Remove all diagonal `CHARA_MASK_FRAG` clipping and `quest` 3-shard cutout polygons.
