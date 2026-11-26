---
title: "Từ .pak gốc đến 60 FPS WebGL2: Hành trình tái dựng menu 3D Persona 3 Reload và bộ chuyển đổi Mitsuru F_camp"
status: queued-for-main-blog
target_site: https://blog.minhthuan.dev
live_showcase: https://p3r-menu.minhthuan.dev/story/
live_app: https://p3r-menu.minhthuan.dev/
live_playground: https://p3r-menu.minhthuan.dev/?mode=playground
source_revision: 058fb24
verified_on: 2026-11-27
lang: vi-VN
tags: [webgl2, threejs, reverse-engineering, shaders, persona3reload, cloudflare-workers, r2, web-audio, ai-agents]
---

# Kịch Bản Bài Blog Độc Lập (Queue Blueprint): `p3r-reload-menu` Từ A Đến Z

> **Ghi chú biên tập (`queued-for-main-blog`):** Đây là kịch bản chuẩn hóa theo `blog-article-authoring` để xếp hàng xuất bản lên `blog.minhthuan.dev`. Phiên bản trình diễn web hoàn chỉnh đi kèm trực tiếp với sản phẩm được phục vụ tại [`/story/`](https://p3r-menu.minhthuan.dev/story/).

---

## Mở Bài — Hook: Câu Hỏi Táo Bạo & Demo Sống

- **Không mở bằng danh sách phạm vi.** Mở thẳng vào hai ảnh chụp thực tế đặt cạnh nhau: **Makoto Blue (`PC0051`)** ở `/` và **Mitsuru Kirijo Crimson (`PC0005` qua bộ chuyển đổi `F_camp`)** ở `/?mode=playground`, kèm lời mời người đọc mở hai tab trực tiếp để tự bấm phím, lia chuột và nghe nhạc nền.
- **Câu hỏi trung tâm:** *Liệu có thể bê nguyên menu Pause/Camp 3D của Persona 3 Reload lên trình duyệt ở mức 60 FPS không một magic number tự bịa, rồi chế thêm một bộ chuyển đổi shader tổng quát để đưa một nhân vật vốn chỉ có mô hình Field PBR như Mitsuru Kirijo vào làm nhân vật chính?*
- **Khung Clean-Room (`ADR 0001`):** Dự án là nghiên cứu kỹ thuật phi thương mại; mã nguồn trên Git không chứa bất kỳ file nhị phân game gốc hay `src/generated/` nào; toàn bộ tài nguyên trích xuất cục bộ từ bản game hợp pháp của tác giả.
- **Trích dẫn xương sống (`ADR 0003`):**
  > *"Application code under `src/` (except `src/generated/`) may not contain color literals or numeric literals outside `{-1, 0, 1, 2, 3, 4}`."*
- **Hình minh họa Mở bài:** `/@p3r/reports/story/hero-makoto-root.webp` + `/@p3r/reports/story/hero-mitsuru-fcamp.webp`.

---

## Hồi 1 — Clean-Room & Bản Đồ 4,721 "Giấy Khai Sinh" Từ `.pak`

- **Vấn đề:** Tái dựng UI giàu chi tiết như P3R bằng "cảm giác mắt" chắc chắn sẽ lệch góc nghiêng đa giác, sai nhịp easing (`CurveUp2`) hoặc lẫn lộn bảng màu.
- **Kiến trúc `ADR 0002` (Phân cấp nguồn sự thật):** `.pak` (`DT_CampParam*`, `BMD`, `PLG`, `UIM`, `SPR`, `GLB`) > đo đạc trên footage 60 FPS (`data/measurements/*.json`) > giá trị dẫn xuất có khai báo DAG.
- **Sơ đồ 1 (Flowchart):** `UE .pak + Footage Reference → Extractor / Python Pipeline → data/measurements/*.json → pnpm gen → src/generated/ + provenance.json ← tests/gates/`.
- **Lệnh & output thực tế:**
  ```bash
  pnpm gen
  # Generated /home/thuanc177/Projects/Apps/p3r-reload-menu/src/generated:
  # 4721 provenance records (pak=3749, footage=827, derived=145),
  # 237 BMDs (7251 strings), 45 input bindings, 977 assets
  ```
- **Điểm quyết định kỹ thuật:** Cổng `tests/gates/no-magic-values.test.ts` biến kỷ luật thẩm mỹ thành lỗi compile/test ngay lập tức mỗi khi lập trình viên (hoặc AI Agent) lén gõ một con số hay mã hex cứng vào `src/`.

---

## Hồi 2 — Cuộc Chiến 60 FPS: Diệt Sạch Shader & VBO Churn Trên WebGL2

- **Tình huống thực tế:** Chỉ đứng yên ở màn hình chính mà WebGL2 vẫn liên tục gọi `gl.compileShader` và `gl.createBuffer`. Nguyên nhân:
  1. `applyBlendState` trong `src/render/compositor.ts` gán `material.needsUpdate = true` kể cả khi `blending` và `transparent` không đổi.
  2. `SpriteBatch` cấp phát/hủy geometry theo từng frame thay vì dùng dynamic VBO.
  3. `waterLight` trong `Calendar` & `Root` tráo 30 `BufferGeometry` UIM rời rạc across 180 frames đầu, khiến driver Lazy-compile buffer tới tận giây thứ 3.
  4. `loadTextureImage` và `THREE.TextureLoader` tải trùng asset `/@p3r/` giữa lớp UI preload và `chara3d.ts`.
- **TDD cho hiệu năng (`e2e/diagnostics.spec.ts` / `pnpm test:diag`):** Viết bài test Playwright monkey-patch thẳng `HTMLCanvasElement.prototype.getContext` (`compileShader`, `linkProgram`, `createBuffer`, `deleteBuffer`) để đặt chuẩn RED → GREEN trước khi sửa.
- **Code listing ngắn (`applyBlendState`):** Chỉ đặt `material.needsUpdate = true` khi `blending` hoặc `transparent` thực sự đổi, còn thay đổi stencil giữ nguyên shader program.
- **Giải pháp tổng lực:**
  - `SpriteBatch` + `createPooledUimGeometry` cập nhật đỉnh qua `gl.bufferSubData` (`THREE.DynamicDrawUsage`) + `guardPooledDispose` bảo vệ VBO khỏi vòng dọn transient scene.
  - `preserveDrawingBuffer: mode === 'deterministic'` (tắt hẳn ở Realtime với `currentDpr = 1`) và khóa render steady-state bằng `lastSteadyUiKey`.
  - `characterAssetPool` cấp module chia sẻ chung Promise với `loadTextureImage` (`0` request `/@p3r/` trùng lặp qua 10 màn) + Service Worker `public/sw.js` hai kho cache (`p3r-immutable-assets-v1` + `p3r-app-shell-v1`) + huy hiệu `LOADING...` chỉ hiện khi chờ lạnh `> 120 ms`.

---

## Hồi 3 — Giải Mã Shader Phẳng (`ADR 0008`) & Phép Biến Hình `F_camp(PC000x)` Cho Mitsuru

- **Vấn đề thị giác:** Vì sao bàn tay Makoto từng dính "mảng bóng nhựa xanh" và khuôn mặt mất đường nét? Vì PBR/phong mặc định nhồi Fresnel rim và `N·L` liên tục lên vật liệu vốn được Atlus thiết kế phẳng như tranh minh họa (`CaRtOp`, `CaBaOp`, `CaFiOp`).
- **Quy tắc `ADR 0008`:**
  - Tắt sạch Fresnel rim & đổ bóng `N·L` trên `CaRtOp` / `CaFiOp`.
  - Áp dụng cel 2-tone sắc cạnh kèm `ShadowColorDesaturation = 0.5` trên `CaBaOp`.
  - Ép `OlOpCamp` / `OlMk` dùng `THREE.BackSide` (`uOutlineSign = 1`) cho viền inverted-hull hướng ra ngoài.
  - Tách 3 tầng sắc độ cobalt truyền thẳng qua `CHARA_MASK_FRAG` ở màn `Item` để lộ rõ ánh mắt và khớp ngón tay Makoto (`/@p3r/reports/story/item-cobalt-silhouette.webp`).
- **Bộ chuyển đổi vạn năng `F_camp(PC000x)` trong `classifyCampMaterial`:**
  - `PC0005` Mitsuru Kirijo không có asset Camp gốc, chỉ có vật liệu Field (`FuHaMk`, `FuSkMk`, `FuBaMk`).
  - Phân tích theo HSL trong fragment shader: tóc (`FuHaMk`) & vải tối (`L < 0.42`) → `CaRtOp` khoét nền lớp học nhuộm màu theo theme; da/sơ mi sáng (`L >= 0.58, S < 0.22`) → tẩy trắng `#FFFFFF` giữ nét line-art; phụ kiện bão hòa (`S >= 0.25`) → mảng phẳng `CaFiOp`; giữ nguyên màu mắt đỏ thẫm `CaEyOp`.
  - Retarget animation từ bộ xương `PC0051` bảo toàn độ dài xương gốc (`PC0005` cao hơn Makoto) và gắn hai phụ kiện tách từ Makoto (`Prop_Headphones.glb`, `Prop_MP3Player.glb`) qua `src/render/props.ts`.
- **Cú bắt lỗi bằng mắt đắt giá:** Lần đầu xem ảnh `kirijo-camp-top.png`, tóc Mitsuru bị chiếu nền **xanh lam** giữa màn hình **đỏ thẫm** vì `uThemeTint` trong `backdrop.ts` được áp ở pass cuối (`target: null`) *sau* `BACKDROP_FINAL_TARGET` mà `CaRtOp` đọc vào. Tách thêm pass `backdrop-theme-blit` đổ thẳng vào `BACKDROP_FINAL_TARGET` đã giải quyết dứt điểm.
- **Sơ đồ 2:** `RT_UI_Camp_HoloRaw → backdrop-theme-blit → BACKDROP_FINAL_TARGET → CharaStage (CaRtOp/CaBaOp/OlOp) → Compositor`.
- **Hình minh họa:** `/@p3r/reports/story/item-cobalt-silhouette.webp`, `/@p3r/reports/story/mitsuru-system-config.webp`.

---

## Hồi 4 — Cảm Giác "Đã Tay": Âm Thanh `osu!lazer`, Input PC & Hoàn Thiện 10 Màn Hình

- **Âm thanh kiểu `osu!lazer` (`src/audio/engine.ts`):**
  - Chuỗi node: `AudioBufferSource → BiquadFilterNode (lowpass) → bgmDuckGain → bgmGain → masterGain → destination`.
  - Khi cửa sổ/tab mất focus (`blur` / `visibilitychange`), `applyFocusDuckingRamp` trượt mượt âm lượng BGM xuống `unfocusedDucking` (`25%`) và hạ tần số cắt từ `20000 Hz → 900 Hz` trong `0.32s`, khi quay lại tab trượt về `20000 Hz` trong `0.28s` — lưu tùy chỉnh vào `localStorage` và chỉnh trực tiếp trên thanh trượt `System → Config → Sound Settings`.
- **Input PC & Animation mượt:**
  - Khóa chuột/wheel/`contextmenu` vào đúng `<canvas>`, deadzone `4 px`, map keycap thật `_Win64` (`[Enter]`, `[Back]`, `[Q]`, `[E]`, `[F]`, `[R]`, `[Z]`, `[C]`, `[V]`) tự động chuyển sang `_XSX` khi phát hiện Gamepad.
  - Chuyển Realtime sang `AnimationMixer.update(dt)` + `crossFadeTo(0.16s)`, gán `startFrame` sau khi clip tải xong (xóa sạch rubber-band) và cắt bỏ bone track rỗng `Holster`/`Attach`/`TarotCard` (`0` cảnh báo `THREE.PropertyBinding`).
- **Điểm nhấn 10 màn hình:** Sửa luồng 3 bước `Skill`/`Item` hồi HP/SP thật, tách chữ `Temperance`/`Seiryu` + điền skill từ `DatPersonaGrowthDataAsset`, giữ tháng `1/2010` trên `Calendar`, và quét sạch `0` font serif sang Camp Sans (`FOT-SkipPro-E`).
- **Hình minh họa:** `/@p3r/reports/story/stats-character-detail.webp`, `/@p3r/reports/story/persona-seiryu-status.webp`, `/@p3r/reports/story/sociallink-mitsuru-detail.webp`.

---

## Hồi 5 — Thiết Kế "Đường Ray" Cho AI Agent Chạy AFK Không Vỡ Kiến Trúc

- **Thực tế vận hành:** Chủ nhân AFK hoàn toàn từ `HEAD = c708252` qua 4 Wave đến khi deploy xong live. Bí quyết để Agent không tự phá hỏng codebase là ba lớp đường ray:
  1. **Hiến pháp bất biến:** 8 ADR (`0001`–`0008`) + 6 Gate (`provenance`, `shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`).
  2. **Chia nhỏ & Song song hóa sạch:** Wave 3 tách **3 Subagent** chạy đồng thời trên 3 Git worktree cô lập (`3A: equip/skill/item`, `3B: stats/persona`, `3C: system/quest/calendar/sociallink`) với tập file 100% không giao nhau → merge về `main` đạt `0` xung đột.
  3. **Tự nhìn lại bằng mắt (Visual Self-Check):** Xuất video `debug-walkthrough.webm` (`120.99 MiB`, `1920x1080`) kèm 13 ảnh QA tĩnh rồi đọc lại từng ảnh — chính bước này bắt sống 4 lỗi thật mà unit test không thể thấy (`Temperance`/`ATTACK TYPE` chạm thanh phân cách ở `stats.characterDetail`, cụm `Guide` đứng im trong `equip.detailCompare`, `[V] Background` trên `persona.status` còn hiện icon D-pad, và đáy modal `quest.detail` chạm chữ gợi ý).
- **Sơ đồ 3:** `Wave 1–2 (Core Engine/Shader) → Wave 3 (3 Worktree Subagents 3A/3B/3C) → Merge main → Wave 4 (Gates + Video QA + Visual Check + Live Deploy)`.

---

## Hồi 6 — 942 MiB Asset Lên Cloudflare Free Tier & Cú Bắt Lỗi Mạng Thật

- **Kiến trúc 0 đồng (`ADR 0006`):** `1,223` runtime asset (`942.36 MiB` — nằm gọn trong 10 GB R2 Free Tier và 0 phí egress), Worker dùng `caches.default` + `Cache-Control: public, max-age=31536000, immutable`, cộng Service Worker ở trình duyệt.
- **Lỗi chỉ lộ ra trên mạng thật:** Cục bộ `127.0.0.1` mọi thứ tức thì, nhưng khi soi 4 ảnh chụp live từ `https://p3r-menu.minhthuan.dev/?mode=playground`, hai màn `skill` và `system.config` lại bị dính huy hiệu `LOADING...`. Lý do: `scheduleBackgroundPrefetch` ở giây `0.25` đang kéo trước bộ mesh `PC0051` khiến trình duyệt bị nghẽn băng thông khi người dùng đang mở `PC0005` Mitsuru.
- **Khắc phục:** Đổi sang `getPlaygroundState().characterId` và tạm nhường mỗi khi `awaitingPreloadFor !== null`, sau đó bổ sung tự động kiểm tra `bundleMatchesLocalDist` + `/sw.js` + `/story/` vào `scripts/verify-cloudflare-live.mjs`.

---

## Kết Bài & Verification Snapshot

- **Điều mang về:** Để làm đồ họa web phức tạp hay giao tác vụ dài cho AI Agent mà vẫn giữ chất lượng cao, đừng dùng "nỗ lực thủ công" làm hàng rào — hãy biến thẩm mỹ thành assertion (`no-magic-values`, `compileShader === 0`, `Visual Inspection Loop`).
- **Môi trường & kết quả kiểm chứng thật (bổ sung commit cuối sau khi hoàn tất `/story/`):**
  - Môi trường: `Node v26.13.1`, `pnpm 12.22.0`, `uv 0.13.9`.
  - Chuỗi kiểm định ở `058fb24`: `pnpm gen` (`4,721` provenance records), `pnpm exec tsc --noEmit` (`0` lỗi), `pnpm test` (`37/37` files, `148/148` tests), `pnpm test:gates` (`6/6`), `pnpm test:diag` (`2/2`), `uv run --project pipeline pytest` (`35/35`), `verify-cloudflare-live.mjs` (`168/168` Cold & `52/52` Warm `CF-Cache-Status: HIT`, `0` lỗi).
