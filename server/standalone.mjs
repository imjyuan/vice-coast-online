/**
 * Standalone all-in-one Internet production server for LEONIDA Online.
 * Serves the built game (`dist/`) + RFC 6455 WebSocket multiplayer relay (`/ws`)
 * on a single port (`process.env.PORT || 3000`) with ZERO external npm dependencies.
 *
 * Usage:
 *   npm run build
 *   npm run server
 */
import { playerState } from './playerState.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST_DIR = join(ROOT, 'dist');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 3000);
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.gltf': 'model/gltf+json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const MODES = {
  koth: { name: '占山为王', durationSec: 90, reward: 5000 },
  hot_property: { name: '烫手山芋', durationSec: 90, reward: 6000 },
  checkpoints: { name: '检查点竞速', durationSec: 90, reward: 7500 },
  bounty: { name: '赏金猎人', durationSec: 90, reward: 5000 },
};

const ZONES = [
  { name: '罪恶海滩广场', pos: { x: 896, y: 0.1, z: 32 } },
  { name: '棕榈大道十字口', pos: { x: 820, y: 0.1, z: 120 } },
  { name: '海滨酒店前坪', pos: { x: 880, y: 0.1, z: -120 } },
  { name: '中城区金融广场', pos: { x: 680, y: 0.1, z: 0 } },
  { name: '南湾码头入口', pos: { x: 840, y: 0.1, z: 260 } },
  { name: '北滩观景大道', pos: { x: 850, y: 0.1, z: -240 } },
];

const CHECKPOINTS = [
  { x: 890, y: 0.1, z: 65 },
  { x: 888, y: 0.1, z: 145 },
  { x: 855, y: 0.1, z: 225 },
  { x: 785, y: 0.1, z: 215 },
  { x: 735, y: 0.1, z: 135 },
  { x: 735, y: 0.1, z: 35 },
  { x: 735, y: 0.1, z: -75 },
  { x: 805, y: 0.1, z: -140 },
  { x: 878, y: 0.1, z: -95 },
  { x: 896, y: 0.1, z: 10 },
];

function encodeFrame(payload, opcode = 0x1) {
  const data = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, data]);
}

function decodeFrames(buf) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const opcode = buf[offset] & 0x0f;
    const masked = (buf[offset + 1] & 0x80) !== 0;
    let len = buf[offset + 1] & 0x7f;
    let pos = offset + 2;
    if (len === 126) {
      if (pos + 2 > buf.length) break;
      len = buf.readUInt16BE(pos);
      pos += 2;
    } else if (len === 127) {
      if (pos + 8 > buf.length) break;
      len = Number(buf.readBigUInt64BE(pos));
      pos += 8;
    }
    if (len > 1_048_576) return { frames: [{ opcode: 0x8, payload: Buffer.alloc(0) }], rest: Buffer.alloc(0) };
    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + len > buf.length) break;
    let payload;
    if (masked) {
      const mask = buf.subarray(pos, pos + 4);
      pos += 4;
      payload = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) payload[i] = buf[pos + i] ^ mask[i & 3];
    } else {
      payload = Buffer.from(buf.subarray(pos, pos + len));
    }
    pos += len;
    offset = pos;
    frames.push({ opcode, payload });
  }
  return { frames, rest: offset === 0 ? buf : buf.subarray(offset) };
}

const dist2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const sanitizeRoom = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12) || 'VICE01';
const sanitizeName = (n) => String(n || '').trim().replace(/[\r\n\t]/g, ' ').slice(0, 16) || `玩家${Math.floor(100 + Math.random() * 900)}`;

const rooms = new Map();
const peersBySocket = new Map();
let lastTick = Date.now();

function broadcast(room, msg) {
  for (const p of room.peers.values()) p.send(msg);
}
function broadcastExcept(room, skipId, msg) {
  for (const p of room.peers.values()) {
    if (msg.type === 'shoot' && (room.peers.get(skipId)?.state.interior ?? null) !== (p.state.interior ?? null)) continue;
    if (p.id !== skipId) p.send(msg);
  }
}
function chat(room, senderId, senderName, text, kind = 'system') {
  broadcast(room, {
    type: 'chat',
    entry: { id: randomUUID().slice(0, 8), senderId, senderName, text, kind, timestamp: Date.now() },
  });
}

function finishEvent(room, forcedWinnerId) {
  const ev = room.event;
  if (!ev) return;
  room.event = null;
  const meta = MODES[ev.mode] || MODES.koth;

  let winnerId = forcedWinnerId || null;
  let winnerScore = winnerId ? Math.round(ev.scores[winnerId] || 0) : 0;
  if (!winnerId) {
    if (ev.mode === 'bounty' && ev.holderId && room.peers.get(ev.holderId)?.state.alive) {
      winnerId = ev.holderId;
      winnerScore = Math.round(ev.scores[winnerId] || 100);
    } else {
      let best = -1;
      for (const [id, sc] of Object.entries(ev.scores)) {
        if (sc > best) {
          best = sc;
          winnerId = id;
        }
      }
      winnerScore = best > 0 ? Math.round(best) : 0;
      if (best <= 0) winnerId = null;
    }
  }
  if (ev.mode === 'bounty' && ev.holderId) {
    const t = room.peers.get(ev.holderId);
    if (t) t.state.bounty = 0;
  }
  const winner = winnerId ? room.peers.get(winnerId) : null;
  const winnerName = winner ? winner.state.name : '无人获胜';
  if (winner) winner.send({ type: 'reward', amount: ev.reward, reason: `赢得【${meta.name}】冠军` });
  broadcast(room, { type: 'event_finished', mode: ev.mode, winnerId, winnerName, winnerScore, reward: ev.reward });
  chat(
    room,
    'system',
    '结算',
    winner ? `【${meta.name}】结束！冠军：${winnerName}（${winnerScore} 分），赢得 $${ev.reward.toLocaleString()}！` : `【${meta.name}】已结束。`,
    'event',
  );
}

function disconnect(sock) {
  const peer = peersBySocket.get(sock);
  if (!peer) return;
  peersBySocket.delete(sock);
  const room = rooms.get(peer.room);
  if (!room) return;
  room.peers.delete(peer.id);
  if (room.event?.holderId === peer.id) {
    room.event.holderId = null;
    if (room.event.mode === 'hot_property') room.event.itemPos = { x: peer.state.x, y: peer.state.y, z: peer.state.z };
  }
  broadcast(room, { type: 'player_left', id: peer.id, name: peer.state.name });
  chat(room, 'system', '系统', `${peer.state.name} 离开了房间`, 'system');
  if (room.peers.size === 0) rooms.delete(room.id);
}

function handleMsg(sock, send, msg) {
  const now = Date.now();
  if (msg.type === 'ping') return send({ type: 'pong', t: msg.t });
  if (msg.type === 'join') {
    if (peersBySocket.has(sock)) disconnect(sock);
    const roomId = sanitizeRoom(msg.room);
    let room = rooms.get(roomId);
    if (!room) {
      room = { id: roomId, peers: new Map(), event: null, zoneCounter: 0 };
      rooms.set(roomId, room);
    }
    const id = randomUUID().slice(0, 8);
    const name = sanitizeName(msg.name);
    const state = {
      id,
      name,
      color: msg.color || '#35e6ff',
      x: 902,
      y: 0.1,
      z: 32,
      heading: -Math.PI / 2,
      speed01: 0,
      jumping: false,
      swimming: false,
      driving: false,
      vehicleArchetype: null,
      vehicleColor: 0xffffff,
      health: 100,
      alive: true,
      weaponId: 'fists',
      emote: null,
      score: 0,
      bounty: 0,
    };
    const peer = { id, room: roomId, send, state };
    room.peers.set(id, peer);
    peersBySocket.set(sock, peer);
    send({ type: 'welcome', id, room: roomId, players: Array.from(room.peers.values(), (p) => p.state), event: room.event });
    broadcastExcept(room, id, { type: 'player_joined', player: state });
    chat(room, 'system', '系统', `${name} 加入了房间 ${roomId}（当前 ${room.peers.size} 人在线）`, 'system');
    return;
  }

  const peer = peersBySocket.get(sock);
  if (!peer) return;
  const room = rooms.get(peer.room);
  if (!room) return;

  if (msg.type === 'state' && msg.state) {
    const next = playerState(peer.state, msg.state, sanitizeName);
    if (!next) return;
    const ev = room.event;
    if (ev?.mode === 'hot_property' && ev.holderId === peer.id && next.interior && !peer.state.interior) {
      ev.itemPos = { x: peer.state.x, y: peer.state.y, z: peer.state.z };
      ev.holderId = null;
    }
    peer.state = next;
  } else if (msg.type === 'chat' && typeof msg.text === 'string' && msg.text.trim()) {
    chat(room, peer.id, peer.state.name, msg.text.trim().slice(0, 160), 'chat');
  } else if (msg.type === 'shoot') {
    broadcastExcept(room, peer.id, { type: 'shoot', shooterId: peer.id, origin: msg.origin, direction: msg.direction, weaponId: msg.weaponId });
  } else if (msg.type === 'hit') {
    const t = room.peers.get(msg.targetId);
    if (t && t.id !== peer.id && t.state.alive && (t.state.interior ?? null) === (peer.state.interior ?? null)) {
      t.send({ type: 'damage', attackerId: peer.id, attackerName: peer.state.name, damage: Math.max(1, Math.min(100, Number(msg.damage) || 15)), weaponId: msg.weaponId || 'pistol' });
    }
  } else if (msg.type === 'died') {
    peer.state.alive = false;
    const killer = msg.killerId ? room.peers.get(msg.killerId) : null;
    chat(room, killer?.id || peer.id, '击杀播报', killer ? `${killer.state.name} 击倒了 ${peer.state.name}` : `${peer.state.name} 倒下了`, 'kill');
    if (room.event?.mode === 'hot_property' && room.event.holderId === peer.id) {
      room.event.holderId = null;
      room.event.itemPos = { x: peer.state.x, y: peer.state.y, z: peer.state.z };
    }
    if (killer && killer.id !== peer.id && peer.state.bounty > 0) {
      const amt = peer.state.bounty;
      peer.state.bounty = 0;
      killer.state.score += 500;
      killer.send({ type: 'reward', amount: amt, reason: `击杀悬赏目标 ${peer.state.name}` });
      if (room.event?.mode === 'bounty' && room.event.holderId === peer.id) {
        room.event.scores[killer.id] = (room.event.scores[killer.id] || 0) + 1000;
        finishEvent(room, killer.id);
      }
    }
  } else if (msg.type === 'place_bounty') {
    const t = room.peers.get(msg.targetId);
    if (t) {
      const amt = Math.max(500, Math.min(10000, Math.round(Number(msg.amount) || 2000)));
      t.state.bounty += amt;
      chat(room, peer.id, '赏金', `${peer.state.name} 对 ${t.state.name} 发布了 $${amt.toLocaleString()} 悬赏！`, 'event');
    }
  } else if (msg.type === 'start_event') {
    const mode = MODES[msg.mode] ? msg.mode : 'koth';
    const meta = MODES[mode];
    const zone = ZONES[room.zoneCounter++ % ZONES.length];
    let holderId = null;
    if (mode === 'bounty') {
      const target = (msg.targetId && room.peers.get(msg.targetId)) || peer;
      holderId = target.id;
      target.state.bounty = Math.max(target.state.bounty, meta.reward);
    }
    room.event = {
      id: randomUUID().slice(0, 8),
      mode,
      startedAt: now,
      endsAt: now + meta.durationSec * 1000,
      zoneName: zone.name,
      zonePos: { ...zone.pos },
      zoneRadius: mode === 'koth' ? 14 : 8,
      holderId,
      itemPos: { ...zone.pos },
      checkpoints: mode === 'checkpoints' ? CHECKPOINTS.map((p) => ({ ...p })) : [],
      playerProgress: {},
      scores: {},
      reward: meta.reward,
    };
    broadcast(room, { type: 'event_started', event: room.event });
    chat(room, peer.id, '联机玩法', `${peer.state.name} 发起了【${meta.name}】！冠军奖励 $${meta.reward.toLocaleString()}！`, 'event');
  } else if (msg.type === 'stop_event') {
    finishEvent(room);
  } else if (msg.type === 'claim_checkpoint') {
    const ev = room.event;
    if (!peer.state.interior && ev && ev.mode === 'checkpoints') {
      const exp = ev.playerProgress[peer.id] || 0;
      if (msg.index === exp && exp < ev.checkpoints.length && dist2D(peer.state, ev.checkpoints[exp]) <= 16) {
        ev.playerProgress[peer.id] = exp + 1;
        ev.scores[peer.id] = (ev.scores[peer.id] || 0) + 100;
        peer.state.score += 100;
        peer.send({ type: 'reward', amount: 400, reason: `检查点 ${exp + 1}/${ev.checkpoints.length}` });
        if (exp + 1 >= ev.checkpoints.length) finishEvent(room, peer.id);
      }
    }
  } else if (msg.type === 'pickup_briefcase') {
    const ev = room.event;
    if (ev && ev.mode === 'hot_property' && ev.holderId === null && !peer.state.interior && peer.state.alive && dist2D(peer.state, ev.itemPos) <= 8) {
      ev.holderId = peer.id;
      chat(room, peer.id, '活动', `${peer.state.name} 抢到了黄金公文包！`, 'event');
    }
  }
}

setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.25, Math.max(0.01, (now - lastTick) / 1000));
  lastTick = now;
  for (const room of rooms.values()) {
    const ev = room.event;
    if (ev) {
      if (ev.mode === 'koth') {
        const inside = Array.from(room.peers.values()).filter((p) => !p.state.interior && p.state.alive && dist2D(p.state, ev.zonePos) <= ev.zoneRadius);
        if (inside.length === 1) {
          ev.holderId = inside[0].id;
          ev.scores[inside[0].id] = (ev.scores[inside[0].id] || 0) + 10 * dt;
          inside[0].state.score += 10 * dt;
        } else {
          ev.holderId = null;
        }
      } else if (ev.mode === 'hot_property') {
        if (ev.holderId) {
          const h = room.peers.get(ev.holderId);
          if (!h || !h.state.alive) ev.holderId = null;
          else {
            ev.itemPos = { x: h.state.x, y: h.state.y + 0.8, z: h.state.z };
            ev.scores[h.id] = (ev.scores[h.id] || 0) + 12 * dt;
            h.state.score += 12 * dt;
          }
        } else {
          for (const p of room.peers.values()) {
            if (!p.state.interior && p.state.alive && dist2D(p.state, ev.itemPos) <= 4.5) {
              ev.holderId = p.id;
              break;
            }
          }
        }
      } else if (ev.mode === 'bounty' && ev.holderId) {
        const t = room.peers.get(ev.holderId);
        if (t && t.state.alive) ev.scores[t.id] = (ev.scores[t.id] || 0) + 8 * dt;
      }
      if (now >= ev.endsAt) finishEvent(room);
    }
    broadcast(room, { type: 'room_snapshot', players: Array.from(room.peers.values(), (p) => p.state), event: room.event });
  }
}, 50);

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  const rel = normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(DIST_DIR, rel);
  if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
    const fallback = join(DIST_DIR, 'index.html');
    if (existsSync(fallback)) {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      createReadStream(fallback).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('Not Found (run `npm run build` first)');
    return;
  }
  const ext = extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  createReadStream(filePath).pipe(res);
});

server.on('upgrade', (req, socket, head) => {
  if ((req.url || '').split('?')[0] !== '/ws') return socket.destroy();
  const key = req.headers['sec-websocket-key'];
  if (typeof key !== 'string') return socket.destroy();
  const accept = createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);

  const send = (msg) => {
    if (!socket.destroyed) socket.write(encodeFrame(JSON.stringify(msg)));
  };
  let buf = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
  const feed = (chunk) => {
    buf = buf.length > 0 ? Buffer.concat([buf, chunk]) : chunk;
    const { frames, rest } = decodeFrames(buf);
    buf = rest;
    for (const f of frames) {
      if (f.opcode === 0x8) {
        if (!socket.destroyed) {
          socket.write(encodeFrame(Buffer.alloc(0), 0x8));
          socket.end();
        }
        disconnect(socket);
        return;
      }
      if (f.opcode === 0x9 && !socket.destroyed) {
        socket.write(encodeFrame(f.payload, 0xa));
      } else if (f.opcode === 0x1) {
        try {
          handleMsg(socket, send, JSON.parse(f.payload.toString('utf8')));
        } catch {
          // ignore invalid JSON
        }
      }
    }
  };
  if (buf.length > 0) {
    const init = buf;
    buf = Buffer.alloc(0);
    feed(init);
  }
  socket.on('data', feed);
  socket.on('close', () => disconnect(socket));
  socket.on('error', () => disconnect(socket));
});

server.listen(PORT, HOST, () => {
  console.log(`[LEONIDA Online] Server listening on http://${HOST}:${server.address().port} (WebSocket: /ws)`);
});
