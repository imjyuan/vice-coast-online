import { playerState } from './playerState.mjs';
import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Plugin } from 'vite';
import {
  CHECKPOINT_COURSE,
  dist2D,
  FREEMODE_ZONES,
  getModeMeta,
  sanitizePlayerName,
  sanitizeRoomCode,
  selectEventWinner,
  type ActiveFreemodeEvent,
  type ChatEntry,
  type ClientMessage,
  type OnlineModeId,
  type PlayerNetState,
  type ServerMessage,
} from '../src/systems/multiplayer/protocol.ts';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export interface PeerSocket {
  send(msg: ServerMessage): void;
  close(): void;
}

/** Minimal spec-compliant RFC 6455 WebSocket frame encoder (server -> client, unmasked). */
export function encodeWsFrame(payload: string | Buffer, opcode = 0x1): Buffer {
  const data = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
  const len = data.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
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

/** Parses as many complete RFC 6455 frames as possible from `buf`, returning parsed frames + remaining bytes. */
export function decodeWsFrames(buf: Buffer): { frames: { opcode: number; payload: Buffer }[]; rest: Buffer } {
  const frames: { opcode: number; payload: Buffer }[] = [];
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const b0 = buf[offset];
    const b1 = buf[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let pos = offset + 2;

    if (payloadLen === 126) {
      if (pos + 2 > buf.length) break;
      payloadLen = buf.readUInt16BE(pos);
      pos += 2;
    } else if (payloadLen === 127) {
      if (pos + 8 > buf.length) break;
      payloadLen = Number(buf.readBigUInt64BE(pos));
      pos += 8;
    }
    if (payloadLen > 1_048_576) {
      // Reject frames over 1 MB
      return { frames: [{ opcode: 0x8, payload: Buffer.alloc(0) }], rest: Buffer.alloc(0) };
    }
    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + payloadLen > buf.length) break;

    let payload: Buffer;
    if (masked) {
      const mask = buf.subarray(pos, pos + 4);
      pos += 4;
      payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buf[pos + i] ^ mask[i & 3];
      }
    } else {
      payload = Buffer.from(buf.subarray(pos, pos + payloadLen));
    }
    pos += payloadLen;
    offset = pos;
    frames.push({ opcode, payload });
  }
  return { frames, rest: offset === 0 ? buf : buf.subarray(offset) };
}

interface RoomPeer {
  id: string;
  room: string;
  socket: PeerSocket;
  state: PlayerNetState;
  lastSeenMs: number;
}

interface RoomState {
  id: string;
  peers: Map<string, RoomPeer>;
  event: ActiveFreemodeEvent | null;
  zoneCounter: number;
}

/**
 * Authoritative multiplayer room & freemode event coordinator.
 * Pure TypeScript so it runs identically in Vite dev, standalone Node, and Vitest.
 */
export class RoomManager {
  readonly rooms = new Map<string, RoomState>();
  private readonly peersBySocket = new Map<PeerSocket, RoomPeer>();
  private lastTickMs = Date.now();

  handleMessage(socket: PeerSocket, msg: ClientMessage, nowMs = Date.now()): void {
    if (msg.type === 'ping') {
      socket.send({ type: 'pong', t: msg.t });
      return;
    }
    if (msg.type === 'join') {
      this.joinPeer(socket, msg.room, msg.name, msg.color, nowMs);
      return;
    }
    const peer = this.peersBySocket.get(socket);
    if (!peer) return;
    peer.lastSeenMs = nowMs;
    const room = this.rooms.get(peer.room);
    if (!room) return;

    switch (msg.type) {
      case 'state': {
        const next = playerState(peer.state, msg.state, sanitizePlayerName);
        if (!next) return;
        const ev = room.event;
        if (ev?.mode === 'hot_property' && ev.holderId === peer.id && next.interior && !peer.state.interior) {
          ev.itemPos = { x: peer.state.x, y: peer.state.y, z: peer.state.z };
          ev.holderId = null;
        }
        peer.state = next;
        break;
      }
      case 'chat': {
        const text = msg.text.trim().slice(0, 160);
        if (!text) break;
        this.broadcastChat(room, {
          id: randomUUID().slice(0, 8),
          senderId: peer.id,
          senderName: peer.state.name,
          text,
          kind: 'chat',
          timestamp: nowMs,
        });
        break;
      }
      case 'shoot': {
        this.broadcastExcept(room, peer.id, {
          type: 'shoot',
          shooterId: peer.id,
          origin: msg.origin,
          direction: msg.direction,
          weaponId: msg.weaponId,
        });
        break;
      }
      case 'hit': {
        const target = room.peers.get(msg.targetId);
        if (!target || target.id === peer.id || !target.state.alive || (target.state.interior ?? null) !== (peer.state.interior ?? null)) break;
        const dmg = Math.max(1, Math.min(100, msg.damage));
        target.socket.send({
          type: 'damage',
          attackerId: peer.id,
          attackerName: peer.state.name,
          damage: dmg,
          weaponId: msg.weaponId,
        });
        break;
      }
      case 'died': {
        peer.state.alive = false;
        const killer = msg.killerId ? room.peers.get(msg.killerId) : undefined;
        const killText = killer
          ? `${killer.state.name} 击倒了 ${peer.state.name}`
          : `${peer.state.name} 倒下了`;
        this.broadcastChat(room, {
          id: randomUUID().slice(0, 8),
          senderId: killer?.id ?? peer.id,
          senderName: '击杀播报',
          text: killText,
          kind: 'kill',
          timestamp: nowMs,
        });
        // Drop Hot Property briefcase if carrier died
        if (room.event?.mode === 'hot_property' && room.event.holderId === peer.id) {
          room.event.holderId = null;
          room.event.itemPos = { x: peer.state.x, y: peer.state.y, z: peer.state.z };
          this.broadcastChat(room, {
            id: randomUUID().slice(0, 8),
            senderId: 'system',
            senderName: '活动',
            text: `${peer.state.name} 掉落了黄金公文包！快去抢夺！`,
            kind: 'event',
            timestamp: nowMs,
          });
        }
        // Bounty payout on PvP kill
        if (killer && killer.id !== peer.id && peer.state.bounty > 0) {
          const bountyAmount = peer.state.bounty;
          peer.state.bounty = 0;
          killer.state.score += 500;
          killer.socket.send({ type: 'reward', amount: bountyAmount, reason: `击杀悬赏目标 ${peer.state.name}` });
          this.broadcastChat(room, {
            id: randomUUID().slice(0, 8),
            senderId: killer.id,
            senderName: '赏金',
            text: `${killer.state.name} 击杀了悬赏目标 ${peer.state.name}，独吞 $${bountyAmount.toLocaleString()} 赏金！`,
            kind: 'event',
            timestamp: nowMs,
          });
          if (room.event?.mode === 'bounty' && room.event.holderId === peer.id) {
            room.event.scores[killer.id] = (room.event.scores[killer.id] ?? 0) + 1000;
            this.finishEvent(room, nowMs, killer.id);
          }
        }
        break;
      }
      case 'place_bounty': {
        const target = room.peers.get(msg.targetId);
        if (!target) break;
        const amount = Math.max(500, Math.min(10000, Math.round(msg.amount)));
        target.state.bounty += amount;
        this.broadcastChat(room, {
          id: randomUUID().slice(0, 8),
          senderId: peer.id,
          senderName: '赏金',
          text: `${peer.state.name} 对 ${target.state.name} 发布了 $${amount.toLocaleString()} 悬赏！`,
          kind: 'event',
          timestamp: nowMs,
        });
        break;
      }
      case 'start_event': {
        this.startEvent(room, msg.mode, peer, msg.targetId, nowMs);
        break;
      }
      case 'stop_event': {
        if (room.event) this.finishEvent(room, nowMs);
        break;
      }
      case 'claim_checkpoint': {
        const ev = room.event;
        if (peer.state.interior || !ev || ev.mode !== 'checkpoints') break;
        const expected = ev.playerProgress[peer.id] ?? 0;
        if (msg.index !== expected || expected >= ev.checkpoints.length) break;
        const cp = ev.checkpoints[expected];
        if (dist2D(peer.state, cp) > 16) break;
        ev.playerProgress[peer.id] = expected + 1;
        ev.scores[peer.id] = (ev.scores[peer.id] ?? 0) + 100;
        peer.state.score += 100;
        peer.socket.send({ type: 'reward', amount: 400, reason: `检查点 ${expected + 1}/${ev.checkpoints.length}` });
        if (expected + 1 >= ev.checkpoints.length) {
          this.finishEvent(room, nowMs, peer.id);
        }
        break;
      }
      case 'pickup_briefcase': {
        const ev = room.event;
        if (!ev || ev.mode !== 'hot_property' || ev.holderId !== null || peer.state.interior || !peer.state.alive) break;
        if (dist2D(peer.state, ev.itemPos) <= 8) {
          ev.holderId = peer.id;
          this.broadcastChat(room, {
            id: randomUUID().slice(0, 8),
            senderId: peer.id,
            senderName: '活动',
            text: `${peer.state.name} 抢到了黄金公文包！全图已标记位置！`,
            kind: 'event',
            timestamp: nowMs,
          });
        }
        break;
      }
    }
  }

  disconnect(socket: PeerSocket, nowMs = Date.now()): void {
    const peer = this.peersBySocket.get(socket);
    if (!peer) return;
    this.peersBySocket.delete(socket);
    const room = this.rooms.get(peer.room);
    if (!room) return;
    room.peers.delete(peer.id);

    if (room.event && room.event.holderId === peer.id) {
      room.event.holderId = null;
      if (room.event.mode === 'hot_property') {
        room.event.itemPos = { x: peer.state.x, y: peer.state.y, z: peer.state.z };
      }
    }

    this.broadcast(room, { type: 'player_left', id: peer.id, name: peer.state.name });
    this.broadcastChat(room, {
      id: randomUUID().slice(0, 8),
      senderId: 'system',
      senderName: '系统',
      text: `${peer.state.name} 离开了房间`,
      kind: 'system',
      timestamp: nowMs,
    });
    if (room.peers.size === 0) this.rooms.delete(room.id);
  }

  tick(nowMs = Date.now()): void {
    const dt = Math.min(0.25, Math.max(0.01, (nowMs - this.lastTickMs) / 1000));
    this.lastTickMs = nowMs;

    for (const room of this.rooms.values()) {
      const ev = room.event;
      if (ev) {
        this.stepEvent(room, ev, dt, nowMs);
      }
      const players = Array.from(room.peers.values(), (p) => p.state);
      this.broadcast(room, { type: 'room_snapshot', players, event: room.event });
    }
  }

  private joinPeer(socket: PeerSocket, rawRoom: string, rawName: string, color: string, nowMs: number): void {
    // Leave old room if re-joining
    if (this.peersBySocket.has(socket)) this.disconnect(socket, nowMs);

    const roomId = sanitizeRoomCode(rawRoom);
    let room = this.rooms.get(roomId);
    if (!room) {
      room = { id: roomId, peers: new Map(), event: null, zoneCounter: 0 };
      this.rooms.set(roomId, room);
    }

    const id = randomUUID().slice(0, 8);
    const name = sanitizePlayerName(rawName);
    const state: PlayerNetState = {
      id,
      name,
      color: color || '#35e6ff',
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

    const peer: RoomPeer = { id, room: roomId, socket, state, lastSeenMs: nowMs };
    room.peers.set(id, peer);
    this.peersBySocket.set(socket, peer);

    const players = Array.from(room.peers.values(), (p) => p.state);
    socket.send({ type: 'welcome', id, room: roomId, players, event: room.event });
    this.broadcastExcept(room, id, { type: 'player_joined', player: state });
    this.broadcastChat(room, {
      id: randomUUID().slice(0, 8),
      senderId: 'system',
      senderName: '系统',
      text: `${name} 加入了房间 ${roomId}（当前 ${room.peers.size} 人在线）`,
      kind: 'system',
      timestamp: nowMs,
    });
  }

  private startEvent(
    room: RoomState,
    mode: OnlineModeId,
    starter: RoomPeer,
    targetId: string | undefined,
    nowMs: number,
  ): void {
    const meta = getModeMeta(mode);
    const zone = FREEMODE_ZONES[room.zoneCounter % FREEMODE_ZONES.length];
    room.zoneCounter++;

    let holderId: string | null = null;
    if (mode === 'bounty') {
      const target = (targetId && room.peers.get(targetId)) || starter;
      holderId = target.id;
      target.state.bounty = Math.max(target.state.bounty, meta.reward);
    }

    const event: ActiveFreemodeEvent = {
      id: randomUUID().slice(0, 8),
      mode,
      startedAt: nowMs,
      endsAt: nowMs + meta.durationSec * 1000,
      zoneName: zone.name,
      zonePos: { ...zone.pos },
      zoneRadius: mode === 'koth' ? 14 : 8,
      holderId,
      itemPos: { ...zone.pos },
      checkpoints: mode === 'checkpoints' ? CHECKPOINT_COURSE.map((p) => ({ ...p })) : [],
      playerProgress: {},
      scores: {},
      reward: meta.reward,
    };
    room.event = event;
    this.broadcast(room, { type: 'event_started', event });
    this.broadcastChat(room, {
      id: randomUUID().slice(0, 8),
      senderId: starter.id,
      senderName: '联机玩法',
      text: `${starter.state.name} 发起了【${meta.name}】！冠军奖励 $${meta.reward.toLocaleString()}！`,
      kind: 'event',
      timestamp: nowMs,
    });
  }

  private stepEvent(room: RoomState, ev: ActiveFreemodeEvent, dt: number, nowMs: number): void {
    if (ev.mode === 'koth') {
      const inside: RoomPeer[] = [];
      for (const p of room.peers.values()) {
        if (!p.state.interior && p.state.alive && dist2D(p.state, ev.zonePos) <= ev.zoneRadius) inside.push(p);
      }
      if (inside.length === 1) {
        const king = inside[0];
        ev.holderId = king.id;
        ev.scores[king.id] = (ev.scores[king.id] ?? 0) + 10 * dt;
        king.state.score += 10 * dt;
      } else if (inside.length === 0) {
        ev.holderId = null;
      } else {
        // Contested zone: no points awarded until one player clears rivals
        ev.holderId = null;
      }
    } else if (ev.mode === 'hot_property') {
      if (ev.holderId) {
        const holder = room.peers.get(ev.holderId);
        if (!holder || !holder.state.alive) {
          ev.holderId = null;
        } else {
          ev.itemPos = { x: holder.state.x, y: holder.state.y + 0.8, z: holder.state.z };
          ev.scores[holder.id] = (ev.scores[holder.id] ?? 0) + 12 * dt;
          holder.state.score += 12 * dt;
        }
      } else {
        for (const p of room.peers.values()) {
          if (!p.state.interior && p.state.alive && dist2D(p.state, ev.itemPos) <= 4.5) {
            ev.holderId = p.id;
            this.broadcastChat(room, {
              id: randomUUID().slice(0, 8),
              senderId: p.id,
              senderName: '活动',
              text: `${p.state.name} 拿到了黄金公文包！快追击拦截！`,
              kind: 'event',
              timestamp: nowMs,
            });
            break;
          }
        }
      }
    } else if (ev.mode === 'bounty') {
      const target = ev.holderId ? room.peers.get(ev.holderId) : undefined;
      if (target && target.state.alive) {
        ev.scores[target.id] = (ev.scores[target.id] ?? 0) + 8 * dt;
      }
    }

    if (nowMs >= ev.endsAt) {
      this.finishEvent(room, nowMs);
    }
  }

  private finishEvent(room: RoomState, nowMs: number, forcedWinnerId?: string): void {
    const ev = room.event;
    if (!ev) return;
    room.event = null;

    let winnerId: string | null = forcedWinnerId ?? null;
    let winnerScore = winnerId ? Math.round(ev.scores[winnerId] ?? 0) : 0;
    if (!winnerId) {
      if (ev.mode === 'bounty' && ev.holderId && room.peers.get(ev.holderId)?.state.alive) {
        winnerId = ev.holderId;
        winnerScore = Math.round(ev.scores[winnerId] ?? 100);
      } else {
        const res = selectEventWinner(ev.scores);
        winnerId = res.winnerId;
        winnerScore = Math.round(res.winnerScore);
      }
    }

    // Clear bounty if bounty mode ended
    if (ev.mode === 'bounty' && ev.holderId) {
      const t = room.peers.get(ev.holderId);
      if (t) t.state.bounty = 0;
    }

    const winner = winnerId ? room.peers.get(winnerId) : undefined;
    const winnerName = winner ? winner.state.name : '无人获胜';
    if (winner) {
      winner.socket.send({
        type: 'reward',
        amount: ev.reward,
        reason: `赢得【${getModeMeta(ev.mode).name}】冠军`,
      });
    }

    this.broadcast(room, {
      type: 'event_finished',
      mode: ev.mode,
      winnerId,
      winnerName,
      winnerScore,
      reward: ev.reward,
    });
    this.broadcastChat(room, {
      id: randomUUID().slice(0, 8),
      senderId: 'system',
      senderName: '结算',
      text: winner
        ? `【${getModeMeta(ev.mode).name}】结束！冠军：${winnerName}（${winnerScore} 分），赢得 $${ev.reward.toLocaleString()}！`
        : `【${getModeMeta(ev.mode).name}】已结束。`,
      kind: 'event',
      timestamp: nowMs,
    });
  }

  private broadcast(room: RoomState, msg: ServerMessage): void {
    for (const p of room.peers.values()) p.socket.send(msg);
  }

  private broadcastExcept(room: RoomState, excludeId: string, msg: ServerMessage): void {
    for (const p of room.peers.values()) {
      if (msg.type === 'shoot' && (room.peers.get(excludeId)?.state.interior ?? null) !== (p.state.interior ?? null)) continue;
      if (p.id !== excludeId) p.socket.send(msg);
    }
  }

  private broadcastChat(room: RoomState, entry: ChatEntry): void {
    this.broadcast(room, { type: 'chat', entry });
  }
}

/** Attaches the RFC 6455 WebSocket multiplayer endpoint (`/ws`) to any Node HTTP server. */
export function attachMultiplayerWs(httpServer: {
  on(event: 'upgrade', listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void): void;
  on(event: 'close', listener: () => void): void;
}): RoomManager {
  const manager = new RoomManager();
  const timer = setInterval(() => manager.tick(), 50);
  timer.unref?.();

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url ?? '').split('?')[0];
    if (urlPath !== '/ws') return;

    const key = req.headers['sec-websocket-key'];
    if (typeof key !== 'string') {
      socket.destroy();
      return;
    }
    const accept = createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n'),
    );

    const peerSocket: PeerSocket = {
      send(msg: ServerMessage) {
        if (!socket.destroyed) {
          socket.write(encodeWsFrame(JSON.stringify(msg)));
        }
      },
      close() {
        if (!socket.destroyed) {
          socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
          socket.end();
        }
      },
    };

    let buffer: Buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
    const processChunk = (chunk: Buffer) => {
      buffer = buffer.length > 0 ? Buffer.concat([buffer, chunk]) : chunk;
      const { frames, rest } = decodeWsFrames(buffer);
      buffer = rest;
      for (const f of frames) {
        if (f.opcode === 0x8) {
          peerSocket.close();
          manager.disconnect(peerSocket);
          return;
        }
        if (f.opcode === 0x9) {
          if (!socket.destroyed) socket.write(encodeWsFrame(f.payload, 0xa));
          continue;
        }
        if (f.opcode === 0x1) {
          try {
            const parsed = JSON.parse(f.payload.toString('utf8')) as ClientMessage;
            if (parsed && typeof parsed.type === 'string') {
              manager.handleMessage(peerSocket, parsed);
            }
          } catch {
            // Ignore malformed client payloads
          }
        }
      }
    };

    if (buffer.length > 0) {
      const initial = buffer;
      buffer = Buffer.alloc(0);
      processChunk(initial);
    }

    socket.on('data', processChunk);
    socket.on('close', () => manager.disconnect(peerSocket));
    socket.on('error', () => manager.disconnect(peerSocket));
  });

  httpServer.on('close', () => clearInterval(timer));
  return manager;
}

/** Vite plugin that mounts the multiplayer WebSocket server directly on Vite dev & preview servers. */
export function multiplayerVitePlugin(): Plugin {
  return {
    name: 'leonida-multiplayer-ws',
    configureServer(server) {
      if (server.httpServer) {
        attachMultiplayerWs(server.httpServer);
      }
    },
    configurePreviewServer(server) {
      if (server.httpServer) {
        attachMultiplayerWs(server.httpServer);
      }
    },
  };
}
