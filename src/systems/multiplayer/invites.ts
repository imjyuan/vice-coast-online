// A local file path cannot be used by a guest. Only an HTTP(S) game page
// can issue a usable invite, and static hosting needs a separate relay.
export interface GameAddress {
  origin: string;
  pathname: string;
  hostname: string;
  protocol: string;
}

export function needsRelay(page: GameAddress): boolean {
  return page.protocol === 'file:' || page.hostname.endsWith('.github.io');
}

export function relayHint(page: GameAddress, server: string): string {
  const secure = page.protocol === 'https:';
  if (!server && !needsRelay(page)) return '';
  try {
    const url = new URL(server);
    if (url.hostname && !url.hash && !url.username && !url.password &&
        (url.protocol === 'wss:' || (!secure && url.protocol === 'ws:'))) return '';
  } catch { /* A field message below lets the user correct the value. */ }
  return secure ? '请填写可用的 wss:// 联机中继地址' : '请填写可用的 ws:// 或 wss:// 联机中继地址';
}

export function inviteText(page: GameAddress, room: string, server: string): string {
  if (page.protocol === 'file:') return room;
  const link = new URL(page.origin + page.pathname);
  link.searchParams.set('room', room);
  if (server) link.searchParams.set('ws', server);
  link.searchParams.set('notitle', '1');
  return link.href;
}
