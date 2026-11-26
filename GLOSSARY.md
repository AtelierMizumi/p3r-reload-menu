# P3R Reload Menu Replica

A faithful web reconstruction of the Persona 3 Reload Camp Menu, built only from the
game's own data and from reference footage of the game.

## Menu

**Camp Menu**:
The in-game pause menu of Persona 3 Reload (engine name `Camp`, class family `Cmp*`).
_Avoid_: main menu, pause screen, start menu

**Root**:
The first screen of the Camp Menu, listing the top-level entries over the 3D protagonist.
_Avoid_: top menu, home, main

**Screen**:
One top-level destination reachable from Root (e.g. Skill, Equip, Social Link), with its own layout and background.
_Avoid_: page, view, route

**Sub-state**:
A distinct visual state inside a Screen (a list, a detail panel, a target picker, a confirm dialog).
_Avoid_: modal, sub-screen, popup

**Transition**:
The animated change between two Screens or Sub-states, including wipes, masks and character motion.
_Avoid_: page change, route animation

## Evidence

**Ground Truth**:
The combined authority of Extracted Data and Reference Footage, ranked by ADR 0002.
_Avoid_: reference, source of truth (unqualified)

**Extracted Data**:
Files our own extractor produced from the installed game's paks (JSON, textures, meshes, animations, fonts, audio).
_Avoid_: rip, dump (unqualified)

**Reference Footage**:
A registered video capture of the real game used for visual comparison and runtime measurement.
_Avoid_: reference video, recording

**Primary Footage**:
The Reference Footage `4d6x1CIgLSc` ("Pause Menu - Persona 3 Reload"), the default comparison target.

**Checkpoint**:
A footage frame chosen as a still comparison target for one Screen or Sub-state.
_Avoid_: snapshot, keyframe

**Measurement**:
A value read off Reference Footage frames (a timing, an easing sample, a position) with its frame citation.
_Avoid_: estimate, guess

**Lead**:
A claim from the legacy RE documents that has not yet been re-verified against Ground Truth.
_Avoid_: fact, finding

**Provenance**:
The record tying a rendered value or asset to the exact Extracted Data path or Reference Footage frames it came from.

**Fixture State**:
The game state shown in the menu (date, party, levels, items, Personas, links), transcribed from Reference Footage with citations.
_Avoid_: mock data, sample data, save

## Outcomes

**Gate**:
An automated pass/fail check that must hold before work is accepted.

**Verified Screen**:
A Screen or Sub-state that passes its visual and timing Gates against Reference Footage.

**Unverified-Visual Screen**:
A Screen or Sub-state built strictly from Extracted Data because no Reference Footage of it exists.

**Deviation**:
A documented, owner-visible difference from the game that the web platform forces (listed in the spec).
_Avoid_: workaround, approximation

**Blocker**:
A required input that could not be sourced; the affected element is not rendered and the gap is logged.
_Avoid_: placeholder, TODO

## Modes & Input

**Deterministic Replay**:
Frame-exact playback mode (`?replay=`) driven by integer 60 fps steps from a recorded timeline for automated visual and timing verification.
_Avoid_: test mode, headless mode

**Realtime Mode**:
Interactive live session driven by continuous wall-clock time, blended character transitions, live audio, and active user input.
_Avoid_: normal mode, live mode

**Extracted Binding**:
Controller and keyboard action mapping read directly from the game's extracted input configuration tables.
_Avoid_: raw keymap, default bindings

**Web PC Binding**:
Documented web Deviation providing ergonomic desktop keyboard and pointer controls (`Q`/`E` tab switching, `Space`/`Enter` confirm, clickable **KeyHelp** prompts) in **Realtime Mode**.
_Avoid_: custom hotkeys, PC patch

**KeyHelp**:
The contextual bottom-right prompt bar pairing action labels with active device glyphs (`_XSX` or `_Win64`), interactive by pointer in **Realtime Mode**.
_Avoid_: footer legend, button hints

## Rendering

**CaRtOp (`MB_CH_CaRtOp`)**:
Flat graphic cutout silhouette material (`ModeSihouette=true`, `UseRenderTexture=true`) that projects the live Camp Backdrop Render Target (`RT_UI_Camp_Temp1`) at screen-space UV with 2D screen gradation and zero 3D rim or directional gloss, while preserving 3D Z-buffer occlusion.

**CaFiOp (`MB_CH_CaFiOp`)**:
Unlit flat-fill Camp accessory material (`ModeSihouette=true` without render-texture projection) rendered as a solid graphic color with zero directional shading or rim light.

**CaBaOp (`MB_CH_CaBaOp`)**:
Crisp 2-tone cel-shaded Camp skin and base-mesh material using desaturated shadow tinting and hard band transitions without specular or Fresnel gloss.

**Item Silhouette**:
Three-value cobalt silhouette treatment exclusive to the Item Screen (`backdrop > skin/eyes > hair/jacket and outlines`) that preserves internal facial and hand contours.

**Camp Character Conversion (`F_camp`)**:
Deterministic transformation that converts any field character model (`PC000x`) into the Camp Menu graphic style by partitioning hair and dark garments to **CaRtOp**, bleaching skin and light shirts to stark white **CaBaOp** while preserving dark ink line-art, mapping saturated accents to flat **CaFiOp**, preserving **CaEyOp** iris color, and retargeting Camp animations with proportion-scaled prop sockets.

**OlOpCamp (`MB_CH_OlOpCamp`)**:
Inverted-hull Camp character outline pass extruded outward along back-face mesh normals (`LineWidthNear`/`LineWidthFar`).

**HeroBlur**:
Transition-only afterimage trail (`HeroBlurPrev1/2Offset`, `HeroBlurPrev1/2Alpha` from `DT_CampParamCommon`), inactive on steady-state idle frames.

**WaterLight (`Nami` / `WaterLight_a`, `WaterLight_b`)**:
Dual 30-frame animated UIM caustic wave overlays composited into `RT_UI_Camp_Temp1` over the monochrome field backdrop.
