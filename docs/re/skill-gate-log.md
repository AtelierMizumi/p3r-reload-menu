# Screen `skill` (`skill.partySelect`, `skill.targetSelect`) Gate G4 Verification Log

Footage: `4d6x1CIgLSc` (`skill` — frames `[253, 500]`, 3 visual checkpoints: `310`, `440`, `498`; 3 timing events: `253`, `370`, `443`)
Sub-states:
- `skill.partySelect`: verified against `4d6x1CIgLSc` checkpoints (`310`, `440`, `498`) — **FAILED-GATE**
- `skill.targetSelect`: `UNVERIFIED-VISUAL` (unit-tested in `tests/unit/screens/skill.test.ts`, absent from footage `4d6x1CIgLSc`)

Thresholds (unchanged): `meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005` (`0.5%`), timing `|deltaFrames| <= 1`.
Overall Gate G4 Status: **FAILED-GATE**

## Summary Table

| Iteration | Visual `minMeanSsim` | Visual `maxBadRegionFrac` | `310` / `440` / `498` `meanSsim` | Timing Pass / `maxDeltaFrames` | Gate G4 |
| --- | --- | --- | --- | --- | --- |
| Iter 0 (Baseline) | `0.410625` | `0.775398` | `0.410625` / `0.416293` / `0.425377` | `2/3` passed (`deltaFrames = 3` at `370`) | FAILED-GATE |
| Iter 1 | `0.426276` | `0.767848` | `0.426276` / `0.433076` / `0.438277` | `2/3` passed (`deltaFrames = 2` at `370`) | FAILED-GATE |
| Iter 2 | `0.43204` | `0.767189` | `0.43204` / `0.443296` / `0.447367` | `2/3` passed (`deltaFrames = 2` at `370`) | FAILED-GATE |

---

## Iteration 0 (Baseline)

- **Visual (`verify --screen skill`)**: `passed = false`, `minMeanSsim = 0.410625`, `maxBadRegionFrac = 0.775398`.
  - Frame `310`: `meanSsim = 0.410625`, `maxBadRegionFrac = 0.775398`
  - Frame `440`: `meanSsim = 0.416293`, `maxBadRegionFrac = 0.756255`
  - Frame `498`: `meanSsim = 0.425377`, `maxBadRegionFrac = 0.760487`
- **Timing (`verify --screen skill`)**: `passed = false`, `2/3` passed:
  - `253` (`skill.enter`): `footageOnset = 253`, `renderOnset = 253`, `deltaFrames = 0` (`PASS`)
  - `370` (`skill.partySelect.confirm`): `footageOnset = 368`, `renderOnset = 371`, `deltaFrames = 3` (`FAIL`)
  - `443` (`skill.partySelect.cancel`): `footageOnset = 443`, `renderOnset = 443`, `deltaFrames = 0` (`PASS`)
- **Root causes diagnosed**:
  1. `heroClipTopX = 0.95`, `heroClipBotX = 0.92` left Makoto's lower-body mesh (`CampSkillLoop`) visible across the right half of the frame (`x = 1030..1920`), and Makoto lacked deep cobalt-navy shadow grading.
  2. Party rows used `startY = 93`, `rowHeight = 88.5`, `portraitScale = 0.505` instead of ground-truth `startY = 114`, `rowHeight = 67.5`, `portraitScale = 0.355`, hiding the `22.5px` row gaps and `LEADER`/`PARTY` black slanted backing.
  3. `COST` header, skill icons/names, `SkillInfo` panel, and `Guide` / `KeyHelp` (`drawKeyHelpBar` white-on-white over `rightWhiteWedge`) were misaligned or invisible on the white wedge.
  4. `focusFade` evaluated `focusDt / focusFadeFrames` (`0` on `frame === focusChangeFrame`), delaying `skill.partySelect.confirm` onset to `371`.

## Iteration 1

- **Changes applied**:
  - `data/measurements/skill-layout.json`: calibrated `partyPanel` (`startY = 114`, `rowHeight = 67.5`, `portraitScale = 0.355`, `badgeBoxTopX/BotX`), `wedges` (`leftWhiteWedge`, `bottomWhiteWedge`), `skillList` (`costHeaderX = 1492, costHeaderY = 97, costHeaderScale = 0.99`, `iconOffsetX = -14`, `iconScale = 0.36`, `nameOffsetX = 25`, `highlightLeftTopX = 1078`), `skillInfo` (`y = 645`), `guide` (`lineX = 1212`, `guideNavy`), and `backdrop` (`heroClipTopX = 0.68`, `heroClipBotX = 0.64`).
  - `src/screens/shared/keyhelp.ts`: added optional `color` option to `drawKeyHelpBar`.
  - `src/screens/skill/index.ts`: rendered black slanted badge backing behind `LEADER`/`PARTY`, switched `focusFade` to `(focusDt + 1) / focusFadeFrames` so frame `370` renders transition onset immediately, and tinted `Guide` prompt + `drawKeyHelpBar` with `guideNavy` over the right white wedge.
- **Visual (`verify --screen skill`)**: `passed = false`, `minMeanSsim = 0.426276`, `maxBadRegionFrac = 0.767848`.
  - Frame `310`: `meanSsim = 0.426276`, `maxBadRegionFrac = 0.767848`
  - Frame `440`: `meanSsim = 0.433076`, `maxBadRegionFrac = 0.750893`
  - Frame `498`: `meanSsim = 0.438277`, `maxBadRegionFrac = 0.761057`
- **Timing (`verify --screen skill`)**: `passed = false`, `2/3` passed (`253`: `deltaFrames = 0`; `370`: `footageOnset = 368, renderOnset = 370, deltaFrames = 2`; `443`: `deltaFrames = 0`).
- **Remaining gaps diagnosed**:
  1. Party portrait (`portraitOffsetX = 62` vs `42`) and stat columns (`Lv`/`HP`/`SP`) were `7..20px` right of ground truth; `bottomWhiteWedge` started too high (`y = 820` vs `918`); `titlePlg` (`S-K-I-L-L`) needed `+45px` X / `scale = 0.92`.
  2. Makoto's jacket edge extended slightly behind `Mediarama` (`0.68 -> 0.64/0.59`) and remained pale grey-blue `[80..108, 135..173, 177..199]` instead of deep cobalt-navy `[5..30, 12..39, 144..161]`.

## Iteration 2 (Final Pass)

- **Changes applied**:
  - `data/measurements/skill-layout.json`: refined `partyPanel` (`portraitOffsetX = 42`, `nameX = 302`, `slashX = 474`, `lvX = 508`, `hpX = 588`, `spX = 702`, `hpDigitX = 625`, `spDigitX = 738`), `bottomWhiteWedge` (`[0, 918, 895, 938, 1078, 1080, 0, 1080]`), `titlePlg` (`x = 215, y = 465, scale = 0.92`), `backdrop` (`heroClipTopX = 0.64, heroClipBotX = 0.59, heroClipFeather = 0.03`), and added `charaShadowNavy` / `charaHighlightTint`.
  - `src/screens/skill/index.ts`: added `uShadowNavy` / `uHighlightTint` luminance-graded duotone pass in `CHARA_SKILL_FRAG`.
- **Visual (`verify --screen skill`)**: `passed = false`, `status = FAILED-GATE`, `minMeanSsim = 0.43204` (`310`), `maxBadRegionFrac = 0.767189` (`310`).
  - Frame `310`: `meanSsim = 0.43204`, `maxBadRegionFrac = 0.767189`
  - Frame `440`: `meanSsim = 0.443296`, `maxBadRegionFrac = 0.740327`
  - Frame `498`: `meanSsim = 0.447367`, `maxBadRegionFrac = 0.750087`
- **Timing (`verify --screen skill`)**: `passed = false`, `2/3` passed (`253`: `deltaFrames = 0`; `370`: `footageOnset = 368, renderOnset = 370, deltaFrames = 2`; `443`: `deltaFrames = 0`).
- **Remaining Gap Summary**:
  1. Shared `createCampBackdrop` (`src/screens/shared/backdrop.ts`) outputs pale cyan `[108, 173, 199]` across the classroom backdrop instead of footage royal cobalt `[14, 20, 152]`, dominating the remaining SSIM difference across all 3 checkpoints.
  2. At `frame 370` (`skill.partySelect.confirm`), ground-truth footage has a pre-confirm bounce/motion spike at `367 -> 368` (`MAE = 2.3957`, exceeding `2.2` before `369 -> 370` `MAE = 3.4223`), so `timing.py` detects `footageOnset = 368` while the timeline event fires at `renderOnset = 370` (`deltaFrames = 2`).
