import type { CharacterThemeToken, PlaygroundCharacterId, PlaygroundThemeId } from './theme';
import { getPlaygroundTheme } from './theme';

export interface PlaygroundSelection {
  readonly active: boolean;
  readonly characterId: PlaygroundCharacterId;
  readonly themeId: PlaygroundThemeId;
  readonly theme: CharacterThemeToken | null;
  readonly propsEnabled: boolean;
}

type PlaygroundListener = (state: PlaygroundSelection) => void;

const listeners = new Set<PlaygroundListener>();

let state: PlaygroundSelection = {
  active: false,
  characterId: 'PC0051',
  themeId: 'makotoBlue',
  theme: null,
  propsEnabled: false,
};

function emit(): void {
  for (const listener of listeners) {
    listener(state);
  }
}

export function getPlaygroundState(): PlaygroundSelection {
  return state;
}

export function subscribePlaygroundState(listener: PlaygroundListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function enablePlayground(initialThemeId: PlaygroundThemeId = 'kirijoCrimson'): void {
  const theme = getPlaygroundTheme(initialThemeId);
  state = {
    active: true,
    characterId: theme.characterId,
    themeId: theme.id,
    theme: theme.id === 'makotoBlue' ? null : theme,
    propsEnabled: theme.enablePropsByDefault,
  };
  emit();
}

export function resetPlayground(): void {
  state = {
    active: false,
    characterId: 'PC0051',
    themeId: 'makotoBlue',
    theme: null,
    propsEnabled: false,
  };
  emit();
}

export function setPlaygroundCharacter(characterId: PlaygroundCharacterId): void {
  if (!state.active) return;
  const nextThemeId: PlaygroundThemeId = characterId === 'PC0005' ? 'kirijoCrimson' : 'makotoBlue';
  const nextTheme = getPlaygroundTheme(nextThemeId);
  state = {
    ...state,
    characterId,
    themeId: nextThemeId,
    theme: nextThemeId === 'makotoBlue' ? null : nextTheme,
    propsEnabled: nextTheme.enablePropsByDefault,
  };
  emit();
}

export function setPlaygroundTheme(themeId: PlaygroundThemeId): void {
  if (!state.active) return;
  const theme = getPlaygroundTheme(themeId);
  state = {
    ...state,
    themeId,
    theme: themeId === 'makotoBlue' ? null : theme,
  };
  emit();
}

export function setPlaygroundPropsEnabled(propsEnabled: boolean): void {
  if (!state.active) return;
  state = { ...state, propsEnabled };
  emit();
}
