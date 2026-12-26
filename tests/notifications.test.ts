import { afterEach, expect, it, vi } from 'vitest';
import type { Game } from '../src/core/Game';
import { Notifications } from '../src/ui/Notifications';
import { UiConfig } from '../src/systems/ui/config';

afterEach(() => vi.unstubAllGlobals());

it('keeps the latest notifications during a burst and completes normal fades', () => {
  const removed = vi.fn();
  vi.stubGlobal('document', {
    createElement: () => ({
      classList: { add: vi.fn(), remove: vi.fn() }, appendChild: vi.fn(), remove: removed,
    }),
  });
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => cb());
  const game = { events: { on: () => () => {} }, audio: { play: vi.fn() } } as unknown as Game;
  const feed = new Notifications(game);
  const { max, seconds } = UiConfig.notifications;
  for (let i = 0; i < max + 5; i++) feed.post(String(i));
  expect(feed.count).toBe(max);
  expect(removed).toHaveBeenCalledTimes(5);
  feed.update({}, seconds + .1);
  feed.post('shop');
  feed.update({}, .5);
  expect(feed.count).toBe(1);
  feed.update({}, seconds);
  feed.update({}, .5);
  expect(feed.count).toBe(0);
  feed.dispose();
});
