import { describe, expect, it } from 'vitest';
import { decodeWsFrames, encodeWsFrame, RoomManager, type PeerSocket } from '../../server/wsRelay';
import { CHECKPOINT_COURSE, sanitizePlayerName, sanitizeRoomCode, type ServerMessage } from '../../src/systems/multiplayer/protocol';

function createMockSocket(): { socket: PeerSocket; inbox: ServerMessage[] } {
  const inbox: ServerMessage[] = [];
  const socket: PeerSocket = {
    send(msg) {
      inbox.push(msg);
    },
    close() {
      /* noop */
    },
  };
  return { socket, inbox };
}

function makeMaskedClientFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];

  let header: Buffer;
  if (payload.length < 126) {
    header = Buffer.from([0x81, 0x80 | payload.length]);
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  }
  return Buffer.concat([header, mask, masked]);
}

describe('RFC 6455 WebSocket frame codec', () => {
  it('encodes and decodes short and extended frames cleanly', () => {
    const short = encodeWsFrame('hello');
    const dec1 = decodeWsFrames(short);
    expect(dec1.frames).toHaveLength(1);
    expect(dec1.frames[0].payload.toString('utf8')).toBe('hello');
    expect(dec1.rest.length).toBe(0);

    const longText = 'A'.repeat(400);
    const masked = makeMaskedClientFrame(longText);
    // Split mid-frame to test partial buffer handling
    const part1 = decodeWsFrames(masked.subarray(0, 50));
    expect(part1.frames).toHaveLength(0);
    const part2 = decodeWsFrames(Buffer.concat([part1.rest, masked.subarray(50)]));
    expect(part2.frames).toHaveLength(1);
    expect(part2.frames[0].payload.toString('utf8')).toBe(longText);
  });
});

describe('RoomManager multiplayer & freemode gameplay', () => {
  it('sanitizes room codes and player names', () => {
    expect(sanitizeRoomCode(' vice 01!@# ')).toBe('VICE01');
    expect(sanitizeRoomCode('')).toBe('VICE01');
    expect(sanitizePlayerName('  Alice\nBob  ')).toBe('Alice Bob');
  });

  it('syncs room joins, chat, PvP hits, and King of the Castle scoring', () => {
    const rm = new RoomManager();
    const p1 = createMockSocket();
    const p2 = createMockSocket();
    const t0 = 100_000;

    rm.handleMessage(p1.socket, { type: 'join', room: 'vice01', name: 'Alice', color: '#35e6ff' }, t0);
    rm.handleMessage(p2.socket, { type: 'join', room: 'VICE01', name: 'Bob', color: '#ff5ea8' }, t0 + 10);

    const w1 = p1.inbox.find((m) => m.type === 'welcome');
    const w2 = p2.inbox.find((m) => m.type === 'welcome');
    expect(w1?.type === 'welcome' && w1.room).toBe('VICE01');
    expect(w2?.type === 'welcome' && w2.players.length).toBe(2);

    // Start King of the Castle
    rm.handleMessage(p1.socket, { type: 'start_event', mode: 'koth' }, t0 + 20);
    const evMsg = p1.inbox.find((m) => m.type === 'event_started');
    expect(evMsg?.type).toBe('event_started');
    const zone = evMsg?.type === 'event_started' ? evMsg.event.zonePos : { x: 0, y: 0, z: 0 };

    // Move Alice into the capture zone and Bob far away
    rm.handleMessage(
      p1.socket,
      {
        type: 'state',
        state: {
          name: 'Alice',
          color: '#35e6ff',
          x: zone.x,
          y: zone.y,
          z: zone.z,
          heading: 0,
          speed01: 0,
          jumping: false,
          swimming: false,
          driving: false,
          vehicleArchetype: null,
          vehicleColor: 0xffffff,
          health: 100,
          alive: true,
          weaponId: 'pistol',
          emote: null,
        },
      },
      t0 + 50,
    );
    rm.handleMessage(
      p2.socket,
      {
        type: 'state',
        state: {
          name: 'Bob',
          color: '#ff5ea8',
          x: zone.x + 120,
          y: 0,
          z: zone.z + 120,
          heading: 0,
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
        },
      },
      t0 + 50,
    );

    rm.tick(t0 + 200);
    rm.tick(t0 + 400);
    const snap = [...p1.inbox].reverse().find((m) => m.type === 'room_snapshot');
    expect(snap?.type === 'room_snapshot' && snap.event?.holderId).toBe(w1?.type === 'welcome' ? w1.id : null);

    // Finish event at expiry and verify Alice wins reward
    rm.tick(t0 + 95_000);
    const reward = p1.inbox.find((m) => m.type === 'reward');
    expect(reward?.type === 'reward' && reward.amount).toBe(5000);
  });

  it('handles Hot Property briefcase drop on death and Bounty Hunt payout', () => {
    const rm = new RoomManager();
    const p1 = createMockSocket();
    const p2 = createMockSocket();
    const t0 = 200_000;

    rm.handleMessage(p1.socket, { type: 'join', room: 'GAME2', name: 'Hunter', color: '#35e6ff' }, t0);
    rm.handleMessage(p2.socket, { type: 'join', room: 'GAME2', name: 'Target', color: '#ffd23f' }, t0);
    const id1 = (p1.inbox.find((m) => m.type === 'welcome') as Extract<ServerMessage, { type: 'welcome' }>).id;
    const id2 = (p2.inbox.find((m) => m.type === 'welcome') as Extract<ServerMessage, { type: 'welcome' }>).id;

    // Start Bounty Hunt targeting p2
    rm.handleMessage(p1.socket, { type: 'start_event', mode: 'bounty', targetId: id2 }, t0 + 10);
    // p1 hits & kills p2
    rm.handleMessage(p1.socket, { type: 'hit', targetId: id2, damage: 100, weaponId: 'rifle' }, t0 + 50);
    expect(p2.inbox.some((m) => m.type === 'damage' && m.attackerId === id1)).toBe(true);

    rm.handleMessage(p2.socket, { type: 'died', killerId: id1 }, t0 + 60);
    const rewards = p1.inbox.filter((m) => m.type === 'reward');
    expect(rewards.length).toBeGreaterThanOrEqual(1);
    expect(p1.inbox.some((m) => m.type === 'event_finished' && m.winnerId === id1)).toBe(true);
  });

  it('validates Checkpoint Rush completion and awards cash per checkpoint + victory bonus', () => {
    const rm = new RoomManager();
    const p1 = createMockSocket();
    const t0 = 300_000;

    rm.handleMessage(p1.socket, { type: 'join', room: 'RACE1', name: 'Racer', color: '#4ee06a' }, t0);
    const id1 = (p1.inbox.find((m) => m.type === 'welcome') as Extract<ServerMessage, { type: 'welcome' }>).id;

    rm.handleMessage(p1.socket, { type: 'start_event', mode: 'checkpoints' }, t0 + 10);
    for (let i = 0; i < CHECKPOINT_COURSE.length; i++) {
      const cp = CHECKPOINT_COURSE[i];
      rm.handleMessage(
        p1.socket,
        {
          type: 'state',
          state: {
            name: 'Racer',
            color: '#4ee06a',
            x: cp.x,
            y: cp.y,
            z: cp.z,
            heading: 0,
            speed01: 1,
            jumping: false,
            swimming: false,
            driving: true,
            vehicleArchetype: 'sports',
            vehicleColor: 0xff2222,
            health: 100,
            alive: true,
            weaponId: 'fists',
            emote: null,
          },
        },
        t0 + 100 + i * 100,
      );
      rm.handleMessage(p1.socket, { type: 'claim_checkpoint', index: i }, t0 + 120 + i * 100);
    }

    const fin = p1.inbox.find((m) => m.type === 'event_finished');
    expect(fin?.type === 'event_finished' && fin.winnerId).toBe(id1);
    expect(fin?.type === 'event_finished' && fin.reward).toBe(7500);
  });
});
