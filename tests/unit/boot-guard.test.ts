import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const html = readFileSync('index.html', 'utf8');

function runGuard(stored: Record<string, string> = {}) {
  let onError: ((event: { target: unknown }) => void) | undefined;
  const delays: number[] = [];
  let reloads = 0;
  const code = /<script id="p3r-boot-guard">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!code) throw new Error('index.html has no boot guard');
  runInNewContext(code, {
    addEventListener: (type: string, fn: typeof onError, capture: boolean) => {
      // Errors of script tags do not bubble, so only a capturing listener sees them.
      if (type === 'error' && capture) onError = fn;
    },
    sessionStorage: {
      getItem: (key: string) => stored[key] ?? null,
      setItem: (key: string, value: string) => void (stored[key] = value),
    },
    setTimeout: (fn: () => void, ms: number) => {
      delays.push(ms);
      fn();
    },
    location: { origin: 'https://menu.test', reload: () => (reloads += 1) },
  });
  return { fail: (target: unknown) => onError?.({ target }), delays, reloads: () => reloads };
}

describe('boot guard inside index.html', () => {
  const entry = { tagName: 'SCRIPT', type: 'module', src: 'https://menu.test/assets/index-abc.js' };

  it('sits at the top of the head, ahead of the entry script that the build moves there', () => {
    expect(html.indexOf('p3r-boot-guard')).toBeLessThan(html.indexOf('<title>'));
  });

  it('loads the page again later each time, and gives up after four tries', () => {
    const guard = runGuard();
    for (let i = 0; i < 6; i += 1) guard.fail(entry);
    expect(guard.delays).toEqual([2000, 4000, 6000, 8000]);
    expect(guard.reloads()).toBe(4);
  });

  it('ignores a blocked analytics script that the host adds to the page', () => {
    const guard = runGuard();
    guard.fail({ tagName: 'SCRIPT', type: 'module', src: 'https://static.cloudflareinsights.com/beacon.min.js/v1' });
    expect(guard.reloads()).toBe(0);
  });

  it('ignores a missing picture', () => {
    const guard = runGuard();
    guard.fail({ tagName: 'IMG' });
    expect(guard.reloads()).toBe(0);
  });
});
