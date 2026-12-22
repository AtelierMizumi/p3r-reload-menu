import type { AudioEngine } from '../audio/engine';
import { getMotionMode, setMotionMode, subscribeMotionMode } from '../engine/motion';
import {
  enablePlayground,
  getPlaygroundState,
  setPlaygroundCharacter,
  setPlaygroundPropsEnabled,
  setPlaygroundTheme,
  subscribePlaygroundState,
} from './state';
import {
  getPlaygroundMeasurements,
  getPlaygroundTheme,
  type PlaygroundCharacterId,
  type PlaygroundThemeId,
} from './theme';

export interface PlaygroundController {
  readonly setCharacter: typeof setPlaygroundCharacter;
  readonly setTheme: typeof setPlaygroundTheme;
  readonly setProps: typeof setPlaygroundPropsEnabled;
  readonly enable: typeof enablePlayground;
  readonly getState: typeof getPlaygroundState;
}

/**
 * Mount the collapsible `?mode=playground` control drawer into `document.body`.
 * Reads all pixel dimensions and CSS colors from `measurements['playground-themes'].drawer`.
 */
export function mountPlaygroundDrawer(
  onChanged?: () => void,
  audio?: Pick<
    AudioEngine,
    'isMuted' | 'setMuted' | 'unlock' | 'subscribeSettings' | 'getSettings' | 'updateSettings' | 'getBgmTracks' | 'setBgmTrack'
  >,
): () => void {
  const m = getPlaygroundMeasurements().drawer;
  let collapsed = false;

  const container = document.createElement('aside');
  container.id = 'p3r-playground-drawer';
  container.style.position = 'fixed';
  container.style.right = `${m.rightPx}px`;
  container.style.top = `${m.topPx}px`;
  container.style.width = `${m.widthPx}px`;
  container.style.padding = `${m.padPx}px`;
  container.style.borderRadius = `${m.radiusPx}px`;
  container.style.zIndex = String(m.zIndex);
  container.style.fontSize = `${m.fontSizePx}px`;
  container.style.fontFamily = 'system-ui, -apple-system, sans-serif';
  container.style.background = m.bgCss;
  container.style.border = `1px solid ${m.borderCss}`;
  container.style.color = m.textCss;
  container.style.backdropFilter = 'blur(8px)';
  container.style.boxSizing = 'border-box';
  container.style.userSelect = 'none';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'space-between';
  header.style.gap = `${m.gapPx}px`;

  const title = document.createElement('strong');
  title.textContent = 'Persona Playground';
  title.style.letterSpacing = '0.04em';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.textContent = 'Hide';
  toggleBtn.style.background = 'transparent';
  toggleBtn.style.color = m.mutedCss;
  toggleBtn.style.border = `1px solid ${m.borderCss}`;
  toggleBtn.style.borderRadius = `${m.radiusPx / 2}px`;
  toggleBtn.style.padding = '2px 8px';
  toggleBtn.style.cursor = 'pointer';
  toggleBtn.style.fontSize = 'inherit';

  header.append(title, toggleBtn);
  container.appendChild(header);

  const body = document.createElement('div');
  body.style.display = 'flex';
  body.style.flexDirection = 'column';
  body.style.gap = `${m.gapPx}px`;
  body.style.marginTop = `${m.gapPx}px`;
  container.appendChild(body);

  function makeSectionLabel(text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.color = m.mutedCss;
    el.style.fontSize = '0.85em';
    el.style.textTransform = 'uppercase';
    return el;
  }

  function makeRow(): HTMLDivElement {
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.gap = `${m.gapPx}px`;
    return row;
  }

  function makeChoiceButton(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.flex = '1';
    btn.style.padding = '6px 8px';
    btn.style.borderRadius = `${m.radiusPx / 2}px`;
    btn.style.border = `1px solid ${m.borderCss}`;
    btn.style.cursor = 'pointer';
    btn.style.fontSize = 'inherit';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  const charBtns = new Map<PlaygroundCharacterId, HTMLButtonElement>();
  const charRow = makeRow();
  for (const [cid, label] of [
    ['PC0051', 'Makoto (PC0051)'],
    ['PC0005', 'Mitsuru (PC0005)'],
  ] as const) {
    const btn = makeChoiceButton(label, () => {
      setPlaygroundCharacter(cid);
      onChanged?.();
    });
    charBtns.set(cid, btn);
    charRow.appendChild(btn);
  }
  body.append(makeSectionLabel('Character'), charRow);

  const themeBtns = new Map<PlaygroundThemeId, HTMLButtonElement>();
  const themeRow = makeRow();
  for (const tid of ['makotoBlue', 'kirijoCrimson'] as const) {
    const tok = getPlaygroundTheme(tid);
    const btn = makeChoiceButton(tok.label, () => {
      setPlaygroundTheme(tid);
      onChanged?.();
    });
    themeBtns.set(tid, btn);
    themeRow.appendChild(btn);
  }
  body.append(makeSectionLabel('Theme Palette'), themeRow);

  const propsBtn = makeChoiceButton('Headphones + MP3 Props: OFF', () => {
    setPlaygroundPropsEnabled(!getPlaygroundState().propsEnabled);
    onChanged?.();
  });
  body.append(makeSectionLabel('Makoto Accessories'), propsBtn);

  const motionBtn = makeChoiceButton('Motion Budget: Auto', () => {
    const cur = getMotionMode();
    const next = cur === 'auto' ? 'reduced' : cur === 'reduced' ? 'full' : 'auto';
    setMotionMode(next);
    onChanged?.();
  });
  body.append(makeSectionLabel('Motion Budget'), motionBtn);

  const muteBtn = makeChoiceButton('Camp Audio BGM: ON', () => {
    if (!audio) return;
    audio.unlock();
    audio.setMuted(!audio.isMuted());
    syncUi();
  });
  const sfxBtn = makeChoiceButton('Sound Effects: ON', () => {
    if (!audio) return;
    audio.unlock();
    audio.updateSettings({ seMuted: !audio.getSettings().seMuted });
    syncUi();
  });
  sfxBtn.setAttribute('aria-label', 'Sound effects');
  let bgmSelect: HTMLSelectElement | null = null;
  if (audio) {
    body.append(makeSectionLabel('Audio'), sfxBtn, muteBtn);
    const tracks = audio.getBgmTracks?.() ?? [];
    if (tracks.length > 0) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Background Music Track');
      select.style.width = '100%';
      select.style.padding = '5px 8px';
      select.style.borderRadius = `${m.radiusPx / 2}px`;
      select.style.border = `1px solid ${m.borderCss}`;
      select.style.background = m.bgCss;
      select.style.color = m.textCss;
      select.style.fontSize = 'inherit';
      select.style.cursor = 'pointer';
      for (const tr of tracks) {
        const opt = document.createElement('option');
        opt.value = tr.id;
        opt.textContent = tr.title;
        select.appendChild(opt);
      }
      select.addEventListener('click', (e) => {
        e.stopPropagation();
      });
      select.addEventListener('change', (e) => {
        e.stopPropagation();
        audio.unlock();
        audio.setBgmTrack(select.value);
        syncUi();
      });
      bgmSelect = select;
      body.append(makeSectionLabel('BGM Track (P3R OST)'), select);
    }
  }

  function syncUi(): void {
    const s = getPlaygroundState();
    const activeAccent = getPlaygroundTheme(s.themeId).accentHex;
    container.style.borderColor = activeAccent;

    for (const [cid, btn] of charBtns.entries()) {
      const selected = s.characterId === cid;
      btn.style.background = selected ? m.activeBgCss : 'transparent';
      btn.style.color = selected ? m.activeTextCss : m.textCss;
      btn.style.fontWeight = selected ? '600' : '400';
    }
    for (const [tid, btn] of themeBtns.entries()) {
      const selected = s.themeId === tid;
      btn.style.background = selected ? activeAccent : 'transparent';
      btn.style.color = selected ? m.activeTextCss : m.textCss;
      btn.style.fontWeight = selected ? '600' : '400';
    }
    propsBtn.textContent = s.propsEnabled
      ? 'Headphones + MP3 Props: ON'
      : 'Headphones + MP3 Props: OFF';
    propsBtn.style.background = s.propsEnabled ? m.activeBgCss : 'transparent';
    propsBtn.style.color = s.propsEnabled ? m.activeTextCss : m.textCss;
    const motionMode = getMotionMode();
    motionBtn.textContent =
      motionMode === 'reduced'
        ? 'Motion: Reduced'
        : motionMode === 'full'
          ? 'Motion: Full'
          : 'Motion: Auto';
    motionBtn.style.background = motionMode === 'reduced' ? m.activeBgCss : 'transparent';
    motionBtn.style.color = motionMode === 'reduced' ? m.activeTextCss : m.textCss;
    if (audio) {
      const muted = audio.isMuted();
      muteBtn.textContent = muted ? 'Camp Audio BGM: MUTED' : 'Camp Audio BGM: ON';
      muteBtn.style.background = muted ? 'transparent' : m.activeBgCss;
      muteBtn.style.color = muted ? m.mutedCss : m.activeTextCss;
      const settings = audio.getSettings();
      sfxBtn.textContent = settings.seMuted ? 'Sound Effects: OFF' : 'Sound Effects: ON';
      sfxBtn.setAttribute('aria-pressed', String(!settings.seMuted));
      sfxBtn.style.background = settings.seMuted ? 'transparent' : m.activeBgCss;
      sfxBtn.style.color = settings.seMuted ? m.mutedCss : m.activeTextCss;
      if (bgmSelect) {
        const curTrack = settings.bgmTrackId;
        if (bgmSelect.value !== curTrack) {
          bgmSelect.value = curTrack;
        }
      }
    }
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    collapsed = !collapsed;
    body.style.display = collapsed ? 'none' : 'flex';
    toggleBtn.textContent = collapsed ? 'Show' : 'Hide';
  });

  // Isolate drawer HTML controls from window/canvas pointer, wheel, and contextmenu handlers.
  for (const evName of ['pointerdown', 'pointerup', 'pointermove', 'wheel'] as const) {
    container.addEventListener(evName, (e) => {
      e.stopPropagation();
    });
  }
  container.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  const unsub = subscribePlaygroundState(syncUi);
  const unsubMotion = subscribeMotionMode(() => syncUi());
  const unsubAudio = audio?.subscribeSettings ? audio.subscribeSettings(() => syncUi()) : null;
  syncUi();
  document.body.appendChild(container);

  return () => {
    unsub();
    unsubMotion();
    unsubAudio?.();
    container.remove();
  };
}
