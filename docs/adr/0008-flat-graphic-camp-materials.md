# 0008 — Flat graphic Camp character materials and universal `PC000x -> Camp` conversion (`F_camp`)

- **Status:** Accepted (owner-approved via `/grill-with-docs` Rounds 1–2 on 2026-11-26; refines [ADR 0005](0005-camp-character-cartop-and-backdrop-pipeline.md)).

## Context

Applying 3D Fresnel rim highlights (`0.12` / `0.04`), directional `N·L` shading (`rtShade`), and soft `smoothstep` cel bands with saturated cyan `ShadowColor` produced plastic 3D volume on hair, jackets, accessories, and hands that contradicts Persona 3 Reload's flat graphic Camp aesthetic; meanwhile `uItemSilMode` crushed face, hair, and outlines into a single near-black band, `OlOpCamp` paired `uOutlineSign = -1` with `THREE.FrontSide`, and non-Makoto characters (`PC0005` Mitsuru) lacked a general formula to convert Field `Fu*Mk` assets into authentic Camp graphic cutouts.

## Decision

1. **`CaRtOp`:** Sample `RT_UI_Camp_Temp1` via `ScreenAlignedUVs` with 2D vertical screen gradation (`GradationColorA/B`) only — zero Fresnel rim, zero directional `N·L` shading, while keeping 3D depth occlusion.
2. **`CaFiOp`:** Render Camp accessories (`ModeSihouette=true` without render-texture projection) as 100% unlit flat `FillColor` with zero `celTint` or Fresnel rim.
3. **`CaBaOp` & `OlOpCamp`:** Render skin and hands with a crisp hard-stepped 2-tone cel band, zero Fresnel rim, and material `ShadowColorDesaturation` (`0.5`) applied to `ShadowColor`; render `OlOpCamp` on `THREE.BackSide` extruded outward along vertex normals (`uOutlineSign = +1` on `BackSide` or verified winding per mesh).
4. **`Item Silhouette`:** Maintain three distinct flat cobalt/navy luminance tiers (`backdrop > skin/eyes > hair/jacket and OlOpCamp outlines`) so facial features and fingers remain legible on the Item Screen.
5. **Universal `F_camp(PC000x)` Conversion Formula:** Convert any Field character (`PC0002..PC0010`, starting with `PC0005` Mitsuru in Playground) into the Camp Menu graphic style without hand-authored textures by:
   - Routing `H000` (`FuHaMk` hair) to **`CaRtOp`** (theme-tinted screen-aligned backdrop cutout).
   - Routing `F000` face & `FuSkMk` skin to **`CaBaOp` with procedural Camp albedo bleaching** (remapping warm skin tones to `#FFFFFF` paper white while preserving dark ink line-art for brows/lashes/lips in monochrome grey).
   - Partitioning `FuBaMk` costume surfaces by `ColorTex` HSV `(Luminance L, Saturation S)`: dark outer garments (`L < 0.42`, low `S`) -> **`CaRtOp`** backdrop cutout; white shirts/blouses (`L >= 0.58`, `S < 0.22`) -> bleached **`CaBaOp`** `#FFFFFF`; high-chroma signature accents (`S >= 0.25`, e.g. ribbons/armbands) -> flat unlit **`CaFiOp`**.
   - Preserving **`CaEyOp`** (`FuEyMk` / `ModeEye`) full iris saturation, retargeting `PC0051` Camp animations onto `BaseSkelton` with limb rest-lengths preserved, and scaling `Jnt_C_Head_00` / `Jnt_C_Spine02` prop sockets by character bone/head bounds ratios.
