import { measurements } from '../generated';
import type { CharaThemeOverride } from '../render/chara3d';
import type { RgbaTuple } from '../render/color';
import type { PropMountMap } from '../render/props';

export type PlaygroundCharacterId = 'PC0051' | 'PC0005';
export type PlaygroundThemeId = 'makotoBlue' | 'kirijoCrimson';

export interface CharacterThemeToken {
  readonly id: PlaygroundThemeId;
  readonly label: string;
  readonly characterId: PlaygroundCharacterId;
  readonly enablePropsByDefault: boolean;
  readonly backdrop: {
    readonly monoTint: RgbaTuple;
    readonly gradA: RgbaTuple;
    readonly gradB: RgbaTuple;
    readonly waterA: RgbaTuple;
    readonly waterB: RgbaTuple;
    readonly holoColor: RgbaTuple;
  };
  readonly chara3d: CharaThemeOverride;
  readonly accentHex: string;
}

export interface PlaygroundDrawerStyle {
  readonly rightPx: number;
  readonly topPx: number;
  readonly widthPx: number;
  readonly padPx: number;
  readonly radiusPx: number;
  readonly zIndex: number;
  readonly fontSizePx: number;
  readonly gapPx: number;
  readonly bgCss: string;
  readonly borderCss: string;
  readonly textCss: string;
  readonly mutedCss: string;
  readonly activeBgCss: string;
  readonly activeTextCss: string;
}

export interface PlaygroundMeasurements {
  readonly defaultCharacterId: PlaygroundCharacterId;
  readonly defaultThemeId: PlaygroundThemeId;
  readonly propMounts: PropMountMap;
  readonly themes: Readonly<Record<PlaygroundThemeId, CharacterThemeToken>>;
  readonly drawer: PlaygroundDrawerStyle;
}

export function getPlaygroundMeasurements(): PlaygroundMeasurements {
  return measurements['playground-themes'] as PlaygroundMeasurements;
}

export function getPlaygroundTheme(id: PlaygroundThemeId): CharacterThemeToken {
  const m = getPlaygroundMeasurements();
  return m.themes[id] ?? m.themes.makotoBlue;
}

export function isPlaygroundMode(search: string): boolean {
  const params = new URLSearchParams(search);
  if (params.has('replay')) return false;
  return params.get('mode') === 'playground';
}
