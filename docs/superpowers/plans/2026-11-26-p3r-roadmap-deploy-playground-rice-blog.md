# P3R Reload Ecosystem Master Plan (Deploy, Fidelity, Playground, 3D Linux Rice & Blog)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Before starting any task in `/afk` or Neon Orchestrator mode, read [`docs/agents/MEMORY.md`](../../agents/MEMORY.md) and [`docs/agents/ACCESS-POLICY.md`](../../agents/ACCESS-POLICY.md) first. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đưa `p3r-reload-menu` lên `https://p3r-menu.minhthuan.dev`, đóng G4 parity với game gốc, mở Playground đổi nhân vật (`PC0005` Kirijo Mitsuru + phụ kiện MP3/tai nghe bóc từ `PC0051` + dynamic theme), chuyển giao diện thành **Ultimate P3R 3D Linux Rice** viết bằng **Rust + `wgpu` (Vulkan) + Wayland Layer-Shell**, và dùng chuỗi kết quả đó xây blog kỹ thuật cá nhân trên apex `minhthuan.dev`.

**Architecture:** Repo web (`~/Projects/Apps/p3r-reload-menu`) giữ nguyên đường ống Clean-Room TypeScript/Three.js + Python `pipeline/` + Cloudflare Workers/R2; chế độ mặc định khóa cứng 1:1 Makoto Blue cho replay/gates, chế độ `?mode=playground` thêm layer tùy biến nhân vật & theme; repo Rice Linux độc lập (`~/Projects/Apps/p3r-linux-shell`) tái sử dụng trực tiếp GLB/animation/shader/provenance đã extract để biên dịch thành 1 binary Rust native 3 tầng Wayland Layer-Shell.

**Tech Stack:**
- Web & Edge (Phase 0–2): TypeScript, Vite (code-split), Three.js WebGL2, GLSL ES 3.00, Python `uv` (`p3r` CLI), Blender/glTF (`trimesh`/Python), Cloudflare Workers + R2 (`wrangler`).
- Linux Desktop Rice (Phase 3): **Rust** + **`wgpu`** (Vulkan backend) + **`smithay-client-toolkit`** (Wayland `wlr-layer-shell`) + **`gltf`** + **`glam`** + **`zbus`** (MPRIS / PipeWire / NetworkManager / BlueZ / logind D-Bus) + **`sysinfo`** + **`cosmic-text`** + **WGSL** (port từ GLSL `CaRtOp`/`OlOpCamp`).
- Personal Blog (Phase 4): Static/Edge site trên apex `minhthuan.dev` (Astro hoặc framework tĩnh trên Cloudflare Workers) nhúng iframe/demo link tới `p3r-menu.minhthuan.dev`.

**Spec:** [`docs/specs/2026-11-25-p3r-menu-1to1-spec.md`](../../specs/2026-11-25-p3r-menu-1to1-spec.md), [`docs/adr/0005-camp-character-cartop-and-backdrop-pipeline.md`](../../adr/0005-camp-character-cartop-and-backdrop-pipeline.md), [`docs/adr/0006-cloudflare-public-deploy-and-r2-assets.md`](../../adr/0006-cloudflare-public-deploy-and-r2-assets.md).

## Global Constraints

- **Clean-room quarantine:** Cấm tuyệt đối đọc, tìm kiếm, trích xuất hay tái sử dụng bất kỳ thứ gì từ `/mnt/Baracuda/Archives/p3r-legacy-quarantine/`, `*.vrm` free, `ateliermizumi*`, `atelier-hero-*`, hoặc web remake bên thứ ba (`sources/p3r-pause-menu/`).
- **100% Real Pak Assets:** Nhân vật, animation (`SKEL_Human`), font, sprite/PLG/UIM, shader và audio phải bắt nguồn từ pak P3R gốc (`/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/P3R/Content/Paks`) với bản ghi `provenance.json`.
- **Zero-Magic & Zero-Placeholder (Web Repo):** Trong `src/**` (ngoài `src/generated/**`), cấm mọi hằng số ngoài `{-1, 0, 1, 2, 3, 4}` và cấm literal màu; cấm từ khóa `TODO/FIXME/placeholder/mock/stub/dummy/lorem`.
- **Không hạ chuẩn Gates:** Ngưỡng G4 (`meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005`, timing `±1 frame`) và G0–G3, G5 giữ nguyên tuyệt đối.
- **Git & Binary Hygiene:** Không bao giờ commit file binary (`*.glb`, `*.png`, `*.wav`, `*.ttf`, `*.vrm`) hay `src/generated/` vào git; không tự động `git push`.

## Review Focus

- **Cloudflare 25 MiB Chunk Limit & R2 Path Guard:** Đảm bảo không có chunk JS nào trong `dist/assets/` vượt 25 MiB và `worker/index.ts` chặn triệt để `..`/path traversal trên `/@p3r/*`.
- **Tách biệt Mode Replay 1:1 vs Playground:** `/?replay=...` và `pnpm verify` luôn khóa cứng `PC0051` Makoto Blue; thay đổi ở `?mode=playground` không được làm rò rỉ hoặc sai khác dù 1 pixel ở chế độ 1:1.
- **Socket Bone Retargeting (`PC0051` -> `PC0005`):** Khi gắn prop MP3/tai nghe từ Makoto lên Kirijo Mitsuru (`SKEL_Human`), phải khớp đúng transform local tương đối với bone `Head`/`Hand_L`/`Spine_03`, không để xuyên mesh hay lệch khi xoay animation.
- **Daily-Driver Safety cho Linux Rice (Phase 3):** Bắt buộc giữ nguyên 3 luật sống còn: transition ngắt được (`150–250ms`), keyboard-first gõ mở app ngay lập tức không chờ camera, và auto-throttle xuống `0 FPS` khi cửa sổ fullscreen che kín hoặc overlay đang ẩn.
- **Không phá vỡ đường ống hiện có:** Sau mọi task ở Phase 1–2, `pnpm test:gates` và `uv run --project pipeline pytest` phải đạt 100% pass.

---

## Phase 0 — Hoàn tất Deploy Cloudflare (`p3r-menu.minhthuan.dev`) & Đo Hiệu năng Live

**Files:**
- Existing: `wrangler.jsonc`, `worker/index.ts`, `scripts/upload-r2-assets.mjs`, `vite.config.ts`, `package.json`
- Output report: `$P3R_EXTRACT_DIR/reports/perf/cloudflare-live.json`

- [ ] **Step 1: Kích hoạt R2 trên Cloudflare Dashboard** (Human `/wizard` step — 1 click trên dashboard `https://dash.cloudflare.com/` -> chọn Account -> **R2 Object Storage** -> kích hoạt Free Tier 10 GB) nếu `wrangler r2 bucket list` báo lỗi `code: 10042`.
- [ ] **Step 2: Tạo R2 bucket & deploy tự động**
  Run:
  ```bash
  cd /home/thuanc177/Projects/Apps/p3r-reload-menu
  pnpm exec wrangler r2 bucket create p3r-reload-menu-assets || true
  pnpm run deploy
  ```
  Expected: 965 runtime files (~611.16 MiB) upload lên R2 thành công, `wrangler deploy` xuất URL live `https://p3r-menu.minhthuan.dev` và kích hoạt custom domain SSL.
- [ ] **Step 3: Viết & chạy script kiểm định hiệu năng Web Live trên Chrome thật (GPU phần cứng + network thực)**
  - Mở `https://p3r-menu.minhthuan.dev` bằng Playwright Chromium (`1920x1080`), kiểm tra:
    - HTTP status = `200` cho mọi `/@p3r/*` asset (`0` lỗi 404/403/500, `0` console/page errors).
    - Cold load time, warm cached load time (`Cache-Control: immutable`), FPS thực tế qua cả 10 màn hình (`meanMs`, `p95Ms`, `droppedGt16_67Ratio`, `JSHeapUsedSize`).
    - Lưu kết quả vào `$P3R_EXTRACT_DIR/reports/perf/cloudflare-live.json` và đối chiếu với baseline SwiftShader CPU (`meanMs = 365.531 ms`).

---

## Phase 1 — Tinh chỉnh Chi tiết Nhỏ, Kiểm tra Animation & Nâng SSIM Đóng Gate G4

> **Mục tiêu:** Đưa `timing` từ `161/180` lên `180/180` (`±1 frame`), khắc phục toàn bộ sai lệch nhỏ về màu sắc/icon/animation giữa Render và GT trên 10 màn hình.

### Task 1.1: Bổ sung `Config` row vào `DT_CampCharaLookAdjust` cho `12 System Config`
**Files:**
- Modify: `pipeline/p3r/gen/world_media.py` (`generate_look_adjust`)
- Modify: `src/render/chara3d.ts:433-450`
- Test: `tests/unit/render/chara3d.test.ts`

- [ ] **Step 1: Viết unit test kiểm tra `lookAdjust.campChara.Config` tồn tại và `chara3d` ánh xạ `system.config` sang row `Config`**
- [ ] **Step 2: Chạy `pnpm test tests/unit/render/chara3d.test.ts` xác nhận FAIL**
- [ ] **Step 3: Thêm `'Config'` vào `screen_suffixes` trong `pipeline/p3r/gen/world_media.py` và hỗ trợ chuyển sub-lookAdjust `'Config'` trong `src/screens/system/index.ts` khi ở `system.config`/`system.configDetail`**
- [ ] **Step 4: Chạy `pnpm gen && pnpm test && pnpm test:gates` xác nhận PASS và kiểm tra trực quan frame `008045`** (kỳ vọng tóc & áo khoác chuyển sang navy tối sâu khớp GT `008045`).

### Task 1.2: Animation Audit & Đồng bộ Timing 19/180 Events còn lệch `2 frames`
**Files:**
- Inspect: `$P3R_EXTRACT_DIR/reports/visual/4d6x1CIgLSc-timing.json`
- Modify: `data/measurements/{persona,calendar,system,quest,stats,root,sociallink}-layout.json`, `src/engine/clock.ts` hoặc screen easing offsets (chỉ sửa thông số trích xuất/đo đạc hợp lệ).

- [ ] **Step 1: Chạy script liệt kê chính xác 19 event lệch `deltaFrames == 2` theo `screenId` & `event` (`persona: 5`, `calendar: 4`, `system: 4`, `quest: 2`, `stats: 2`, `root: 1`, `socialLink: 1`)**
- [ ] **Step 2: So sánh từng cặp frame `render` vs `GT` quanh điểm onset để xác định nguyên nhân (trễ 1 frame `wait` hay `evaluateAnimFrames` làm tròn lệch 1 tick)**
- [ ] **Step 3: Hiệu chỉnh từng nhóm, chạy `pnpm gen && uv run --project pipeline p3r verify timing --footage 4d6x1CIgLSc` cho tới khi đạt `180/180` (`maxDelta <= 1`)**.

### Task 1.3: Refine Chi tiết 2D/UI & Nâng SSIM các Màn hình Thấp nhất (`07 Persona`, `06 Stats`, `03 Item`, `04 Equip`)
**Files:**
- Modify: `src/screens/{item,equip,stats,persona}/index.ts`, `data/measurements/{item,equip,stats,persona}-layout.json`

- [ ] **Step 1: `03 Item` & `04 Equip`:** Bổ sung icon vật phẩm/trang bị từ `SPR_UI_Camp` bên trái mỗi hàng (hiện đang thiếu icon kiếm/áo/bình máu ở dòng list) và điều chỉnh độ sáng `itemSilhouette` / vị trí scroll pill.
- [ ] **Step 2: `06 Stats`:** Khớp vị trí/độ tối đen của `T_UI_Camp_Status_Character_Glass_0001` trên `glassCutout` + stencil vùng 3 đầu ngón tay trên cùng để 3 đầu ngón tay nằm phía trước mảnh kính y như GT `002090`.
- [ ] **Step 3: `07 Persona` & Button Glyphs (`LB/RB` vs `L/R`):** Rà heatmap sai khác lớn nhất trên `persona` (hiện `meanSsim = 0.3775`) và thêm cấu hình prompt glyph (`XSX` vs `Switch`) trong fixture/measurement nếu dùng để khớp footage `4d6x1CIgLSc`.
- [ ] **Step 4: Chạy `PLAYWRIGHT_PORT=4191 pnpm verify` sau mỗi batch và đọc heatmap SSIM mới từ `$P3R_EXTRACT_DIR/reports/visual/4d6x1CIgLSc.json`.**

---

## Phase 2 — Multi-Character Playground (`PC0005` Kirijo Mitsuru + Prop MP3/Tai nghe + Dynamic Theme)

> **Nguyên tắc an toàn:** Giữ nguyên hành vi mặc định (`PC0051` Makoto + theme Blue) cho mọi URL thường & `?replay=...`. Chỉ bật chế độ chọn nhân vật & đổi theme khi URL có `?mode=playground` (hoặc mở drawer cấu hình ẩn).

### Task 2.1: Extract Kirijo Mitsuru (`PC0005`) Full Model & Kiểm tra Khớp Xương `SKEL_Human`
**Files:**
- Modify: `data/asset-requirements.json`
- Verify: `extractor/bin/Release/net10.0/Extractor`, `pipeline/p3r/gen/`

- [ ] **Step 1: Liệt kê các mesh/costume/material của `PC0005` (Kirijo Mitsuru) từ index pak (`/mnt/Baracuda/.../Paks`), ưu tiên trang phục đồng phục/SEES (`SK_PC0005_C002` hoặc `C001`) cùng `CaRtOp` + `OlOpCamp` + texture thật**
- [ ] **Step 2: Extract `PC0005` GLB + textures + materials vào `$P3R_EXTRACT_DIR/raw/`, đăng ký vào `data/asset-requirements.json` và cập nhật `test_extraction_coverage.py`**
- [ ] **Step 3: Chạy `pnpm gen && uv run --project pipeline pytest` xác nhận `PC0005` có mặt trong `src/generated/characters.ts` và pass toàn bộ gates.**

### Task 2.2: Tách Prop Tai nghe + Máy Nghe Nhạc MP3 từ `SK_PC0051_C002` & Socket Mount lên `PC0005`
**Files:**
- Create: `pipeline/p3r/extract_props.py` (tách mesh/material slot tai nghe, dây, và MP3 player từ `SK_PC0051_C002.glb` bằng Python `trimesh`/`pygltflib`)
- Create: `src/render/props.ts` (`mountCharacterAccessories(root, skeleton, propGlb, socketSpec)`)
- Modify: `src/render/chara3d.ts`

- [ ] **Step 1: Khảo sát material/primitive slots trên `SK_PC0051_C002.glb` (xác định node/submesh của tai nghe, dây, MP3 player và bone cha trên `SKEL_Human`: `head`/`Jnt_C_Head_00`, `hand_l`/`Jnt_L_Hand_00`, `spine_03`)**
- [ ] **Step 2: Viết script `pipeline/p3r/extract_props.py` tách thành 2 sub-prop sạch (`Prop_Headphones.glb`, `Prop_MP3Player.glb`) lưu trong `$P3R_EXTRACT_DIR/raw/props/` (kèm provenance)**
- [ ] **Step 3: Viết unit test kiểm tra `mountCharacterAccessories()` gắn được prop vào bone tương ứng của `PC0005` (kể cả ẩn/xử lý collision nếu tóc dài của Kirijo che tai nghe, cho phép offset per-character trong `data/measurements/playground-themes.json`)**
- [ ] **Step 4: Render kiểm tra bằng Playwright trên tư thế `CampTopLoop`, `CampSkillLoop`, và `SYSTEMCONFIGLOOP` (cầm MP3) để xác nhận không bị bay lơ lửng hay xuyên mặt.**

### Task 2.3: Hệ thống `CharacterThemeToken` & Playground UI (`?mode=playground`)
**Files:**
- Create: `data/measurements/playground-themes.json` (Makoto `#008CFF` Cobalt Blue, Kirijo `#C8102E` Crimson Velvet, Aigis `#E6B800` Gold, Yukari `#E85D9E` Rose, v.v. cho các nhân vật mở rộng sau này)
- Create: `src/playground/theme.ts` & `src/playground/drawer.ts`
- Modify: `src/screens/shared/backdrop.ts`, `src/render/chara3d.ts`, `src/app.ts`

- [ ] **Step 1: Định nghĩa `CharacterThemeToken`** gồm `primaryHex`, `deepBgHex`, `waterLightAColor`, `waterLightBColor`, `gradA`, `gradB`, `lookAdjustOverride` (`GradationColorA/B`, `RimLightColor`, `SphereColor`), `cursorHighlightHex`, `accentTextHex`.
- [ ] **Step 2: Cho phép `backdrop.ts` và `chara3d.ts` nhận dynamic theme override khi `playground` active** (mặc định `null` = 100% giá trị `params` gốc, không đổi 1 bit khi chạy replay).
- [ ] **Step 3: Tạo UI Drawer gọn (`?mode=playground`)** để đổi nhân vật (`PC0051` Makoto / `PC0005` Kirijo), bật/tắt phụ kiện MP3 + tai nghe, chọn animation (`CampTopLoop`, `CampSkillLoop`, `CampEQUIP`, `SYSTEMCONFIGLOOP`), và đổi toàn bộ theme màu hệ thống theo thời gian thực.
- [ ] **Step 4: Kiểm tra E2E chắc chắn `pnpm verify` & `pnpm test:gates` vẫn giữ nguyên kết quả 1:1 cho Makoto.**

---

## Phase 3 — Ultimate P3R 3D Linux Rice (Rust + `wgpu` Vulkan + Wayland Layer-Shell)

> **Mục tiêu:** Xây dựng desktop environment / shell overlay đầu tiên render nhân vật 3D thật với shader P3R `CaRtOp` + `OlOpCamp` + skeletal animation chạy mượt 60–144 FPS bằng **1 binary Rust native (< 10 MB, RAM < 80 MB, 0% GPU khi ẩn)** cho Arch Linux (Hyprland / Niri / Sway / KDE Wayland hỗ trợ `wlr-layer-shell`).

### Task 3.1: Khởi tạo Repo Độc lập & Thiết lập Toolchain Rust
**Location:** `~/Projects/Apps/p3r-linux-shell` (repo git độc lập, đọc asset runtime từ `$P3R_EXTRACT_DIR` và schema từ `p3r-reload-menu`)

- [ ] **Step 1: Cài Rust toolchain trong user space** (`paru -S rustup` hoặc `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`, kèm `cargo` + `rust-analyzer` + `wgsl-analyzer` nếu cần).
- [ ] **Step 2: Khởi tạo workspace Rust (`Cargo.toml`) với core crates:**
  - `wgpu` (Vulkan backend) + `bytemuck`
  - `smithay-client-toolkit` + `wayland-client` + `wayland-protocols-wlr` (`zwlr_layer_shell_v1`)
  - `gltf` (nạp `SK_PC0051` / `SK_PC0005` + skinning animation `A_PC0051_UIA*` + prop)
  - `glam` (Toán học 3D, quaternion SLERP, skeletal bone matrices)
  - `cosmic-text` (Render font P3R gốc `FOT-SkipPro`, `Amrys`, `DFHSGothic` sạch trên GPU atlas)
  - `zbus` (Async D-Bus cho MPRIS, PipeWire/WirePlumber, NetworkManager, BlueZ, `systemd-logind`)
  - `sysinfo` (CPU/RAM/Swap cho màn `STATUS`), `notify-rust`/`serde`/`toml` (Config + Theme TOML).

### Task 3.2: Kiến trúc 3 Tầng Wayland Layer-Shell Dùng Chung 1 State
1. **Surface `Background` (`Layer::Background`):** Chạy nền lớp học đơn sắc P3R + `WaterLight_a/b` caustics + nhân vật 3D (hoặc cảnh tĩnh nhẹ), **tự động pause/throttle xuống 0 FPS** khi compositor báo cửa sổ fullscreen đang che kín (tránh ngốn GPU khi chơi game hoặc code).
2. **Surface `Top` (`Layer::Top`, không nhận keyboard/mouse focus):** Widget góc trên phải cố định hiển thị **Ngày / Thứ / Giờ / Pha mặt trăng** (từ clock hệ thống + lunar math), **Workspace đang đứng**, và **Bài nhạc MPRIS** theo đúng font + góc nghiêng P3R.
3. **Surface `Overlay` (`Layer::Overlay`, bật/tắt qua socket/hotkey `Super`):** Mặc định **ẩn hoàn toàn (0% GPU)**; khi gọi, bật toàn màn hình, lấy `KeyboardInteractivity::Exclusive`, điều khiển toàn bộ Menu P3R rồi ẩn ngay sau khi chọn/Esc.

### Task 3.3: Port Shaders GLSL (`CaRtOp`, `OlOpCamp`, `Monochrome/Hologram`) sang WGSL & Live Desktop Backdrop
- [ ] **Step 1:** Port `camp_monochrome`, `camp_wave`, `chara_toon` (`CaRtOp` 2-pass + `DT_CampCharaLookAdjust`), và `chara_outline` (`OlOpCamp` `uOutlineSign = -1`) sang **WGSL** (`shaders/*.wgsl`) kèm unit test kiểm chứng ma trận skinning + palette.
- [ ] **Step 2:** Tích hợp **PipeWire / `zwlr_screencopy_manager_v1`** để `CaRtOp` (tóc/áo/tai nghe) có thể lấy mẫu trực tiếp hình nền/cửa sổ desktop thật phía sau theo thời gian thực khi menu `Overlay` mở lên!

### Task 3.4: Ánh xạ Chức năng Desktop Thực thụ & Tuân thủ 3 Luật Sống còn Daily-Driver
| Mục Menu P3R | Chức năng Desktop Thực thụ | Nguồn dữ liệu / Crate Linux |
| :--- | :--- | :--- |
| **SKILL** | **App Launcher** (Tìm, lọc & mở app, ghim app) | Quét `.desktop` (`/usr/share/applications`, `~/.local/share/applications`) |
| **EQUIP** | **Quick Settings** (Âm lượng, Wi-Fi, Bluetooth, Độ sáng) | PipeWire / `wpctl` + NetworkManager / BlueZ qua `zbus` |
| **ITEM** | **Media & Clipboard** (Play/Pause/Next MPRIS, lịch sử copy) | MPRIS `org.mpris.MediaPlayer2.*` (`zbus`) + `wl-clipboard` |
| **STATUS / PARTY** | **System Monitor & Workspaces** (CPU/RAM/GPU, đổi cửa sổ) | `sysinfo` + Hyprland/Niri/Sway/KWin IPC |
| **SYSTEM** | **Power Menu & Rice Config** (Lock, Reboot, Shutdown, chỉnh FPS, đổi Theme/Nhân vật) | `org.freedesktop.login1` (`zbus`) + `~/.config/p3r-shell/config.toml` |

**3 Luật Sống còn bắt buộc kiểm tra bằng integration test:**
1. **Interruptible Transitions (`150–250 ms`):** Toàn bộ camera/panel easing chạy 150–250 ms và cho phép ngắt giữa chừng ngay khi người dùng bấm phím kế tiếp (vd: bấm `Super` -> gõ `fire` -> `Enter` mở ngay Firefox trong < 200ms).
2. **Keyboard-First:** Toàn bộ điều hướng hỗ trợ Mũi tên / `WASD` / `Tab` / `Enter` / `Esc` / gõ lọc tức thì; chuột chỉ là phụ trợ.
3. **Không tự làm lại thứ OS làm tốt hơn:** Tray icons bên thứ 3 và toast notifications giữ lại cho `mako`/`dunst` hoặc panel hệ thống, tập trung chất lượng tuyệt đối vào `Background + Top HUD + Overlay Menu`.

---

## Phase 4 — Ý tưởng Blog Kỹ thuật Cá nhân trên `minhthuan.dev` (Apex)

- **Kiến trúc Hosting:** Triển khai site tĩnh (Astro hoặc SvelteKit/Workers Static) lên **apex `minhthuan.dev`** (Workers route tách biệt với `p3r-menu.minhthuan.dev`), dùng thiết kế tối giản tốc độ cao, nhúng trực tiếp demo `https://p3r-menu.minhthuan.dev` và video/benchmark so sánh WebGL vs Rust `wgpu`.
- **Chuỗi 4 Bài viết Kỹ thuật Chủ lực:**
  1. *"Inside Persona 3 Reload's Camp Menu Shader: Reverse-Engineering `MB_CH_CaRtOp` and Inward-Normal `OlOpCamp` Outlines"* — Phân tích shader 2-pass xuyên nền lớp học và viền đảo pháp tuyến từ bytecode/assets gốc.
  2. *"Clean-Room 1:1 UI Verification: Measuring SSIM, Frame Timing, and CRI Audio Sync Across 10,034 Frames"* — Cách xây dựng bộ harness kiểm định pixel + timing + audio không tự chế con số.
  3. *"Serving 611 MB of 3D Game Assets on the Edge: Code-Splitting Three.js & Streaming Unreal GLBs from Cloudflare R2"* — Tối ưu bundle 25 MB -> chunk nhỏ + R2 cache immutable.
  4. *"Beyond Rounded Windows: Building a Native 60–144 FPS 3D Persona Desktop Shell in Rust, wgpu, and Wayland Layer-Shell"* — Kiến trúc 3 tầng Layer-Shell, PipeWire live backdrop cho `CaRtOp`, và 3 quy tắc sống còn để dùng rice 3D hàng ngày.

---

## Phụ lục — Skills & Công cụ Khuyến nghị cho Các Phiên Tiếp theo

- **Workflow cho AI Agents (`/afk` & Neon Orchestrator):**
  - Mở đầu phiên mới chỉ cần gọi: *"Đọc `docs/agents/MEMORY.md`, chọn `<Task ID>` trong `docs/superpowers/plans/2026-11-26-p3r-roadmap-deploy-playground-rice-blog.md` và chạy tự chủ."*
  - Dùng **`/grill-with-docs`** khi cần chốt sâu chi tiết từng spec trước Phase 2/Phase 3 (vì lưu vết trực tiếp vào `GLOSSARY.md` và `docs/adr/`).
  - Dùng **`/to-spec`** -> **`/to-tickets`** -> **`/implement-spec`** (hoặc `/afk` theo nhánh `afk/<date>`) để chia nhỏ Phase 2 và Phase 3 thành nhiều phiên độc lập tốn ít token.
- **Skills chuyên môn hữu ích đã cài sẵn:**
  - `wrangler` (deploy & debug Cloudflare Workers/R2 `p3r-menu.minhthuan.dev`).
  - `web-perf` (audit Core Web Vitals & frame pacing khi chạy bản live trên GPU).
  - `better-motion` (tinh chỉnh easing 150–250ms interruptible cho Playground & Linux Shell).
  - `blog-article-authoring` & `tech-blog-visual` (viết chuỗi bài Phase 4 & vẽ sơ đồ kiến trúc `CaRtOp` / Layer-Shell).
- **Công cụ hệ thống cần cài khi bước vào Phase 3 (Arch Linux):**
  - `rustup` / `cargo` (chưa có trong máy theo `common.md` — cài qua `paru -S rustup && rustup default stable`).
  - `wgsl-analyzer` (LSP kiểm tra shader WGSL tự động trong CI/agent).
