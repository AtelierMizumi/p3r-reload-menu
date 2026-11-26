# Kế Hoạch Hoàn Thiện Visual Parity, Shader & Input Tương Tác (`afk/2026-11-26`)

> **Trạng thái nền (`HEAD = 81eb0c0` trên nhánh `afk/2026-11-26`):**
> Hai commit `b24b4d2` và `81eb0c0` (đã pass `tsc --noEmit`, `pnpm test` 34/34 files & 119 tests, `pnpm test:gates` 6/6) đã xử lý xong:
> - `BUG-SHADE-03` (Font Sans `FOT-SkipPro-E` + `loadBootFonts()` trong `persona`/`equip`/`system` + `src/render/fontCss.ts`).
> - `BUG-INPUT-02` & `BUG-INPUT-03` (Phím PC `Arrows`/`Enter`/`Esc`/`Backspace`/`Q`/`Tab`/`F`/`[`/`]`, `wheel`, chuột phải `cancel`, `activeInputDevice` tự đổi glyph `_Win64` ↔ `_XSX` trong `keyhelp.ts` & `app.ts`).
> - `BUG-LOAD-01` (`createRetryableOnce` trong `src/engine/preload.ts`, `calendar` preload an toàn, giữ frame cũ khi chờ preload ở chế độ realtime).
> - Nửa đầu `BUG-INPUT-01` (phát `PointerInput` tọa độ `1920x1080` trong `src/engine/input.ts`, **chưa nối hit-test vào 10 màn hình**).
> - Nửa đầu `BUG-SHADE-01` (vá `updateGeometryAt` kiểm tra `userData.uimSource === def` trong `src/render/uim.ts`).

> **Mục tiêu bản kế hoạch này:** Hoàn tất **100% phần còn lại** của Wave A, toàn bộ Wave B, Wave C, kiểm chứng bằng ảnh & live Playwright Chuột/Bàn phím/Gamepad, rồi đồng bộ R2 & Worker live lên `https://p3r-menu.minhthuan.dev/` (không `git push`).

---

## Luật Bắt Buộc Trong Suốt Quá Trình Thực Thi

1. **Clean-Room tuyệt đối:** Cấm đọc, tìm kiếm hay tái sử dụng bất cứ thứ gì trong `/mnt/Baracuda/Archives/p3r-legacy-quarantine/`, `ateliermizumi*`, `atelier-hero-*` hoặc file `*.vrm` free.
2. **Git an toàn:** Tiếp tục làm trên nhánh `afk/2026-11-26`, commit sạch sau mỗi task hoàn chỉnh. **TUYỆT ĐỐI KHÔNG `git push`**, không sửa `main`, không commit file binary hay `src/generated/`.
3. **No Magic Values & Provenance Gate:**
   - Trong `src/**/*.ts` (trừ `src/generated/`), **CẤM** literal số ngoài `{-1, 0, 1, 2, 3, 4}` và **CẤM** màu literal (`#hex`, `rgb(`, `rgba(`, `hsl(`).
   - Mọi tọa độ, offset, góc, màu sắc mới phải lưu trong `data/measurements/*.json` và chạy `pnpm gen`.
4. **Không coi `root minMeanSsim < 0.97` là lý do dừng quy trình:** Vẫn giữ nguyên ngưỡng Gate G4 chuẩn (không hạ chuẩn, không sửa test theo code sai), nhưng hoàn tất trọn vẹn từng Wave A → B → C rồi tổng hợp số đo SSIM + Timing + bằng chứng ảnh thực tế.
5. **TDD mỗi task:** Viết/chạy unit test FAIL trước → sửa code tối thiểu → `pnpm gen && pnpm exec tsc --noEmit && pnpm test && pnpm test:gates` PASS → mới chuyển task kế tiếp.

---

## Wave A (Phần Còn Lại) — Shader Mặt Nước, Hard Drop Shadow & Mouse Hit-Testing

### Task A1 — Hoàn thiện `BUG-SHADE-01`: 2 Lớp Mặt Nước (`WaterLight_a/b` + `VeryWeak1` Blur + `Wave`)
- **Sự thật đã xác minh từ pak UE5:** Toàn bộ `UIM_*.json` chỉ có các trường `['Indices', 'animFormat', 'coordinate', 'frameNum', 'geomFormat', 'indexNum', 'p2DAnimVertex', 'p2DGeomVertUV', 'p2DGeomVertex', 'polygonNum', 'vertexNum']` — **UIM của `WaterLight_a/b` không chứa vertex color**. Độ mềm của 2 lớp nước trong game gốc đến từ **`NamiGaussType = "EUIGaussType::VeryWeak1"`** (pass Gaussian blur) kết hợp `NamiTopAColor`/`NamiTopBColor`, `NamiTopAOfsPos`/`NamiTopBOfsPos`, `NamiAlpha = 0.05` trong `DT_CampCommonParam`, và UV animation của `MM_UI_Camp_Wave`.
- **File chính:** `src/screens/shared/backdrop.ts`, `src/render/compositor.ts` (hoặc shader blur nhẹ trong `src/render/shaders/`), `data/measurements/root-layout.json`.
- **Việc cần làm:**
  1. Kiểm tra tọa độ & trục Y (`scale`, `ofsA/ofsB`, hướng ortho camera `0..1080`) của `waterAMesh`, `waterBMesh`, và `waveMesh` (`UIM_UI_Camp_In` / `UIM_UI_Camp_Loop_L`) trong `src/screens/shared/backdrop.ts` so với `ground-truth/4d6x1CIgLSc/frames/000200.png` & `000250.png`.
  2. Thay vì vẽ `waterAScene`/`waterBScene` sắc cạnh thẳng lên `RT_UI_Camp_Temp1`, render chúng vào target trung gian (`RT_UI_Camp_WaterTemp`) rồi chạy pass **Gaussian blur (`VeryWeak1`)** trước khi composite vào `RT_UI_Camp_Temp1` theo thông số `Nami*Color` / `NamiAlpha` / `addA` / `addB` đúng của từng màn hình (`Top`, `Skill`, `Item`, `Equip`, `Persona`, `Commu`, `Calendar`, `Config`...).
  3. Kiểm tra `waveMat` (`camp_wave.frag.glsl`) + `UIM_UI_Camp_In`/`Loop_L`: loại bỏ phần lóe cục cyan sắc cạnh ở góc phải trên, giữ ánh sáng phản chiếu lấp lánh dịu như GT `000200.png`.
- **Kiểm chứng:** Unit test cho pass blur & cấu hình layer của `createCampBackdrop`; render kiểm tra frame `000200.png` & `000250.png` đối chiếu bằng `read_file`.

### Task A2 — `BUG-SHADE-02`: Hệ Thống Hard Drop Shadow Toàn Cục
- **Bằng chứng đối chiếu:** `000984.png` (bóng cứng xám xanh lệch phải ~40px sau máy MP3, dây tai nghe và thân Makoto); `002090`/`001506`/`000652`/`008045` (hard drop shadow sau nhãn `Guide`, tiêu đề ngắn `Check Status`, keyhelp & thanh chọn).
- **File chính:** `src/render/chara3d.ts` (hoặc shared `CHARA_MASK_FRAG` helper), `src/screens/{equip,item,skill,stats,system,root}/index.ts`, `src/screens/shared/keyhelp.ts`, `data/measurements/*-layout.json`.
- **Việc cần làm:**
  1. Tách một shared helper/shader snippet cho blit 3D character render target hỗ trợ tùy chọn `dropShadow: { offsetX, offsetY, color, opacity }` (sample `uCharaTex.a` tại `vUv - shadowOffsetUv` phía sau alpha nhân vật chính — **không tốn thêm 3D render pass**).
  2. Cấu hình tham số hard drop shadow theo `data/measurements/*-layout.json` cho các màn hình có shadow nhân vật (đặc biệt `equip`, `stats`, `system`, `root`).
  3. Thêm helper bóng cứng nhất quán cho chữ `Guide`, `header` ngắn (`Check Status`) và các nhãn keyhelp.
- **Kiểm chứng:** Unit test cho helper blit/shadow uniform (`no-magic-values` clean).

### Task A3 — Hoàn Thành `BUG-INPUT-01`: Mouse Hit-Testing Hover & Click Trên Cả 10 Màn Hình
- **Hiện trạng:** `src/engine/input.ts` đã phát `pointerListeners` (`type: 'move' | 'down'`, `x`, `y` trong logical `1920x1080`) nhưng chưa có màn hình nào đăng ký nhận.
- **File chính:** `src/engine/input.ts` (hoặc `src/engine/hitTest.ts` gọn gàng), `src/app.ts`, và 10 screen module `src/screens/{root,skill,item,equip,persona,quest,sociallink,stats,calendar,system}/index.ts`.
- **Việc cần làm:**
  1. Thiết kế cơ chế hit-region nhẹ (danh sách các vùng chữ nhật / đa giác nghiêng đã vẽ ở frame hiện tại cùng callback `onHover` & `onClick`) hoặc route sự kiện `pointer` qua `ScreenModule.onPointer?(ev, frame)` từ `src/app.ts` trong chế độ `realtime`.
  2. Hỗ trợ tối thiểu trên đủ 10 màn:
     - **Hover (`move`):** Di chuyển con trỏ chọn tới item/tab/ô ngày/card nằm dưới con trỏ chuột.
     - **Left-click (`down`, button 0):** Nếu click vào hàng đang chọn (hoặc tab/nút `L`/`R`/`ZL`/`ZR` ở top banner, nút Confirm modal) thì kích hoạt `confirm`/`prevTab`/`nextTab` tương ứng; nếu click vào hàng khác thì chọn hàng đó (hoặc vào luôn trên root/sub-list theo hành vi UI tự nhiên, nhất quán test).
  3. Không phá vỡ deterministic replay (`mode === 'deterministic'`).
- **Kiểm chứng:** Unit test hit-testing đa giác nghiêng / danh sách ở các screen chính (`root`, `item`, `equip`, `persona`, `stats`, `calendar`, `system`) + kiểm tra chuột thật trên Playwright ở nghiệm thu cuối.

---

## Wave B — Khắc Phục Lỗi Nghiêm Trọng Tại `System Config` (`008045`) & `Party/Stats` (`002090`)

### Task B1 — `BUG-CONFIG-01..05`: Nền Cobalt Rộng, `CONFIG_BG_TARGET` & Mask `System Config` (`008045`)
- **File chính:** `src/screens/system/index.ts`, `data/measurements/system-layout.json`, `src/screens/system/helpers.ts`.
- **Việc cần làm:**
  1. **`BUG-CONFIG-01`:** Điều chỉnh `config.blueBoard` trong `data/measurements/system-layout.json` sao cho `BlueBoard` (`PLG_UI_Camp`, rộng `-899..+699`) phủ cobalt `#0d193d` từ mép trái vượt quá giữa màn hình (`x ≈ 1080` ở đỉnh, vát chéo xuống phải `x ≈ 1400+` ở đáy).
  2. **`BUG-CONFIG-02` & `BUG-CONFIG-03`:** Trong `src/screens/system/index.ts`:
     - Tạo render target trung gian `CONFIG_BG_TARGET` composite `backdrop` + shader `MM_UI_Camp_Config_BG` (`camp_config_bg.frag.glsl`) + `BlueBoard` (`plgBgScene`).
     - Truyền **`CONFIG_BG_TARGET`** (thay cho `BACKDROP_FINAL_TARGET` tại dòng 357) vào `charaStage.setBackdropTexture(...)` để shader nhân vật lấy mẫu đúng vùng cobalt tối thay vì lớp học xanh sáng.
     - Sửa `CHARA_MASK_FRAG` của `system/index.ts` (hiện đang trả thẳng `chara.rgb, chara.a`) để thực sự nhân `uHeroMaskTex` (`T_UI_HeroGaussMaskConfig.png`) và clip `uClipTopX`/`uClipBotX` khi `uHasMask > 0.5`.
  3. **`BUG-CONFIG-04` & `BUG-CONFIG-05`:** Tinh chỉnh vị trí/framing Makoto (`config.hero`) không thõng tay đâm xuống dòng prompt; thêm lớp additive cyan glow quanh MP3 + mảnh kính; dời `config.guide` không đè chữ `"do you"`, thêm đường kẻ ngang + hard shadow; đổi geometry thanh chọn `Game System Settings` sang chữ nhật bo nhẹ góc phải trên + viền đỏ hồng chuẩn `008045`.
- **Kiểm chứng:** Unit test `system.test.ts` + render kiểm tra frame `008045.png` bằng `read_file` đối chiếu trực tiếp với `ground-truth/4d6x1CIgLSc/frames/008045.png`.

### Task B2 — `BUG-STATS-01..04`: Gương Phản Chiếu + 4 Ngón Tay Tiền Cảnh, Khử Whiteout & Seam (`002090`)
- **File chính:** `src/screens/stats/index.ts`, `data/measurements/stats-layout.json`, `src/render/chara3d.ts`.
- **Việc cần làm:**
  1. **`BUG-STATS-01` (Ưu tiên cao nhất):** Khớp polygon & UV/position của `glassCutout` + `T_UI_Camp_Status_Character_Glass_0001.png` khít **100%** với mặt gương trong bàn tay trái Makoto theo pose `CampSTATUSStart`/`Loop`, **VÀ tách 4 ngón tay trên của bàn tay trái Makoto render ĐÈ PHÍA TRƯỚC tấm gương** (bằng stencil/cutout theo polygon mặt gương chừa vùng ngón tay hoặc 2-pass mask/mesh bàn tay). Hiệu chỉnh sắc độ gương về tương phản xanh xám-chàm sâu đúng `002090`.
  2. **`BUG-STATS-02`:** Tách/hạ alpha vòng `Status_SenterCircleBG` / `Status_STATUS` khỏi làm trắng bệch nền `STATS_BG_TARGET` truyền cho `heroStage`, xử lý dứt điểm đường cắt dọc `x ≈ 1140`, giữ nền xanh nước sâu & tương phản trắng-đen sắc nét trên tóc/áo Makoto.
  3. **`BUG-STATS-03` & `BUG-STATS-04`:** Thu gọn `partyList.barRightTopX/BotX` (~765px/750px); vẽ chữ `L`/`R` ở `topBanner` với viền đen kiểu badge sắc nét & kéo mũi tên `<` ra khỏi đầu thanh `Makoto`; bổ sung mảnh kính tam giác tiền cảnh trước ngực Makoto.
- **Kiểm chứng:** Unit test `stats.test.ts` + render kiểm tra frame `002090.png` bằng `read_file` đối chiếu với `ground-truth/4d6x1CIgLSc/frames/002090.png`.

---

## Wave C — Tinh Chỉnh `Item` (`000652`), `Persona` (`001506`), `Equip` (`000984`) & Bo Góc (`BUG-UI-01`)

### Task C1 — `BUG-UI-01` & `BUG-ITEM-01..05`: `Item Menu` (`000652`)
- **File chính:** `src/screens/item/index.ts`, `src/render/chara3d.ts`, `data/measurements/item-layout.json`.
- **Việc cần làm:**
  1. Giảm độ sáng trong nhánh `uItemSilMode` (`src/render/chara3d.ts:570-582`) và `item-layout.json` (`silDark`/`silLight`) bằng multiply/darken để Makoto chìm tối hơn nền nước xung quanh như `000652`.
  2. Đối chiếu `SPR_UI_Camp` chọn đúng bộ chân dung bust-cutout của màn `Item` + shadow backing màu nhân vật, loại bỏ phần hộp đen thừa lòi dưới `PARTY`/`NAVI`.
  3. Hạ `list.startY` từ `243` xuống vùng nền xanh, đổi hộp số lượng `× 16` thành hình chữ nhật bo góc nhẹ vuông vắn (không bo tròn con nhộng), dùng cyan sáng cho text item chưa chọn, và đảm bảo scrollbar hiển thị ở mép phải.
- **Kiểm chứng:** Render đối chiếu `000652.png`.

### Task C2 — `BUG-PERSONA-01..03`: `Persona List` (`001506`)
- **File chính:** `src/screens/persona/index.ts`, `data/measurements/persona-layout.json`, `src/render/chara3d.ts`.
- **Việc cần làm:**
  1. Chuyển layer `persona-arcana-word` (`DAWN OF A NEW TALE`) lên **SAU** `persona-chara3d` trong `src/screens/persona/index.ts` để chữ nằm bán trong suốt phía trước thân Black Frost.
  2. Hiệu chỉnh ánh sáng rim/fill và emissive bên trong mắt/miệng đỏ cho nhánh `desc.kind === 'persona'` trong `src/render/chara3d.ts` để Black Frost nổi khối mũ tím/má/răng nanh rõ nét.
  3. Sửa pill Arcana thành chữ nhật bo góc nhẹ, dùng `listTextCyan` cho chữ Persona chưa chọn, thu gọn `listTopWhiteWedge` không che `42 · Seiryu`, bỏ đuôi nghiêng trái dưới của thanh chọn trắng, thêm confetti hồng/cam.
- **Kiểm chứng:** Render đối chiếu `001506.png`.

### Task C3 — `BUG-EQUIP-01..03`: `Equip Menu` (`000984`)
- **File chính:** `src/screens/equip/index.ts`, `data/measurements/equip-layout.json`, `src/render/chara3d.ts`.
- **Việc cần làm:**
  1. Chỉnh `lookAdjust`/env tint lên phần da mặt Makoto tại `Equip` để mặt trắng sáng sắc nét (không phủ cyan), giữ bóng tối tương phản trên tóc/áo khoác.
  2. Nối Global Hard Drop Shadow (`BUG-SHADE-02`) sau MP3/dây tai nghe/Makoto (~40px lệch phải) + thêm mảnh kính tiền cảnh.
  3. Thu mỏng header trắng trên & dải trắng chéo bên phải cho khớp `000984`, đổi chữ trang bị chưa chọn sang cyan Sans, thêm đường kẻ ngang + shadow cho `Guide`.
- **Kiểm chứng:** Render đối chiếu `000984.png`.

---

## Nghiệm Thu Cuối & Cập Nhật Production

1. Chạy full suite kiểm chứng sau edit cuối:
   `pnpm gen && pnpm exec tsc --noEmit && pnpm test && pnpm test:gates && pnpm build && uv run --project pipeline pytest`
2. Chạy `PLAYWRIGHT_PORT=4191 pnpm verify` (cập nhật Timing & SSIM toàn bộ 10 màn), mở xem bằng `read_file` cả 5 cặp `002090`, `001506`, `000652`, `000984`, `008045` + `000200` (`root`) + `calendar`.
3. Kiểm chứng Playwright live interaction (`1920x1080`) trên Vite local: test thật chuột (hover + click chọn/confirm + scroll + chuột phải cancel), phím PC (`Arrows/Enter/Esc/Q/Tab`), và giả lập gamepad để xác nhận KeyHelp tự đổi `_Win64` ↔ `_XSX` tức thì, `0` lỗi console/HTTP.
4. Upload mọi thay đổi & cập nhật deploy live Cloudflare (KHÔNG `git push`):
   `CI=1 node scripts/upload-r2-assets.mjs < /dev/null && CI=1 pnpm run deploy < /dev/null && node scripts/verify-cloudflare-live.mjs https://p3r-menu.minhthuan.dev/ && node scripts/capture-playground.mjs https://p3r-menu.minhthuan.dev`
5. Cập nhật `docs/reports/AFK-MORNING-REPORT.md` với số liệu Timing/SSIM/Perf/Commit mới nhất và commit sạch trên `afk/2026-11-26`.
