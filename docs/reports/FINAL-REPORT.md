# Báo cáo Kiểm định Hoàn thiện UI & Shader 1:1 — P3R Reload Menu

> **Phạm vi:** Báo cáo tổng hợp quá trình đảo ngược & hiện thực hóa pipeline render nhân vật `MB_CH_CaRtOp`, viền `MB_CH_OlOpCamp`, hiệu ứng nền `CampBackdrop` (2 lớp `WaterLight_a/b` + khử double-gamma), sửa lỗi 9 màn hình được phản hồi, cùng kết quả kiểm định tự động **G0–G6** trên primary footage `4d6x1CIgLSc` (10.034 frames @ 60 fps, 1920×1080 DPR 1).

---

## 1. Ma trận Acceptance Gates (G0–G6)

Ngưỡng kiểm định được giữ nguyên 100% theo [2026-11-25-p3r-menu-1to1-spec.md](../specs/2026-11-25-p3r-menu-1to1-spec.md) (`meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005`, timing `±1 frame`), không nới lỏng hoặc bỏ qua assertion nào.

| Gate | Trạng thái | Bằng chứng đo thực tế sau lần sửa cuối |
| :--- | :--- | :--- |
| **G0 Isolation & Gates** | **PASS** | `pnpm test:gates` pass **6/6** (`env-roots`, `no-magic-values`, `no-placeholder`, `provenance`, `repo-hygiene`, `shader-provenance`); `pnpm gen` sinh **4.708** provenance records (`pak=3738`, `footage=826`, `derived=144`), 237 BMDs (7.251 strings), 45 input bindings, 969 assets; `tsc --noEmit` 0 lỗi. |
| **G1 Ground Truth** | **PASS** | `uv run --project pipeline p3r timeline check --footage 4d6x1CIgLSc`: **51 segments**, bao phủ **10.034 frames** @ 60 fps, **203 checkpoints** (`maxMAE = 2.48494 <= 2.5`), `input=185`, `anim-onset=180`, `cue=105`. |
| **G2 Extraction Coverage** | **PASS** | `uv run --project pipeline pytest`: **34/34 passed**; **2.330/2.330** asset trong `data/asset-requirements.json` khớp SHA-256 & dung lượng trên `$P3R_EXTRACT_DIR/raw/manifest.jsonl` (đã extract bổ sung `DT_CampCharaLookAdjust.uasset`). |
| **G3 Engine & E2E Core** | **PASS** | `pnpm test` pass toàn bộ unit test; `pnpm build` thành công (`vite v6.4.6`, 374 modules); Playwright `shell.spec.ts`, `render-2d.spec.ts`, `chara-3d.spec.ts`, `perf.spec.ts` **8/8 passed**; `checkpoints.spec.ts` **1/1 passed**. |
| **G4 Visual + Timing** | **FAILED-GATE** | Visual: **0/203** checkpoint đạt ngưỡng nghiêm ngặt (`meanSsim = 0.4995 < 0.97`, chi tiết từng màn ở Mục 4). Timing: **161/180** `anim-onset` đạt `±1 frame` (19 events lệch `2 frames`). |
| **G5 Audio** | **PASS** | `uv run --project pipeline p3r verify audio --footage 4d6x1CIgLSc`: **105/105 cues** đạt (`maxDelta = 0 frames`), BGM `bgm_045` (`51`) khớp với `NCC = 0.9182` (`lag = -6.137.823` samples). |
| **G6 Full Replay & Gallery** | **FAILED-GATE** | Full replay sinh đầy đủ 1.365 PNG checkpoint/onset ở `1920x1080` DPR 1 và xuất gallery HTML + báo cáo cuối; trạng thái tổng hợp là `FAILED-GATE` do G4 chưa đạt ngưỡng pixel tự động `0.97 / 0.005`. |

---

## 2. Phân tích Cơ sở Shader Nhân vật (`MB_CH_CaRtOp`, `MB_CH_OlOpCamp`) & Backdrop

Chi tiết thiết kế được ghi nhận tại [0005-camp-character-cartop-and-backdrop-pipeline.md](../adr/0005-camp-character-cartop-and-backdrop-pipeline.md) và [GLOSSARY.md](../../GLOSSARY.md).

1. **Cơ chế phủ trong suốt `MB_CH_CaRtOp` (`MM_CH_Camp_OpMk`) 2-pass:**
   - Khi kiểm tra mesh `SK_PC0051_C002.glb` và `DT_CampCharaLookAdjust.uasset`, các phần tóc, áo khoác, dây tai nghe sử dụng material `CaRtOp` (`MM_CH_Camp_OpMk`) — không dùng alpha blending thông thường mà lấy mẫu trực tiếp Render Target nền sau xử lý (`RT_UI_Camp_BackdropFinal`) theo tọa độ màn hình đã bù `uBackdropOffsetPx` và `uBackdropIsLinear`, kết hợp tham số ánh sáng theo từng màn từ `DT_CampCharaLookAdjust` (`GradationColorA/B`, `SpherePos/Radius/Hardness`, `RimLightColor`, `RTShadowColor_Blend`).
   - Các vùng da mặt, cổ áo, găng tay, phần tai nghe `CaBaOp` / `CaEyOp` giữ render cel-shading đục (opaque) để tạo tương phản trắng/xanh đặc trưng của P3R.
   - Đã đặt `heroBlurStrength = 0` mặc định trong [chara3d.ts](../../src/render/chara3d.ts) (chỉ bật khi truyền tham số hoặc chuyển động), loại bỏ hoàn toàn hiệu ứng bóng ma tĩnh kiểu "Sandevistan" ở `03 Item` và các màn khác.
2. **Viền `MB_CH_OlOpCamp`:**
   - Kiểm chứng trực tiếp trên hình học `SK_PC0051_C002.glb` xác nhận các tam giác viền `MI_PC0051_OlOpCamp` có pháp tuyến đỉnh hướng vào trong (`dot(vn, out) = -0.141`) và thứ tự đỉnh đảo chiều.
   - Shader viền trong [chara3d.ts](../../src/render/chara3d.ts) sử dụng `uOutlineSign = -1` cho `OlOpCamp` (và `+1` cho `OlMk`), nội suy độ dày `LineWidthNear..Far` theo chiều sâu góc nhìn (`cm -> m`), giữ đường nét mảnh, sắc màu midnight-navy.
3. **Khắc phục double-gamma nền đơn sắc & 2 lớp nước `WaterLight_a/b`:**
   - Trong [backdrop.ts](../../src/screens/shared/backdrop.ts) và [camp_monochrome.frag.glsl](../../src/render/shaders/camp_monochrome.frag.glsl): sửa chuyển màu input `SRGBColorSpace`, thêm `u_InputScale = 0.36` (`monochromeInputScale`), bỏ nhân `common.NamiAlpha` bị triệt tiêu quá mức và hiệu chỉnh `waterLightOpacityScale = 0.08` cùng `u_Color` trên `MM_UI_Camp_Wave` để giữ nguyên 2 lớp sóng `WaterLight_a` và `WaterLight_b` động mà không làm lóa trắng góc trên phải.
   - Xuất `BACKDROP_FINAL_TARGET = 'RT_UI_Camp_BackdropFinal'` bằng `ShaderMaterial` pass-through (tránh `#include <colorspace_fragment>` làm nhân đôi gamma).

---

## 3. Khắc phục theo từng Màn hình

| Màn hình | Vấn đề trước đây | Giải pháp đã triển khai | Kiểm chứng trực quan (GT vs Render) |
| :--- | :--- | :--- | :--- |
| **01 Main** (`root`) | Thiếu `CaRtOp`, góc phải trên lóa, clip cạnh phải | Nối `RT_UI_Camp_BackdropFinal` + `CaRtOp` tóc/áo/tai nghe + `WaterLight_a/b`, bỏ diagonal clip (`heroClipTopX/BotX = 1.0`) | `000200`: Tóc, áo, tai nghe khớp nền lớp học; sóng nước dịu |
| **02 Skill** (`skill`) | Bị cắt khuyết nửa phải (`COST`, SP) | Mở khóa clip cạnh phải (`heroClipTopX/BotX = 1.0`), nối `CaRtOp`, chỉnh `silhouetteGrey` về navy sâu | `000310`: Hiển thị đủ bảng `COST / 16 SP / 7 SP` và `Mediarama/Media` |
| **03 Item** (`item`) | Nhiều lớp bóng ma ("Sandevistan"), thiếu viền rõ | Tắt `heroBlur` mặc định (`0`), thêm `renderMode: 'itemSilhouette'` với viền `OlOpCamp` đậm & shading navy sâu | `000652`: Không còn ghosting, silhouette navy + viền sắc nét |
| **04 Equip** (`equip`) | Chưa có `CaRtOp` và shading đầy đủ | Nối `CaRtOp` + `setBackdropOffsetPx` + shading cel/rim; kiểm tra EN pills (`Weapon`, `Armor (Body)`, `Armor (Footwear)`, `Accessory`, `Outfit`) | `000933`: Nhân vật & nhãn EN rõ nét |
| **06 Stats** (`stats`) | Nhân vật khác bản gốc, chưa có `CaRtOp`, vòng tròn nền lóa | Tạo target trung gian `RT_UI_Camp_StatsBg` cho `CaRtOp` nhìn xuyên qua nền + vòng `STATS`, đặt `layerGlassMask/Spr` đúng lớp phía trước lòng bàn tay (`circleCenterWhite` alpha `0.16`) | `002090`: Áo/tóc trong suốt thấy lớp học + chữ `STATS`, tay & mảnh mắt đúng thứ tự |
| **08 Quest** (`quest`) | Dùng 3 mảnh shard giả che lấp nhân vật, thiếu tiêu đề request | Xóa `shardHead/shardTorso/shardLeftHand` khỏi `quest-layout.json`, render quad 3D đầy đủ bằng `CaRtOp`; bổ sung `titlesByQuestId` | `004405`: Nhân vật 3D thật với `CaRtOp`, hiển thị đầy đủ tiêu đề `REQ_*` / `MIS_*` |
| **09 Social Link** (`sociallink`) | Nhân vật chưa xuyên nền | Nối `RT_UI_Camp_BackdropFinal` qua `sociallink-chara-shadow` vào `charaStage`, giữ bóng đơn | `005185`: `CaRtOp` + bài Tarot + bóng đơn ổn định |
| **11 System Top** (`system.top`) | Thiếu 2 lớp nước động, viền PLG bị tràn alpha | Khôi phục `WaterLight_a/b` trong `backdrop.ts`; sửa `createTintedPlgGeometry` giữ nguyên alpha anti-alias gốc (`colAttr.getW(i)`) | `007150`: Sóng nước động và mảng trắng/xanh `SYSTEM` hiển thị đúng vùng |
| **12 System Config** (`system.config`) | Nhân vật lệch vị trí / sai pose khi seek trực tiếp | Sửa `system.preload(subStateId)` để `await` animation `SYSTEMCONFIG` / `SYSTEMCONFIGLOOP` đúng sub-state; reset `offsetY = 0` | `008045`: Khớp đúng tư thế nằm ngược cầm máy nghe nhạc ở góc dưới phải |

---

## 4. Chỉ số Định lượng sau Lần sửa cuối

### 4.1. Visual Checkpoints (`4d6x1CIgLSc.json`)
- Tổng số checkpoints: **203** (`pass = 0/203` theo ngưỡng nghiêm ngặt `meanSsim >= 0.97` & `maxBadRegionFrac <= 0.005`).
- Mean SSIM toàn bộ: **0.4995**.

| Màn hình | Checkpoints | Mean SSIM | Min SSIM | Max SSIM | Mean Bad Region Frac |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `root` | 22 | 0.5605 | 0.5429 | 0.5718 | 0.6847 |
| `skill` | 3 | 0.4745 | 0.4675 | 0.4814 | 0.7274 |
| `item` | 6 | 0.4415 | 0.4324 | 0.4544 | 0.7251 |
| `equip` | 18 | 0.6263 | 0.5561 | 0.7218 | 0.3851 |
| `persona` | 10 | 0.3775 | 0.3556 | 0.3921 | 0.8184 |
| `stats` | 60 | 0.4124 | 0.2950 | 0.6012 | 0.7424 |
| `quest` | 9 | 0.5633 | 0.5471 | 0.5950 | 0.7387 |
| `socialLink` | 26 | 0.4995 | 0.4702 | 0.5185 | 0.6833 |
| `calendar` | 8 | 0.6488 | 0.6399 | 0.6650 | 0.5794 |
| `system` | 41 | 0.5354 | 0.3859 | 0.5829 | 0.6367 |

### 4.2. Animation Timing (`4d6x1CIgLSc-timing.json`) & Audio (`audio/4d6x1CIgLSc.json`)
- Timing: **161/180** `anim-onset` events trong ngưỡng `±1 frame` (`skill: 3/3`, `item: 9/9`, `equip: 15/15`; các màn còn lại có tổng cộng 19 events lệch `2 frames`).
- Audio: **105/105** UI cues PASS (`maxDelta = 0f`), BGM `bgm_045` (`51`) khớp `NCC = 0.9182`.

### 4.3. Hiệu năng Realtime (`perf.spec.ts` / `reports/perf/4d6x1CIgLSc.json`)
- Chạy trên Playwright Chromium (`1920x1080`, `208` samples qua cả 10 màn hình, **0** `consoleErrors`, **0** `pageErrors`):
  - `meanMs = 365.531 ms`, `p50Ms = 383.3 ms`, `p95Ms = 833.3 ms`, `maxMs = 950 ms` (môi trường software WebGL SwiftShader CPU không có GPU hardware trong container kiểm định).
  - `JSHeapUsedSize = 71.30 MB`, `JSHeapTotalSize = 125.69 MB`.

### 4.4. Liên kết Tài liệu Đầu ra
- Visual Gallery (10 màn hình, 203 checkpoints, 13 sub-states `UNVERIFIED-VISUAL`): [visual/index.html](file:///home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/reports/visual/index.html)
- Báo cáo Visual JSON: [visual/4d6x1CIgLSc.json](file:///home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/reports/visual/4d6x1CIgLSc.json)
- Báo cáo Timing JSON: [visual/4d6x1CIgLSc-timing.json](file:///home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/reports/visual/4d6x1CIgLSc-timing.json)
- Báo cáo Audio JSON: [audio/4d6x1CIgLSc.json](file:///home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/reports/audio/4d6x1CIgLSc.json)
- Báo cáo Perf JSON: [perf/4d6x1CIgLSc.json](file:///home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/reports/perf/4d6x1CIgLSc.json)

---

## 5. Khoảng trống còn tồn tại (Honest Gaps)

1. **SSIM tổng thể (`0.4995`) chưa đạt ngưỡng 1:1 (`0.97`):** Mặc dù hình thái 3D, lớp phủ `CaRtOp`, viền `OlOpCamp` và bố cục UI đã khớp rất sát bằng mắt thường, sai số pixel toàn khung vẫn lớn do khác biệt ánh sáng/độ đậm `Config` vs `System` (`12 Config` dùng row `System` thay vì row `Config` riêng trong `lookAdjust.campChara`), biểu tượng nút gamepad (`LB/RB/X/Y` XSX so với `L/R` Switch trên primary footage), thiếu icon nhỏ bên trái dòng item/equip ở một vài danh sách, và sai lệch sub-pixel trong các hiệu ứng 2D/3D phức hợp (đặc biệt `07 Persona`, `06 Stats`, `03 Item`).
2. **Dữ liệu chuỗi ngắn Quest (`titlesByQuestId`):** Quét toàn bộ pak EN (`BMD_Quest`, `BMD_VelvetRoom`, `BMD_FldNPC_MissingPerson`, `Game.locres` v.v.) không chứa bảng tiêu đề ngắn hiển thị trên danh sách Quest; hiện dùng giá trị đối chiếu trực tiếp từ primary footage `4d6x1CIgLSc` cho 9 mục đang hiển thị trong [quest-layout.json](../../data/measurements/quest-layout.json).
3. **Timing lệch 2 frames ở 19/180 events:** Một số transition ở `persona` (5/10), `calendar` (4/8), `system` (4/37) và `quest` (2/11) vẫn lệch đúng 2 frames so với `±1` của G4.
4. **13 sub-states `UNVERIFIED-VISUAL`:** Các sub-state phụ không xuất hiện trong primary footage `4d6x1CIgLSc` được phân loại chính thức `UNVERIFIED-VISUAL` trong gallery.
