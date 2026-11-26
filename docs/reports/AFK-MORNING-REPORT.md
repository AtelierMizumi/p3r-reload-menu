# Báo Cáo Phiên AFK Qua Đêm (`afk/2026-11-26`)

> **Trạng thái tổng quan:** Hoàn thành toàn bộ Phase 0, Phase 1 và Phase 2 trên nhánh cục bộ `afk/2026-11-26`, đã đồng bộ asset lên Cloudflare R2 và deploy live Worker version `3580ae82-eec7-4f01-b3f5-96e739329970` tại `https://p3r-menu.minhthuan.dev/` và `https://p3r-menu.minhthuan.dev/?mode=playground`. **Chưa `git push`**, nhánh `main` giữ nguyên không thay đổi, giữ nguyên toàn bộ ngưỡng Gates G0–G6 và Clean-Room Isolation.

---

## 1. Tuân Thủ Clean-Room & An Toàn Git

- **Nhánh làm việc:** `afk/2026-11-26` (tách cục bộ từ `main`, tuyệt đối không `git push`, không sửa lịch sử `main`).
- **Cách ly tuyệt đối:** Không truy cập, tìm kiếm hay tái sử dụng bất kỳ nội dung nào từ `/mnt/Baracuda/Archives/p3r-legacy-quarantine/`, `ateliermizumi*`, `atelier-hero-*` hoặc model `*.vrm` miễn phí. Toàn bộ UI, shader, nhân vật (`PC0051`, `PC0005`) và phụ kiện (`Prop_Headphones.glb`, `Prop_MP3Player.glb`) đều trích xuất trực tiếp từ `.pak` gốc của P3R (`$P3R_PAKS_DIR`) thông qua pipeline.
- **Không hạ chuẩn Gates:** Giữ nguyên toàn bộ ngưỡng G4 (`meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005`, timing `±1 frame`), `no-magic-values`, `no-placeholder`, `provenance`, `shader-provenance`, `env-roots`, và `repo-hygiene` (không commit `src/generated/` hay file binary nặng).

---

## 2. Phase 0 — Cloudflare Edge Cache, R2 & Deploy `https://p3r-menu.minhthuan.dev/`

### 2.1 Kiến Trúc & Chi Phí Free Tier
- **Edge Cache (`worker/index.ts`):** Bổ sung `caches.default` + `ctx.waitUntil(cache.put(...))` cho các request `GET`/`HEAD` tới `/@p3r/*` (giữ nguyên `sanitizeR2Key` chống path traversal và header `Cache-Control: public, max-age=31536000, immutable`), kèm `worker.test.ts` (5/5 PASS) giúp giảm tối đa lượt đọc Class B lên R2.
- **R2 Bucket (`p3r-reload-menu-assets`):** Hoàn tất script `scripts/upload-r2-assets.mjs` qua toàn bộ `src/generated/*.ts`, đồng bộ tổng cộng **1,223 runtime files** (**942.36 MiB** — nằm trong hạn mức miễn phí 10 GB/tháng và zero egress của R2).
- **Worker Live:** Deploy version **`3580ae82-eec7-4f01-b3f5-96e739329970`** lên custom domain `https://p3r-menu.minhthuan.dev/`.

### 2.2 Kết Quả Kiểm Chứng Live Production (Playwright)
Kiểm chứng bằng `scripts/verify-cloudflare-live.mjs https://p3r-menu.minhthuan.dev/` và `scripts/capture-playground.mjs https://p3r-menu.minhthuan.dev`:

| Phép đo | Cold Load (`/`, đi qua 10 màn hình) | Warm Load (`/`) | Playground (`/?mode=playground`) |
|---|---|---|---|
| Thời gian sẵn sàng (`readyMs`) | `3843.54 ms` | `5630.89 ms` | — |
| `domContentLoadedMs` / `loadEventMs` | `797.1 ms` / `3588.4 ms` | `2324.7 ms` / `5357.5 ms` | — |
| FPS (Headless SwiftShader CPU WebGL) | `3.76 FPS` (`meanMs: 265.735`) | `4 FPS` (`meanMs: 249.993`) | — |
| JS Heap (`JSHeapUsedSizeMB`) | `125.04 MB` | `39.87 MB` | — |
| Asset `/@p3r/*` (HTTP 200 / Cache HIT) | `327 / 327` (`cfCacheHits: 327`) | `41 / 41` (`cfCacheHits: 41`) | Drawer hiển thị: `true` (`defaultDrawerCount: 0` trên `/`) |
| Lỗi `failedRequests` / `badResponses` / `consoleErrors` / `pageErrors` | `0` / `0` / `0` / `0` | `0` / `0` / `0` / `0` | `0` / `0` / `0` / `0` |

> **Lưu ý về FPS trong kết quả trên:** Trình kiểm chứng headless chạy với `SwiftShader` CPU rasterizer (`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`), không phải GPU phần cứng. Toàn bộ `327/327` request asset ở Cold Load và `41/41` ở Warm Load đều đạt `CF-Cache-Status: HIT` và `0` lỗi runtime.

---

## 3. Phase 1 — Nâng Chuẩn Timing, LookAdjust & Visual Polish (`PC0051`)

- **Task 1.1 (`28e749d`) — `Config` lookAdjust:** Mở rộng `pipeline/p3r/gen/world_media.py`, `src/render/chara3d.ts` và `src/screens/system/index.ts` để áp dụng đúng dòng `DT_CampCharaLookAdjust` cho `system.config`.
- **Task 1.2 (`cf65c67`) — Timing Gate & Calibration:** Loại bỏ `calendar-waterlight` trùng lặp, sửa lỗi giữ con trỏ cùng frame ở `calendar`, căn chỉnh 3 sự kiện `persona.list.down` và bổ sung `12` `eventRois` trong `data/measurements/onset-calibration.json`.
  - **Kết quả Timing (`PLAYWRIGHT_PORT=4191 pnpm verify`):** Tăng từ **`161/180` → `172/180`**:
    - Đạt tuyệt đối (100%): `equip (15/15)`, `item (9/9)`, `persona (10/10)`, `skill (3/3)`, `socialLink (24/24)`, `stats (39/39)`.
    - Còn lệch nhẹ ở 4 màn hình: `calendar (4/8)`, `quest (10/11)`, `root (23/24)`, `system (35/37)`.
- **Task 1.3 (`973195a`) — Visual Polish 10 màn hình:**
  - Trích xuất thêm `SPR_UI_ItemIcon_00.uasset` & `T_UI_ItemIcon_00_texture.uasset` (`_XSX`) cùng các asset `PC0005` `E000`/`C351`, đăng ký vào `data/asset-requirements.json` (tổng kiểm tra extraction coverage `>= 2332`).
  - Bổ sung `blendMode: 'multiply'` cho `'persona-bg-scrim'` (`src/screens/persona/index.ts`).
  - Cập nhật `root-layout.json`, `keyhelp.ts` (`partySpriteIndex: 83`, `statsSpriteIndex: 80`), `stats-layout.json` (`glassCutout.polygon` + blue `tint`) và `stats/index.ts`.
  - Gắn `uSilDark`/`uSilLight`/`uSilAlpha` trong `CHARA_MASK_FRAG` và icon item (`SPR_UI_ItemIcon_00_XSX`) cho `item` và `equip`.
  - **Kết quả Visual SSIM (`203` checkpoints):** Mean SSIM tổng tăng nhẹ từ **`0.4995` → `0.5029`** (`calendar: 0.6490`, `equip: 0.6257`, `quest: 0.5633`, `root: 0.5605`, `system: 0.5352`, `socialLink: 0.4995`, `skill: 0.4745`, `item: 0.4674`, `persona: 0.4292`, `stats: 0.4130`).
  - **Đánh giá trung thực vs Gate G4 (`meanSsim >= 0.97`):** Chưa đạt chuẩn G4 pixel-exact (`0.5029 < 0.97`), nguyên nhân chính nằm ở sự sai khác bố cục/animation frame-by-frame, mask hai lớp nước và chi tiết PBR/outline của nhân vật so với footage tham chiếu — cần tiếp tục tinh chỉnh ở vòng polish tiếp theo.

---

## 4. Phase 2 — Kirijo Mitsuru (`PC0005`), Phụ Kiện Makoto & `?mode=playground`

- **Task 2.1 (`20de91c`) — Shader `PC0005`:** Ẩn submesh mặt nạ `MI_CH_00_MsTr`, thêm cel blend tuỳ chọn `uShadowMap` (`ShadowColorTex`) cho nhóm vật liệu `FuBaMk`/`FuSkMk`/`FuHaMk`, hiệu chỉnh outline fallback `MI_CH_OlMk` theo `MI_PC0051_OlOpCamp`, bổ sung `CharaThemeOverride` & `setThemeOverride` trong `src/render/chara3d.ts`.
- **Task 2.2 (`deef09e`) — Trích Xuất & Gắn Phụ Kiện Từ Makoto:**
  - Viết `pipeline/p3r/extract_props.py` (kèm `pipeline/tests/test_extract_props.py`) tách sạch từ `SK_PC0051_C002`:
    - `Prop_Headphones.glb`: tách `prim[1]`, rebase về `Jnt_C_Head_00` bằng Inverse Bind Matrix (`607` vertices, `758` triangles, material `MI_PC0051_C002_00_CaBaOp`).
    - `Prop_MP3Player.glb`: tách `prim[8]` (`1,789` vertices, `1,638` triangles, material `MI_PC0051_C002_03_CaFiOp`).
  - Gắn phụ kiện lên socket xương bằng `src/render/props.ts` (`mountCharacterAccessories`), quản lý cấu hình & provenance dẫn xuất qua `data/measurements/playground-themes.json`, `pipeline/p3r/gen/world_media.py` và `src/playground/{theme,state}.ts`.
- **Task 2.3 (`fe17460`) — Theme Kirijo Crimson & Drawer UI Cô Lập:**
  - Cập nhật `src/screens/shared/backdrop.ts` hỗ trợ `uThemeTint` giữ tương phản sáng tối (Makoto Blue / Kirijo Crimson).
  - Xây dựng `src/playground/drawer.ts` và gắn kích hoạt duy nhất qua `?mode=playground` trong `src/main.ts` (`/` và `?replay=` giữ nguyên 100% `PC0051` Makoto Blue, `defaultDrawerCount === 0`).
  - Sửa lỗi chuyển màn hình ở chế độ realtime trong `src/app.ts` (`unsubTransition` chủ động gọi `preloadState` + `screen.preload` và render lại khi hoàn tất) để `skill` và `system.config` hiển thị đầy đủ sprite & `PC0005`.

---

## 5. Tổng Hợp Kiểm Chứng Sau Edit Cuối

| Hạng mục | Lệnh chạy | Kết quả |
|---|---|---|
| Sinh mã & Provenance | `pnpm gen` | `4,721` provenance records (`pak=3749`, `footage=827`, `derived=145`), `237` BMDs, `45` input bindings, `977` assets |
| Kiểm tra TypeScript | `pnpm exec tsc --noEmit` | Exit `0` |
| Unit tests (JS/TS) | `pnpm test` | `30` files passed, `104` tests passed |
| Acceptance Gates | `pnpm test:gates` | `6` files passed, `6` tests passed (`provenance`, `shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`) |
| Production Build | `pnpm build` | Vite `378` modules built trong `4.89s` (và `4.76s` khi deploy) |
| Pipeline Tests (Python) | `uv run --project pipeline pytest` | `35` passed trong `41.71s` |
| Live Cloudflare Verify | `node scripts/verify-cloudflare-live.mjs https://p3r-menu.minhthuan.dev/` | `327/327` cold hits, `41/41` warm hits, `0` lỗi |
| Live Playground Verify | `node scripts/capture-playground.mjs https://p3r-menu.minhthuan.dev` | `drawerVisible: true`, `defaultDrawerCount: 0`, `0` lỗi |

---

## 6. Danh Sách Commit Trên Nhánh `afk/2026-11-26`

- `671b230` — `feat(cloudflare): add worker edge cache, complete runtime R2 manifest, and verify live deploy`
- `28e749d` — `feat(system): apply DT_CampCharaLookAdjust Config row to system.config`
- `cf65c67` — `fix(timing): remove duplicate calendar waterlight, preserve same-frame cursor, align persona.list & UI ROIs`
- `973195a` — `polish(screens): Task 1.3 persona multiply, item/equip icons, stats keyhelp & glass cutout`
- `20de91c` — `feat(chara3d): add PC0005 Kirijo cel-shadow/outline support and theme hook`
- `deef09e` — `feat(props): extract Makoto headphones & MP3 player GLBs and socket mount for PC0005`
- `fe17460` — `feat(playground): add crimson theme, character switcher UI, and screen transition preload`
- *(cộng commit sửa `scripts/verify-cloudflare-live.mjs` và báo cáo này)*

---

## 7. Đề Xuất Lộ Trình Tiếp Theo

1. **Tinh chỉnh Visual G4 & Timing (`172/180` → `180/180`, nâng SSIM từ `0.5029`):** Tập trung 4 màn hình timing còn lệch (`calendar`, `quest`, `root`, `system`) và khắc phục mask hai lớp nước + outline/shading nhân vật trong `stats`/`item`/`persona`/`skill`.
2. **Mở rộng Playground & Bóc Tách Tài Nguyên Cho Rice Linux:** Dùng `playground-themes.json` và pipeline `extract_props.py` làm chuẩn để mở thêm nhân vật SEES khác, tách riêng bộ shader GLSL + GLB + JSON spec để dùng chung cho runtime native.
3. **Nghiên cứu Runtime Hiệu Năng Cao Cho Linux Rice (`minhthuan.dev` & dotfiles):** Thử nghiệm spike một binary nền **Rust (`wgpu` + `smithay-client-toolkit` / `gtk4-layer-shell` hoặc Slint/EGL)** dựng lớp desktop overlay/launcher theo phong cách P3R có render nhân vật 3D thật (tải trực tiếp `.glb` & bảng màu từ spec JSON của repo này) thay thế menu 2D truyền thống.
4. **Bài Blog Kỹ Thuật Trên `minhthuan.dev`:** Tổng hợp lại bài học reverse-engineering Unreal Engine `.pak` (DT LookAdjust, `MI_CH_00_MsTr`, bone socket `Jnt_C_Head_00`), tối ưu Cloudflare R2 + Workers Edge Cache (< 1 GB free tier), và hành trình chuyển giao từ WebGL sang Linux Rice.
