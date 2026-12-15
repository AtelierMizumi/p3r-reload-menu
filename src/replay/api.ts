import timeline4d6x1CIgLSc from '../../data/timeline/4d6x1CIgLSc.json';
import type { P3RApp } from '../app';
import { preloadState } from '../engine/assets';
import type { ClockMode } from '../engine/clock';
import type { ScreenId, SubStateId } from '../engine/fsm';
import type { Action } from '../engine/input';
import { fixture, meta } from '../generated';
import { campWipeTracker } from '../screens/shared/campWipe';

export interface TimelineSegment {
  start: number;
  end: number;
  screenId: ScreenId;
  subStateId: SubStateId;
  checkpoints: number[];
  events: Array<{ frame: number; type: string; value: string }>;
}

export interface TimelineDoc {
  footageId: string;
  fps: number;
  frameCount: number;
  segments: TimelineSegment[];
}

export interface AppSnapshot {
  frame: number;
  screenId: ScreenId;
  subStateId: SubStateId;
  enteredAt: number;
  mode: ClockMode;
  dpr: number;
  logicalWidth: number;
  logicalHeight: number;
  fixtureFootageId: string;
}

export interface WipeSnapshot {
  readonly active: boolean;
  readonly from: ScreenId | null;
  readonly elapsed: number;
}

export interface P3RReplayApi {
  readonly ready: Promise<void>;
  step(n: number): void;
  seek(footageId: string, frame: number): Promise<void>;
  input(action: Action): void;
  state(): AppSnapshot;
  wipeState(): WipeSnapshot;
  prefetchDone(): boolean;
}

const TIMELINES: Record<string, TimelineDoc> = {
  '4d6x1CIgLSc': timeline4d6x1CIgLSc as unknown as TimelineDoc,
};

async function loadTimeline(footageId: string): Promise<TimelineDoc> {
  const builtin = TIMELINES[footageId];
  if (builtin) return builtin;
  const res = await fetch(`/data/timeline/${encodeURIComponent(footageId)}.json`);
  if (!res.ok) {
    throw new Error(`Unknown replay timeline footageId: ${footageId}`);
  }
  const doc = (await res.json()) as TimelineDoc;
  TIMELINES[footageId] = doc;
  return doc;
}

export function createReplayApi(app: P3RApp, initialReady: Promise<void>): P3RReplayApi {
  async function seek(footageId: string, targetFrame: number): Promise<void> {
    const timeline = await loadTimeline(footageId);
    if (!Number.isInteger(targetFrame) || targetFrame < 0 || targetFrame >= timeline.frameCount) {
      throw new RangeError(
        `Seek frame ${targetFrame} out of bounds [0, ${timeline.frameCount - 1}] for ${footageId}`,
      );
    }

    app.clock.reset(0);
    app.input.reset();
    app.fsm.setState('root.idle', 0);
    for (const mod of app.getAllScreens()) {
      mod.reset?.();
    }

    let activeSeg: TimelineSegment | undefined;
    app.setSeekReplayMode(true);
    try {
      for (const seg of timeline.segments) {
        if (seg.start > targetFrame) break;
        if (seg.start > app.clock.frame) {
          app.clock.step(seg.start - app.clock.frame);
        }
        const curState = app.fsm.state();
        if (seg.subStateId !== curState.subStateId || seg.start !== curState.enteredAt) {
          app.fsm.setState(seg.subStateId, seg.start);
          if (seg.screenId === curState.screenId && seg.start !== curState.enteredAt) {
            app.getScreen(seg.screenId)?.enter(curState, seg.start);
          }
        }
        for (const ev of seg.events) {
          if (ev.frame > targetFrame) break;
          if (ev.frame > app.clock.frame) {
            app.clock.step(ev.frame - app.clock.frame);
          }
          if (ev.type === 'input') {
            app.input.inject(ev.value);
          } else if (ev.type === 'cue') {
            app.audio.play(ev.value, ev.frame);
          }
        }
        activeSeg = seg;
        if (targetFrame >= seg.start && targetFrame < seg.end) {
          break;
        }
      }
      if (targetFrame > app.clock.frame) {
        app.clock.step(targetFrame - app.clock.frame);
      }
    } finally {
      app.setSeekReplayMode(false);
    }

    if (activeSeg) {
      const activeScreen = app.getScreen(activeSeg.screenId);
      await Promise.all([
        preloadState(activeSeg.subStateId),
        activeScreen?.preload?.(activeSeg.subStateId) ?? Promise.resolve(),
      ]);
    }
    app.renderFrame(app.clock.frame);
  }

  function step(n: number): void {
    app.clock.step(n);
    app.renderFrame(app.clock.frame);
  }

  function injectInput(action: Action): void {
    app.input.inject(action);
    app.renderFrame(app.clock.frame);
  }

  function state(): AppSnapshot {
    const fsmState = app.fsm.state();
    return {
      frame: app.clock.frame,
      screenId: fsmState.screenId,
      subStateId: fsmState.subStateId,
      enteredAt: fsmState.enteredAt,
      mode: app.clock.mode,
      dpr: app.dpr,
      logicalWidth: meta.logicalWidth,
      logicalHeight: meta.logicalHeight,
      fixtureFootageId: fixture.footageId,
    };
  }

  function wipeState(): WipeSnapshot {
    const fsmState = app.fsm.state();
    const w = campWipeTracker.active(fsmState.screenId, app.clock.frame);
    return w ? { active: true, from: w.from, elapsed: w.elapsed } : { active: false, from: null, elapsed: 0 };
  }

  function prefetchDone(): boolean {
    return app.prefetchDone?.() ?? true;
  }

  return {
    ready: initialReady,
    step,
    seek,
    input: injectInput,
    state,
    wipeState,
    prefetchDone,
  };
}
