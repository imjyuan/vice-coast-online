import { expect, it } from 'vitest';
import { inviteText, needsRelay, relayHint } from '../../src/systems/multiplayer/invites';

const pages = new URL('https://example.github.io/coast/?build=preview');
const local = new URL('file:///local/folder/game.html');
const host = new URL('http://localhost:3000/');

it('copies only the room number when the game is a local file', () => {
  expect(inviteText(local, 'SURF', 'wss://example.test/ws')).toBe('SURF');
  expect(needsRelay(local)).toBe(true);
  expect(relayHint(local, '')).toBeTruthy();
  expect(relayHint(local, 'ws://localhost:3000/ws')).toBe('');
});

it('distinguishes a static HTTPS page from a host with its own relay', () => {
  expect(needsRelay(pages)).toBe(true);
  expect(needsRelay(host)).toBe(false);
  expect(relayHint(host, '')).toBe('');
  for (const value of ['', 'https://example.test/', 'ws://example.test/ws', 'wss://example.test/ws#room']) {
    expect(relayHint(pages, value)).toBeTruthy();
  }
  const ws = 'wss://example.test/ws?group=1&room=2';
  expect(relayHint(pages, ws)).toBe('');
  const link = new URL(inviteText(pages, 'SURF', ws));
  expect(link.pathname).toBe('/coast/');
  expect(link.searchParams.get('ws')).toBe(ws);
  expect(link.searchParams.get('room')).toBe('SURF');
  expect(link.searchParams.has('build')).toBe(false);
});
