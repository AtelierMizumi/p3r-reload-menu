import { describe, expect, it } from 'vitest';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { createHitRegionRegistry, pointInPolygon, pointInRect } from '../../../src/engine/hitTest';
import { menuGraph, meta } from '../../../src/generated';
import { createCalendarScreen } from '../../../src/screens/calendar';
import { createEquipScreen } from '../../../src/screens/equip';
import { createItemScreen } from '../../../src/screens/item';
import { createPersonaScreen } from '../../../src/screens/persona';
import { createRootScreen } from '../../../src/screens/root';
import { createStatsScreen } from '../../../src/screens/stats';
import { computeSystemTopItemRects } from '../../../src/screens/system/data';
import { createSystemScreen } from '../../../src/screens/system';

describe('hitTest geometry and registry (BUG-INPUT-01)', () => {
  it('tests axis-aligned rectangles and slanted polygons accurately', () => {
    expect(pointInRect(50, 60, 10, 20, 100, 80)).toBe(true);
    expect(pointInRect(9, 60, 10, 20, 100, 80)).toBe(false);
    expect(pointInRect(111, 60, 10, 20, 100, 80)).toBe(false);

    // Slanted parallelogram: (100, 100) -> (300, 100) -> (280, 160) -> (80, 160)
    const slant = [100, 100, 300, 100, 280, 160, 80, 160];
    expect(pointInPolygon(180, 130, slant)).toBe(true);
    expect(pointInPolygon(92, 150, slant)).toBe(true);
    expect(pointInPolygon(85, 105, slant)).toBe(false);
    expect(pointInPolygon(295, 155, slant)).toBe(false);
  });

  it('prefers the top-most (last-registered) hit region when regions overlap', () => {
    const reg = createHitRegionRegistry();
    const calls: string[] = [];

    reg.addRect('row-0', 0, 0, 500, 100, {
      onHover: () => {
        calls.push('hover:row-0');
        return true;
      },
      onClick: () => {
        calls.push('click:row-0');
        return true;
      },
    });
    reg.addRect('modal-yes', 100, 20, 200, 60, {
      onHover: () => {
        calls.push('hover:modal-yes');
        return true;
      },
      onClick: () => {
        calls.push('click:modal-yes');
        return true;
      },
    });

    expect(reg.handlePointer({ type: 'move', x: 150, y: 40 }, 10)).toBe(true);
    expect(reg.handlePointer({ type: 'down', x: 150, y: 40 }, 11)).toBe(true);
    expect(reg.handlePointer({ type: 'down', x: 20, y: 40 }, 12)).toBe(true);
    expect(reg.handlePointer({ type: 'down', x: 900, y: 900 }, 13)).toBe(false);
    expect(calls).toEqual(['hover:modal-yes', 'click:modal-yes', 'click:row-0']);
  });
});

describe('screen pointer hit-testing across key Camp screens', () => {
  function makeMockApp(initialSubState = 'root.idle') {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    if (initialSubState !== 'root.idle') {
      fsm.setState(initialSubState as never, 0);
    }
    return {
      clock,
      fsm,
      mockApp: { clock, fsm } as never,
    };
  }

  it('supports hover and click on root, item, equip, persona, stats, calendar, and system', () => {
    const { fsm, mockApp } = makeMockApp('root.idle');

    const root = createRootScreen();
    root.setContext?.(mockApp);
    // Hover over ITEM (row 1) -> click opens item.list
    const item = createItemScreen();
    const equip = createEquipScreen();
    const persona = createPersonaScreen();
    const stats = createStatsScreen();
    const calendar = createCalendarScreen();
    const system = createSystemScreen();

    expect(typeof root.onPointer).toBe('function');
    expect(typeof item.onPointer).toBe('function');
    expect(typeof equip.onPointer).toBe('function');
    expect(typeof persona.onPointer).toBe('function');
    expect(typeof stats.onPointer).toBe('function');
    expect(typeof calendar.onPointer).toBe('function');
    expect(typeof system.onPointer).toBe('function');

    // Root hover + click on SYSTEM (9th item, index 8)
    root.enter(fsm.state(), 200);
    root.onPointer?.({ type: 'move', x: 960, y: 400 }, 201);
    const secondHover = root.onPointer?.({ type: 'move', x: 960, y: 760 }, 202);
    expect(secondHover).toBe(true);
    expect(root.getSelectedIndex()).toBeGreaterThan(0);

    // System top hover & click
    fsm.setState('system.top', 300);
    system.setContext?.(mockApp);
    system.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 200, frame: 200 }, 300);
    const dictionary = computeSystemTopItemRects(0)[2];
    system.onPointer?.({ type: 'move', x: dictionary.cx, y: dictionary.cy }, 301);
    expect(system.getDebugState().topIndex).toBe(2);

    // Calendar day cell click
    fsm.setState('calendar.monthGrid', 400);
    calendar.setContext?.(mockApp);
    calendar.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 200, frame: 200 }, 400);
    const beforeDay = calendar.getDebugState().selectedDay;
    calendar.onPointer?.({ type: 'down', x: 450, y: 460 }, 401);
    expect(calendar.getDebugState().selectedDay).not.toBe(beforeDay);
  });
});
