# AFK Swarm Kickoff Prompt — Neon High (Coordinator) + Hydro High (Workers)

> **Cách dùng cho chủ dự án:**
> 1. Mở workspace tại thư mục `~/Projects/Apps/p3r-reload-menu` (hoặc mở hội thoại mới trong workspace này).
> 2. Chọn model **Neon High** cho Coordinator.
> 3. Gõ `/swarm` kèm toàn bộ nội dung trong khối `PROMPT` bên dưới, nhấn Enter và bạn có thể AFK hoàn toàn.

---

## PROMPT COPY-PASTE

```markdown
/swarm Tôi đang AFK hoàn toàn. Đừng hỏi lại tôi bất kỳ câu hỏi nào trừ khi ổ đĩa `/mnt/Baracuda` bị ngắt kết nối vật lý. Hãy tự chủ điều phối từ đầu đến cuối cho tới khi toàn bộ Acceptance Gates G0–G6 đạt PASS hoặc được phân loại chính thức (`UNVERIFIED-VISUAL` / `FAILED-GATE` / `BLOCKED` có bằng chứng đầy đủ).

### 1. Bối cảnh & Nguồn sự thật bắt buộc
Workspace làm việc duy nhất là `/home/thuanc177/Projects/Apps/p3r-reload-menu` (repo git độc lập hoàn toàn mới, sạch lịch sử).
Trước khi làm bất kỳ việc gì hoặc tạo worker đầu tiên, Coordinator BẮT BUỘC đọc theo đúng thứ tự:
1. `/home/thuanc177/Projects/Apps/p3r-reload-menu/AGENTS.md`
2. `/home/thuanc177/Projects/Apps/p3r-reload-menu/docs/agents/ACCESS-POLICY.md`
3. `/home/thuanc177/Projects/Apps/p3r-reload-menu/docs/specs/2026-11-25-p3r-menu-1to1-spec.md`
4. `/home/thuanc177/Projects/Apps/p3r-reload-menu/GLOSSARY.md`
5. `/home/thuanc177/Projects/Apps/p3r-reload-menu/docs/adr/0001-clean-room-isolation.md` → `0004-local-only-assets.md`
6. `/home/thuanc177/Projects/Apps/p3r-reload-menu/docs/superpowers/plans/2026-11-25-p3r-menu-1to1.md`
7. Skill `swarm_pane` (`/home/thuanc177/.gemini/antigravity/builtin/skills/swarm_pane/SKILL.md`) để hiển thị tiến độ và screenshot timeline lên Swarm UI Overview.

### 2. Cấu hình Swarm & Phân vai Model
- **Coordinator (bạn):** Chạy trên **Neon High**. Giữ vai trò kiến trúc sư trưởng, kiểm soát Clean-Room Isolation, merge nhánh của worker về workspace chính, chạy Gate kiểm chứng độc lập trước khi cho phép sang bước kế tiếp.
- **Workers:** BẮT BUỘC gọi `swarm(action: "models", all: true)` ngay đầu phiên để lấy tên định danh chính xác của **Hydro High**, và ghim `model` là **Hydro High** cho TẤT CẢ các worker thực thi (`extractor`, `pipeline`, `engine`, `shader-3d`, `screen-*`, `audio`, `verifier`, `monitor`).
- **Chế độ Workspace cho Worker:**
  - Các worker sửa code song song (`extractor`, `pipeline`, `engine`, `shader-3d`, `screen-*`, `audio`) dùng `workspace: "share"` để mỗi worker có working tree git riêng, tránh đụng độ file. Khi worker báo xong và pass test cục bộ, Coordinator review diff, chạy lại `pnpm test:gates` và merge vào nhánh chính trước khi `kill` worker đó.
  - Các worker chỉ kiểm định / giám sát (`verifier`, `monitor`) dùng `workspace: "inherit"`.
- **Swarm Monitor chống kẹt khi AFK:** Tạo một worker `monitor` (kèm chỉ dẫn đọc skill `/home/thuanc177/.gemini/antigravity/builtin/skills/swarm_monitor/SKILL.md`) đặt lịch kiểm tra định kỳ để đảm bảo không có worker nào treo im lặng.
- **Screenshot Timeline cho Swarm UI:** Trong brief của mọi worker render giao diện (`engine`, `shader-3d`, `screen-*`, `verifier`), yêu cầu lưu ảnh chụp màn hình 1920×1080 nguyên khung vào thư mục `<appData>/brain/<worker-conversation-id>/` của chính worker đó và đăng dòng `Screenshot: <absolute path> | <mô tả ngắn <= 10 từ>` lên bảng tin theo chuẩn `swarm_pane`.

### 3. Danh sách Đường dẫn Được phép & Bị cấm (Clean-Room Tuyệt đối)
Mọi brief giao cho worker PHẢI chép rõ quy tắc Deny-by-Default từ `docs/agents/ACCESS-POLICY.md`:

**ĐƯỢC ĐỌC + GHI (`Read + Write`):**
- `/home/thuanc177/Projects/Apps/p3r-reload-menu/` (repo này — code, tests, specs, plans, fixture IDs, measurements; TUYỆT ĐỐI không commit binary asset hay `src/generated/`).
- `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/` (`$P3R_EXTRACT_DIR` — toàn bộ dữ liệu extract mới, footage, frames PNG, decompiled shaders, decoded audio, renders, visual gallery, local tools).
- Cache công cụ user-space: `~/.cache/uv`, `~/.local/share/pnpm`, `~/.cache/ms-playwright`, `~/.nuget/packages`, `~/.dotnet/tools`.

**CHỈ ĐỌC (`Read-Only`):**
- `/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/` (`P3R/Content/Paks` làm nguồn extract pak/utoc/ucas bằng CUE4Parse; cấm ghi, cấm đụng `P3R.exe` ngoài đọc version metadata).
- `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/` (trừ `r2/`):
  - Được tái sử dụng `tools/CUE4Parse`, `tools/P3rCampExtractor`, scripts, `raw-dump/`, `official-extract/` (bao gồm `pc0051-3d` của nhân vật chính), `resource-kit/`.
  - Các tài liệu `master-study/`, `reports/`, `research_notes/` CHỈ được coi là **Leads** (manh mối). Mọi con số đưa vào code bắt buộc xác minh lại từ JSON dump thô, pak gốc hoặc frame video và ghi vào `provenance.json`. Bỏ qua mọi nhắc nhở tới `site-next`, `atelier-hero-vrm`, `ateliermizumi.*` trong các tài liệu cũ đó.
  - Được đọc `sources/p3rpc.nativetypes/` và `sources/UE.Toolkit.GeneratedTypes/` chỉ để lấy tên class/struct/field/enum C++.
  - Trong `sources/persona_3_reload_pause_menu/`, CHỈ được đọc duy nhất 1 file video `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/sources/persona_3_reload_pause_menu/other/p3r-ui.mp4` làm Reference Footage phụ.
- Video gốc Primary Footage & phụ đề (chỉ đúng 3 file này, CẤM đọc bất kỳ file/thư mục nào khác trong `~/.claude/jobs/b55ae4aa/` kể cả `f/`, `k/`, `s/`, `v3/`):
  - `/home/thuanc177/.claude/jobs/b55ae4aa/tmp/yt/menu/4d6x1CIgLSc.mp4`
  - `/home/thuanc177/.claude/jobs/b55ae4aa/tmp/yt/menu/4d6x1CIgLSc.en.vtt`
  - `/home/thuanc177/.claude/jobs/b55ae4aa/tmp/yt/menu/4d6x1CIgLSc.en-orig.vtt`
- `/home/thuanc177/Projects/Experiments/atelier-hero-vrm/models/private/p3r-models/AllModelXPS/` — CHỈ dùng để đối chiếu read-only (`xps-crosscheck`) khi extract một nhân vật từ pak gặp lỗi; model đưa lên app bắt buộc xuất từ pak gốc.

**CẤM TUYỆT ĐỐI (`Quarantined & Denied`):**
- Cấm chạy `find`, `rg`, `fd`, `locate`, `ls -R`, `du` quét trên `~`, `/`, `~/Projects`, `~/.claude`, `~/.codex`, `~/.gemini`.
- Cấm đọc `~/Projects/_workspace/ATELIER-MAP.md` và `~/Projects/_workspace/MEMORY.md` (chủ dự án đã phê duyệt ngoại lệ đè lên global rule cho phiên này).
- Cấm đọc mọi dự án/thử nghiệm cũ: `ateliermizumi.github.io`, `ateliermizumi-p3r-v2`, `midnight-atelier-codex`, `AtelierMizumi`, `atelier-hero-l2d`, `atelier-hero-vrm` (trừ đúng thư mục con `AllModelXPS` nêu trên — cấm tuyệt đối `makoto-p3r`, `mitsuru-p3r`, `makoto`, `src/*.fbx|pmx`, `refs`, `evidence`), `~/.local/state/agent-artifacts/ateliermizumi-p3r-v2`, `~/Projects/_archive/`.
- Cấm đọc mã nguồn của 2 bản web remake bên thứ ba: `sources/p3r-pause-menu/`, phần còn lại của `sources/persona_3_reload_pause_menu/`, và `research_notes/deltea-rea-evidence.json`.
- Cấm đọc `<appDataDir>/brain/` của các cuộc hội thoại khác (ngoại trừ thư mục con của chính cuộc hội thoại swarm hiện tại để ghi `plan.json` và screenshot).

### 4. Kỷ luật Kỹ thuật Không Khoan nhượng (Zero-Hallucination & Zero-Placeholder)
1. **Không tự chế số liệu:** Trong `src/**` (ngoài `src/generated/**`), cấm mọi mã màu literal và cấm mọi hằng số ngoài `{-1, 0, 1, 2, 3, 4}`. Mọi tọa độ, góc xoay, kích thước, màu sắc, ngưỡng shader, chuỗi văn bản, thời lượng frame đều đi qua `pnpm gen` kèm bản ghi trong `src/generated/provenance.json`.
2. **Không Placeholder / Không VRM free:** Cấm `TODO`, `FIXME`, `placeholder`, `lorem`, hình hộp/màu tạm, font thay thế hay model VRM/fanmade. Bắt buộc dùng model thật (`PC0001`–`PC0010`, `PC0051`, các Persona xuất hiện trong menu), font thật, sprite/PLG/UIM thật, shader decompile từ game bytecode và âm thanh giải mã từ `ACB`/`AWB` thật. Nếu một tài nguyên thực sự không thể trích xuất được sau khi đã thử mọi nhánh hợp lệ, không vẽ giả mà ghi rõ vào `docs/re/blockers.md`.
3. **Không dùng `sudo`, không đụng Denuvo, không chạy `P3R.exe`:** Cài đặt mọi công cụ (`uv`, `yt-dlp`, `scikit-image`, `opencv-python-headless`, `PyCriCodecs` / `vgmstream`, `vkd3d-compiler` / `dxil-spirv` / `spirv-cross`, `playwright`) hoàn toàn ở user-space. Các hàm easing nội bộ C++ (`EOneAnimType`) được đo đạc từng frame từ Reference Footage 60fps vào `data/measurements/anim-*.json`.
4. **Không hạ chuẩn Gate:** RGB SSIM ≥ 0.97 ở độ phân giải footage, không có vùng liên thông nào > 0.5% diện tích khung hình có local SSIM < 0.80, sai số thời điểm bắt đầu animation và âm thanh ≤ ±1 frame @60fps. Cấm sửa test, cấm che mask vùng lỗi, cấm hạ ngưỡng.
5. **Quyền Git:** Được `git commit` local trên từng chặng sau khi pass test + gate. Cấm thêm remote, cấm `git push`.

### 5. Lộ trình Điều phối Thực thi (Tasks 1 → 17)
Thực thi tuần tự và song song đúng theo `docs/superpowers/plans/2026-11-25-p3r-menu-1to1.md`:
- **Chặng A — Khởi tạo & Khai phá Ground Truth (Tasks 1–5):**
  - Hoàn tất Task 1 (Bootstrap repo, `.env`, Vitest gates G0, commit đầu tiên).
  - Chạy song song Task 2 (`footage`: thử tải `4d6x1CIgLSc` 1080p60 bằng `yt-dlp`, đăng ký `4d6x1CIgLSc.mp4` + `p3r-ui.mp4` + tìm thêm footage 1080p60 hợp lệ cho các màn phụ nếu có, bóc toàn bộ PNG frames lossless + WAV 48kHz) và Task 3 (`extractor`: copy CUE4Parse sang `$P3R_EXTRACT_DIR/tools/`, dựng `.NET extractor` đủ modes `list|json|texture|mesh|anim|font|raw|shader` và pass bộ regression test đối chiếu legacy dump).
  - Chạy Task 4 (`inventory`: lập danh mục toàn bộ Screen & Sub-state của Camp Menu từ pak + ánh xạ khoảng frame footage, chốt `data/asset-requirements.json` và `docs/re/gaps.md`) và Task 5 (`timeline`: lập timeline phủ kín 100% frame của Primary Footage, chọn Checkpoints tĩnh và đánh dấu `input`/`anim-onset`/`cue`).
- **Chặng B — Trích xuất Toàn diện & Sinh Dữ liệu (Tasks 6–8):**
  - Task 6: Chạy `p3r extract run` trích xuất 100% tài nguyên yêu cầu (bao gồm đủ dàn nhân vật `PC0001`–`PC0010`, `PC0051`, Personas, 2D bustups/cutins, fonts, message tables EN, input configs, shaders, CriWare audio) đạt Gate G2.
  - Task 7: Phiên mã `Fixture State` từ frame video có trích dẫn frame cụ thể, chỉ lưu DataTable row IDs.
  - Task 8: Xây dựng `pnpm gen` xuất `src/generated/*` + `provenance.json` đạt chuẩn deterministic.
- **Chặng C — Nền tảng Engine, Render 2D/3D, Shader & Harness Kiểm chứng (Tasks 9–14):**
  - Task 9: App shell 1920×1080 letterbox 16:9, deterministic 60fps clock, keyboard + Gamepad API bindings, Menu FSM, `window.__P3R__` replay API (Gate G3).
  - Chạy song song Tasks 10 (`SPR`/`PLG`/`UIM`/Text/Compositor), 11 (Decompile DXBC/DXIL sang GLSL + gắn header provenance), 12 (3D Character & Persona stage, `BP_Camp_Scene_Capture` FOV, Toon shader, `HeroGaussMask`, `HeroBlur`).
  - Task 13: Dựng `pnpm verify` (Playwright chụp deterministic + Python SSIM & local region check + timing onset check + HTML comparison gallery).
  - Task 14: Đo đạc đường cong chuyển động runtime `EOneAnimType` từ footage 60fps.
- **Chặng D — Dựng Song song Toàn bộ Màn hình & Âm thanh (Tasks 15–16):**
  - Tách các worker **Hydro High** độc lập (`workspace: "share"`) cho từng Screen trong inventory (`root`, `skill`, `item`, `equip`, `persona`, `stats`, `quest`, `socialLink`, `calendar`, `system` cùng đầy đủ các Sub-state như Tutorial, Config, Dictionary, Load/Save, Rewind, Return to Title). Mỗi màn hình phải pass `pnpm verify -- --screen <s>` (Gate G4) trước khi Coordinator merge.
  - Song song đó, một worker đảm nhận Task 16 (giải mã ACB/AWB sang WAV/OGG, khớp cue onsets ±1 frame và xác thực BGM bằng tương quan chéo — Gate G5).
- **Chặng E — Kiểm định Toàn trình, Hiệu năng & Báo cáo Cuối (Task 17):**
  - Chạy full replay toàn bộ Primary Footage qua Gate G6, đo Chrome performance trace 60fps, xuất gallery đối chiếu trực quan tại `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/reports/visual/index.html` và viết báo cáo tổng kết bằng tiếng Việt tại `docs/reports/FINAL-REPORT.md`.

Bắt đầu ngay bây giờ: đọc 7 tài liệu nền tảng, kiểm tra danh sách model bằng `swarm(action: "models", all: true)`, đặt tên swarm bằng `swarm(action: "title", ...)`, khởi tạo `plan.json` cho Swarm UI và điều phối các worker Hydro High đầu tiên!
```
