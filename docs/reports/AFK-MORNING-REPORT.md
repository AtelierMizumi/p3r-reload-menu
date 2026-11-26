# Báo Cáo Phiên AFK Qua Đêm (`afk/2026-11-26`)

> **Trạng thái tổng quan:** Hoàn thành Phase 0–2 và Wave A–D (Visual Parity, Shader, Mouse/KBM/Gamepad Hit-Testing & Live Deploy) trên nhánh cục bộ `afk/2026-11-26`, đã đồng bộ asset lên Cloudflare R2 và cập nhật live Worker version `3c1939cb-5645-4156-8fff-67311eeed886` tại `https://p3r-menu.minhthuan.dev/` và `https://p3r-menu.minhthuan.dev/?mode=playground`. **Chưa `git push`**, nhánh `main` giữ nguyên không thay đổi, giữ nguyên toàn bộ ngưỡng Gates G0–G6 và Clean-Room Isolation.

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

## 4B. Wave A–C (2026-11-26 Chiều) — Visual Parity, Shader Drop Shadow & Mouse Hit-Testing

- **Wave A (`10fcdc1`, `c487779`, `4f0eb0b`):**
  - **`BUG-SHADE-01` (`10fcdc1`):** Thêm Gaussian blur `VeryWeak1` cho `waterAScene`/`waterBScene` và làm dịu ánh lóe cyan của `MM_UI_Camp_Wave` trong `src/screens/shared/backdrop.ts`.
  - **`BUG-SHADE-02` (`c487779`):** Bổ sung Global Hard Drop Shadow trong blit shader 3D character RT và shadow cho `Guide`/KeyHelp/badge/thanh chọn.
  - **`BUG-INPUT-01` (`4f0eb0b`):** Nối mouse hit-testing (`onHover` + left-click `onClick` + tab `L`/`R` + modal/dialog) vào **toàn bộ 10 màn hình** (`root`, `skill`, `item`, `equip`, `persona`, `stats`, `quest`, `socialLink`, `calendar`, `system`) trong khi giữ nguyên replay deterministic.
- **Wave B (`7c627b0`, `3c2fcc8`):**
  - **`BUG-CONFIG-01..05` (`7c627b0`):** Composite `CONFIG_BG_TARGET` (backdrop + `BlueBoard` kéo/xoay phủ vượt giữa-phải) làm backdrop 3D cho `system.config`, bật `uMaskStrength` (`HeroGaussMaskConfig`), thêm bloom cyan MP3 + shards + thanh chọn `Game System Settings` bo góc + `Guide` có shadow.
  - **`BUG-STATS-01..04` (`3c2fcc8`):** Tách `aFgBoneMask` + `uFgMaskOnly` trong `src/render/chara3d.ts` để render 4 ngón tay trái Makoto **đè phía trước gương** trên `stats`; sửa `addPlgMesh` chuyển sRGB → linear; loại bỏ seam dọc `x ≈ 1140` do `Status_SenterCircle` thiếu tam giác nửa phải; thu gọn Party bar, thêm viền đen sắc nét cho badge `L`/`R` và shards tiền cảnh.
- **Wave C (`8066a97`, `c6fb780`, `639d942`):**
  - **`BUG-UI-01`, `BUG-ITEM-01..05` (`8066a97`):** Hạ độ sáng `uItemSilMode` giúp Makoto chìm tối dưới nền nước; đổi Party bar thành full-width `0..836/822` + chân dung `SPR_UI_Camp` (`200..209`); hạ `list.startY`, bo nhẹ hộp `× N`, bật scrollbar thường trực, sửa fan triangulation và thêm shards + `Guide` shadow.
  - **`BUG-PERSONA-01..03` (`c6fb780`):** Đưa `persona-arcana-word` (`DAWN OF A NEW TALE`) lên sau `persona-chara3d`, tăng rim/fill/miệng đỏ `Black Frost` qua `uIsPersona`, thu gọn `listTopWhiteWedge` khỏi `42 · Seiryu` và bỏ đuôi trắng thừa, bo nhẹ pill Arcana & thanh trắng chọn, bổ sung confetti shards.
  - **`BUG-EQUIP-01..03` (`639d942`):** Dùng `Equip.LightPosition` trong `resolveLightDirection` giúp da mặt Makoto trắng tự nhiên (hết ám cyan), thu mỏng `slotAoIta`/`slotSiroIta`/`slotTopBanner`, tăng sáng `unselectedCyan`, gắn `chara.dropShadow` + `chara.shards` và căn lại `Guide` line/shadow.

---

## 5. Tổng Hợp Kiểm Chứng Sau Edit Cuối (`639d942`)

### 5.1 Kiểm chứng Local (Build, Tests, Gates, Pytest)
| Hạng mục | Lệnh chạy | Kết quả |
|---|---|---|
| Sinh mã & Provenance | `pnpm gen` | `4,721` provenance records (`pak=3749`, `footage=827`, `derived=145`), `237` BMDs (`7,251` strings), `45` input bindings, `977` assets |
| Kiểm tra TypeScript | `pnpm exec tsc --noEmit` | Exit `0` |
| Unit & Subsystem Tests | `pnpm test` | `37` files passed, `128` tests passed |
| Acceptance Gates | `pnpm test:gates` | `6` files passed, `6` tests passed (`provenance`, `shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`) |
| Production Build | `pnpm build` | Vite `382` modules built trong `6.33s` |
| Pipeline Tests (Python) | `uv run --project pipeline pytest` | `35` passed trong `46.00s` |

### 5.2 Kiểm chứng Visual Parity & Timing (`PLAYWRIGHT_PORT=4191 pnpm verify`)
- Chạy đủ `203` visual checkpoints (`10.1m`, `e2e/checkpoints.spec.ts` PASS) và `180` timing onset events; `VERIFY_EXIT=1` do gate G4 (`meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005`) và 3 timing events chưa chạm ngưỡng tuyệt đối:
  - **Timing:** **`177/180` events PASS** (`8/10` màn hình đạt 100%: `root 24/24`, `item 9/9`, `equip 15/15`, `persona 10/10`, `stats 39/39`, `quest 11/11`, `socialLink 24/24`, `calendar 8/8`; còn lệch nhẹ `skill 2/3` và `system 35/37`).
  - **Visual SSIM theo màn hình (trung bình / thấp nhất / khung trọng tâm):**
    - `calendar` (8 cp): `avgMean = 0.6520`, `minMeanSsim = 0.6427` (`frame 6815`: `0.6446`)
    - `equip` (18 cp): `avgMean = 0.6062`, `minMeanSsim = 0.5546` (`frame 984`: `0.6024`)
    - `quest` (9 cp): `avgMean = 0.5652`, `minMeanSsim = 0.5499`
    - `root` (22 cp): `avgMean = 0.5630`, `minMeanSsim = 0.5434` (`frame 200`: `0.5624`)
    - `system` (41 cp): `avgMean = 0.5380`, `minMeanSsim = 0.3868` (`frame 8045`: `0.5588`)
    - `socialLink` (26 cp): `avgMean = 0.5000`, `minMeanSsim = 0.4692`
    - `item` (6 cp): `avgMean = 0.4817`, `minMeanSsim = 0.4736` (`frame 652`: `0.4922`)
    - `skill` (3 cp): `avgMean = 0.4772`, `minMeanSsim = 0.4714`
    - `persona` (10 cp): `avgMean = 0.4240`, `minMeanSsim = 0.4116` (`frame 1506` kiểm tra mắt 1:1 với GT)
    - `stats` (60 cp): `avgMean = 0.4123`, `minMeanSsim = 0.3002` (`frame 2090`: `0.4658`)
- Đã đối chiếu trực quan bằng mắt 1:1 render vs GT qua `read_file` cho đủ `000200` (`root`), `000652` (`item`), `000984` (`equip`), `001506` (`persona`), `002090` (`stats`), `006815` (`calendar`) và `008045` (`system`).

### 5.3 Kiểm chứng Tương tác Realtime (`1920x1080`, Playwright + Vite dev)
- Kiểm chứng trực tiếp trên `1920x1080` DPR 1: phím `ArrowDown`/`Enter`/`Escape`/`Q`/`E`, mouse `hover` + left-click vào các màn (`skill`, `item`, `equip`, `persona`, `socialLink`, `calendar`), mouse `wheel` cuộn danh sách, chuột phải (`contextmenu`) lùi màn hình, và gamepad ảo (`navigator.getGamepads`) tự chuyển glyph `_XSX` ↔ `_Win64` (`kbmSwitchedFromBoot: true`, `gpSwitchedToXSX: true`, `kbmRestoredWin64: true`). Kết quả: **`0` console errors, `0` page errors, `0` HTTP `>= 400`**.

### 5.4 Kiểm chứng Live Deploy (`https://p3r-menu.minhthuan.dev/`, Version `3c1939cb-5645-4156-8fff-67311eeed886`)
- R2 Bucket `p3r-reload-menu-assets`: `1,223 runtime files (942.36 MiB total), 0 pending upload`.
- `verify-cloudflare-live.mjs`:
  - **Cold Load** (đi qua 10 màn): `readyMs = 5316.27 ms`, `fps = 8.06` (`meanMs: 124.143`), `JSHeap = 120.78 MB`, `337 / 337` HTTP 200 (`cfCacheHits = 334`), `0` failedRequests/badResponses/consoleErrors/pageErrors.
  - **Warm Load:** `readyMs = 6552.96 ms`, `42 / 42` HTTP 200 (`cfCacheHits = 42`), `0` errors.
- `capture-playground.mjs`: `drawerVisible: true`, `defaultDrawerCount: 0`, `0` errors; đã kiểm tra ảnh chụp `makoto-default-regression.png`, `kirijo-camp-top.png`, `kirijo-camp-skill.png`, `kirijo-system-config.png` sạch sẽ.

---

## 6. Danh Sách Commit Trên Nhánh `afk/2026-11-26`

- `671b230` — `feat(cloudflare): add worker edge cache, complete runtime R2 manifest, and verify live deploy`
- `28e749d` — `feat(system): apply DT_CampCharaLookAdjust Config row to system.config`
- `cf65c67` — `fix(timing): remove duplicate calendar waterlight, preserve same-frame cursor, align persona.list & UI ROIs`
- `973195a` — `polish(screens): Task 1.3 persona multiply, item/equip icons, stats keyhelp & glass cutout`
- `20de91c` — `feat(chara3d): add PC0005 Kirijo cel-shadow/outline support and theme hook`
- `deef09e` — `feat(props): extract Makoto headphones & MP3 player GLBs and socket mount for PC0005`
- `fe17460` — `feat(playground): add crimson theme, character switcher UI, and screen transition preload`
- `b24b4d2` — `fix(ui): PC keys, device-aware KeyHelp glyphs, wheel/right-click, font fallbacks, retryable preload`
- `81eb0c0` — `fix(uim): rebuild index/uv when a shared geometry switches source def`
- `e6a83a1` — `docs(plan): add execution plan from HEAD 81eb0c0 for visual parity and input completion`
- `10fcdc1` — `fix(backdrop): add VeryWeak1 Gaussian blur for WaterLight and tame Camp_Wave`
- `c487779` — `feat(render): add global hard drop shadow blit and Guide/KeyHelp shadows`
- `4f0eb0b` — `feat(input): wire mouse hover and click hit-testing across all 10 screens`
- `7c627b0` — `fix(system): composite CONFIG_BG_TARGET with shifted BlueBoard, MP3 glow, and rounded Config pill`
- `3c2fcc8` — `fix(stats): split left-hand foreground bones above mirror, fix x=1140 seam, outline L/R, add shards`
- `8066a97` — `fix(item): darken silhouette, align full-width party bars, rounded qty capsules, always show scrollbar, shards`
- `c6fb780` — `fix(persona): place DAWN OF A NEW TALE above persona3d, boost rim/mouth lighting, clean wedge, rounded pills, confetti`
- `639d942` — `fix(equip): fix Equip face lighting, slim diagonal/banner, add shards and drop shadow`
- *(cộng commit cập nhật báo cáo này)*

---

## 7. Đề Xuất Lộ Trình Tiếp Theo

1. **Tinh chỉnh Visual G4 & Timing (`177/180` → `180/180`, nâng SSIM tiến tới `0.97`):** Xử lý 3 timing events còn lại trên `skill` (`2/3`) và `system` (`35/37`), tiếp tục căn pixel-exact mask/font metrics và camera FOV trên các màn (`root`, `stats`, `persona`, `item`, `skill`).
2. **Mở rộng Playground & Bóc Tách Tài Nguyên Cho Rice Linux:** Dùng `playground-themes.json` và pipeline `extract_props.py` làm chuẩn để mở thêm nhân vật SEES khác, tách riêng bộ shader GLSL + GLB + JSON spec để dùng chung cho runtime native.
3. **Nghiên cứu Runtime Hiệu Năng Cao Cho Linux Rice (`minhthuan.dev` & dotfiles):** Thử nghiệm spike một binary nền **Rust (`wgpu` + `smithay-client-toolkit` / `gtk4-layer-shell` hoặc Slint/EGL)** dựng lớp desktop overlay/launcher theo phong cách P3R có render nhân vật 3D thật (tải trực tiếp `.glb` & bảng màu từ spec JSON của repo này) thay thế menu 2D truyền thống.
4. **Bài Blog Kỹ Thuật Trên `minhthuan.dev`:** Tổng hợp lại bài học reverse-engineering Unreal Engine `.pak` (DT LookAdjust, `MI_CH_00_MsTr`, bone socket `Jnt_C_Head_00`), tối ưu Cloudflare R2 + Workers Edge Cache (< 1 GB free tier), và hành trình chuyển giao từ WebGL sang Linux Rice.
