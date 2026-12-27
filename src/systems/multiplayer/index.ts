import { Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import type { WeaponSystem } from '../weapons';
import { isLauncher } from '../weapons/Launchers';
import { FreemodeWorldFx } from './FreemodeWorldFx';
import { MultiplayerPanel } from './MultiplayerPanel';
import { relayHint } from './invites';
import {
  dist2D,
  getModeMeta,
  sanitizePlayerName,
  sanitizeRoomCode,
  type ActiveFreemodeEvent,
  type OnlineModeId,
  type PlayerNetState,
  type ServerMessage,
} from './protocol';
import { RemoteAvatar } from './RemoteAvatar';
import { MultiplayerTransport, type ConnectionState } from './Transport';

const PLAYER_COLORS = ['#35e6ff', '#ff5ea8', '#4ee06a', '#ffd23f', '#a35bff', '#ff8c2a'];
const STATE_SEND_INTERVAL = 0.05; // 20 Hz

/**
 * Full GTA Online-style Multiplayer System:
 * - Connects to the integrated Vite/LAN WebSocket relay (`/ws`)
 * - Syncs player movement, animations (walk/run/jump/swim/drive), vehicle shells, shots, PvP hits, & chat
 * - Runs 4 online Freemode Events: King of the Castle, Hot Property, Checkpoint Rush, Bounty Hunt
 */
export class MultiplayerSystem implements GameSystem {
  private transport!: MultiplayerTransport;
  private panel!: MultiplayerPanel;
  private fx!: FreemodeWorldFx;

  private readonly avatars = new Map<string, RemoteAvatar>();
  private readonly latestPlayers = new Map<string, PlayerNetState>();
  private activeEvent: ActiveFreemodeEvent | null = null;

  private localId: string | null = null;
  private room = 'VICE01';
  private serverUrl = '';
  private playerName = `玩家${Math.floor(100 + Math.random() * 900)}`;
  private playerColor = PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];
  private connState: ConnectionState = 'disconnected';
  private pingMs = 0;

  private sendAccum = 0;
  private slotCounter = 0;
  private lastAttackerId: string | null = null;
  private lastAttackerAt = 0;
  private readonly tmpVec = new Vector3();
  private readonly offs: (() => void)[] = [];
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(private readonly game: Game) {
    this.onKeyDownBound = (e) => this.onKeyDown(e);
  }

  init(): void {
    const urlRoom = this.game.params.get('room');
    if (urlRoom) this.room = sanitizeRoomCode(urlRoom);
    const urlWs = this.game.params.get('ws');
    if (urlWs) this.serverUrl = urlWs.trim();
    const savedName = localStorage.getItem('leonida.mp.name');
    if (savedName) this.playerName = sanitizePlayerName(savedName);

    this.fx = new FreemodeWorldFx(this.game.worldRoot);
    this.transport = new MultiplayerTransport({
      onStateChange: (state) => {
        this.connState = state;
        if (state === 'disconnected') {
          this.clearRemoteWorld();
        }
        this.panel.updateConnection(state, this.room, this.latestPlayers.size, this.pingMs);
        this.panel.updatePlayersList(Array.from(this.latestPlayers.values()), this.localId);
      },
      onMessage: (msg) => this.handleServerMessage(msg),
      onLatency: (ms) => {
        this.pingMs = ms;
        this.panel.updateConnection(this.connState, this.room, this.latestPlayers.size, this.pingMs);
      },
    });

    this.panel = new MultiplayerPanel(this.room, this.playerName, this.serverUrl, {
      onConnect: (room, name, serverUrl) => this.connect(room, name, serverUrl),
      onDisconnect: () => this.disconnect(),
      onStartEvent: (mode) => this.startEvent(mode),
      onStopEvent: () => this.transport.send({ type: 'stop_event' }),
      onSendChat: (text) => this.transport.send({ type: 'chat', text }),
      onTeleportTo: (id) => this.teleportToPlayer(id),
      onPlaceBounty: (id) => this.placeBounty(id, 2000),
      onModalToggle: (open) => {
        if (open) {
          this.game.input.pushBlocker('mp_modal');
          this.game.input.exitPointerLock();
          this.panel.updatePlayersList(Array.from(this.latestPlayers.values()), this.localId);
        } else {
          this.game.input.popBlocker('mp_modal');
          if (!this.game.input.isBlocked) this.game.input.requestPointerLock();
        }
      },
      onChatToggle: (open) => {
        if (open) {
          this.game.input.pushBlocker('mp_chat');
          this.game.input.exitPointerLock();
        } else {
          this.game.input.popBlocker('mp_chat');
        }
      },
    });

    this.offs.push(
      this.game.events.on('weapon:fired', (e) => {
        if (e.shooter !== 'player' || this.connState !== 'connected') return;
        this.transport.send({
          type: 'shoot',
          origin: e.origin,
          direction: e.direction,
          end: e.end,
          shotId: e.shotId,
          weaponId: e.weaponId,
        });
        if (!isLauncher(e.weaponId)) this.checkPvpHit(e.origin, e.direction, e.weaponId);
      }),
      this.game.events.on('weapon:detonated', ({ weaponId, shotId, point, radius }) => {
        if (this.connState !== 'connected') return;
        this.transport.send({ type: 'shoot', weaponId, shotId, burst: true, origin: point, direction: { x: 0, y: 1, z: 0 } });
        for (const [id, av] of this.avatars) {
          if (!av.state.alive || (av.state.interior ?? null) !== this.game.state.interior) continue;
          const distance = Math.hypot(av.pos.x - point.x, av.pos.y + .95 - point.y, av.pos.z - point.z);
          if (distance >= radius) continue;
          const damage = Math.ceil((weaponId === 'rocket' ? 120 : 85) * (1 - distance / radius));
          this.transport.send({ type: 'hit', targetId: id, damage, weaponId });
        }
      }),
      this.game.events.on('player:died', () => {
        if (this.connState !== 'connected') return;
        const killer = performance.now() - this.lastAttackerAt < 8000 ? this.lastAttackerId : null;
        this.transport.send({ type: 'died', killerId: killer });
        this.lastAttackerId = null;
      }),
    );

    window.addEventListener('keydown', this.onKeyDownBound);

    // Auto-connect if launched via an invite link `?room=XXXX`
    if (urlRoom) {
      if (relayHint(location, this.serverUrl)) this.openLobby();
      else this.connect(this.room, this.playerName);
    }
  }

  openLobby(): void {
    this.panel.setModalOpen(true);
  }

  connect(room = this.room, name = this.playerName, serverUrl = this.serverUrl): void {
    this.room = sanitizeRoomCode(room);
    this.playerName = sanitizePlayerName(name);
    this.serverUrl = (serverUrl ?? '').trim();
    try {
      localStorage.setItem('leonida.mp.name', this.playerName);
    } catch {
      // ignore storage quota errors
    }
    this.transport.connect(this.room, this.playerName, this.playerColor, this.serverUrl || undefined);
  }

  disconnect(): void {
    this.transport.disconnect();
    this.clearRemoteWorld();
  }

  startEvent(mode: OnlineModeId): void {
    if (this.connState !== 'connected') return;
    this.transport.send({ type: 'start_event', mode });
  }

  private placeBounty(targetId: string, amount: number): void {
    if (this.connState !== 'connected') return;
    const econ = this.game.economy;
    if (econ && econ.cash >= amount) {
      econ.trySpend(amount, 'bounty');
    }
    this.transport.send({ type: 'place_bounty', targetId, amount });
  }

  private teleportToPlayer(targetId: string): void {
    const target = this.latestPlayers.get(targetId);
    if (!target || !this.game.systems.has('player')) return;
    const player = this.game.player;
    const rooms = this.game.interiors;
    if (player.isMounted || rooms?.framework.transitioning || rooms?.life.flight.active) return;
    if (target.aircraft) {
      this.game.ui?.notify('对方正在驾驶飞行器，落地后再传送');
      return;
    }
    if (target.interior) {
      if (rooms?.current === target.interior) {
        this.game.ui?.notify('你们已经在同一个房间');
        return;
      }
      const door = rooms?.framework.landmarkFor(target.interior);
      if (!door) return;
      rooms?.forceExit();
      player.teleport({ ...door.door, y: door.door.y + .11 }, door.doorHeading + Math.PI, false);
      this.game.ui?.notify('已到 ' + door.name + ' 门前，按 E 进入');
      return;
    }
    if (target.y > 500) return;
    if (rooms?.current) rooms.forceExit();
    player.teleport({ x: target.x + 2.2, y: target.y, z: target.z + 2.2 }, target.heading, true);
    this.game.ui?.notify(`已传送至 ${target.name} 身边`, 'info');
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'KeyO') {
      if (this.panel.chatOpen || (!this.panel.modalOpen && (this.game.input.isBlocked || this.game.ui?.isModal))) return;
      this.panel.setModalOpen(!this.panel.modalOpen);
    } else if (e.code === 'Escape' && this.panel.modalOpen) {
      e.preventDefault();
      this.game.input.consume('Escape');
      this.panel.setModalOpen(false);
    } else if (e.code === 'KeyT' && this.connState === 'connected' && !this.panel.modalOpen && !this.game.input.isBlocked) {
      e.preventDefault();
      this.panel.setChatOpen(true);
    }
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome': {
        this.localId = msg.id;
        this.room = msg.room;
        this.syncPlayers(msg.players);
        this.activeEvent = msg.event;
        this.panel.updateConnection('connected', this.room, msg.players.length, this.pingMs);
        this.panel.roomReady();
        this.game.ui?.notify(`已进入联机房间 ${msg.room}（按 O 发起联机玩法，按 T 聊天）`, 'info');
        break;
      }
      case 'player_joined': {
        this.latestPlayers.set(msg.player.id, msg.player);
        this.ensureAvatar(msg.player);
        this.panel.updatePlayersList(Array.from(this.latestPlayers.values()), this.localId);
        break;
      }
      case 'player_left': {
        this.latestPlayers.delete(msg.id);
        this.removeAvatar(msg.id);
        this.panel.updatePlayersList(Array.from(this.latestPlayers.values()), this.localId);
        break;
      }
      case 'room_snapshot': {
        this.syncPlayers(msg.players);
        this.activeEvent = msg.event;
        this.panel.updatePlayersList(msg.players, this.localId);
        break;
      }
      case 'chat': {
        this.panel.appendChat(msg.entry);
        break;
      }
      case 'shoot': {
        if ((this.latestPlayers.get(msg.shooterId)?.interior ?? null) !== this.game.state.interior) break;
        if (isLauncher(msg.weaponId)) {
          if (msg.shotId === undefined) break;
          const weapons = this.game.systems.get<WeaponSystem>('weapons');
          weapons?.launchers.remote(msg.shooterId, msg.weaponId, msg.shotId, msg.origin, msg.direction, msg.burst);
          if (!msg.burst) {
            const anchor = this.avatars.get(msg.shooterId)?.fire(msg.weaponId, msg.direction);
            this.game.particles?.emit('muzzleFlash', msg.origin, { direction: msg.direction, anchor });
          }
          break;
        }
        const anchor = this.avatars.get(msg.shooterId)?.fire(msg.weaponId, msg.direction);
        this.game.particles?.emit('muzzleFlash', msg.origin, { direction: msg.direction, anchor });
        this.game.particles?.emit('tracer', msg.origin, {
          anchor, incoming: true,
          end: msg.end ?? {
            x: msg.origin.x + msg.direction.x * 45,
            y: msg.origin.y + msg.direction.y * 45,
            z: msg.origin.z + msg.direction.z * 45,
          },
        });
        break;
      }
      case 'damage': {
        if ((this.latestPlayers.get(msg.attackerId)?.interior ?? null) !== this.game.state.interior) break;
        this.lastAttackerId = msg.attackerId;
        this.lastAttackerAt = performance.now();
        if (this.game.systems.has('player') && this.game.player.isAlive) {
          this.game.player.applyDamage({ amount: msg.damage, type: isLauncher(msg.weaponId) ? 'explosion' : msg.weaponId === 'fists' ? 'melee' : 'bullet' });
        }
        break;
      }
      case 'event_started': {
        this.activeEvent = msg.event;
        const meta = getModeMeta(msg.event.mode);
        this.game.ui?.notify(`联机活动【${meta.name}】开始！地点：${msg.event.zoneName}`, 'warning');
        // Automatically set GPS waypoint to the event zone or first checkpoint!
        const nav = this.game.navigation;
        if (nav) {
          const target = msg.event.mode === 'checkpoints' ? msg.event.checkpoints[0] : msg.event.zonePos;
          if (target) nav.setWaypoint(target);
        }
        break;
      }
      case 'event_finished': {
        this.activeEvent = null;
        this.game.navigation?.removeBlip('mp_event');
        const meta = getModeMeta(msg.mode);
        const text =
          msg.winnerId === this.localId
            ? `恭喜！你赢得了【${meta.name}】冠军（+$${msg.reward.toLocaleString()}）！`
            : `【${meta.name}】结束 · 冠军：${msg.winnerName}`;
        this.game.ui?.notify(text, msg.winnerId === this.localId ? 'money' : 'info');
        break;
      }
      case 'reward': {
        this.game.economy?.add(msg.amount, msg.reason);
        this.game.ui?.notify(`${msg.reason} +$${msg.amount.toLocaleString()}`, 'money');
        if (this.game.systems.has('player')) {
          this.game.particles?.emit('cashBurst', this.game.player.position);
        }
        break;
      }
    }
  }

  private syncPlayers(players: readonly PlayerNetState[]): void {
    const activeIds = new Set<string>();
    for (const p of players) {
      activeIds.add(p.id);
      this.latestPlayers.set(p.id, p);
      if (p.id !== this.localId) {
        const existing = this.avatars.get(p.id);
        if (existing) existing.applyNetState(p);
        else this.ensureAvatar(p);
      }
    }
    for (const id of Array.from(this.latestPlayers.keys())) {
      if (!activeIds.has(id)) {
        this.latestPlayers.delete(id);
        this.removeAvatar(id);
      }
    }
  }

  private ensureAvatar(p: PlayerNetState): void {
    if (p.id === this.localId || this.avatars.has(p.id)) return;
    const av = new RemoteAvatar(p, this.slotCounter++, this.game.actorsRoot);
    this.avatars.set(p.id, av);
  }

  private removeAvatar(id: string): void {
    const av = this.avatars.get(id);
    if (av) {
      av.dispose();
      this.avatars.delete(id);
    }
    this.game.navigation?.removeBlip(`mp_p_${id}`);
  }

  /** Distance to the nearest remote player along this single physics step. */
  projectileContact(origin: V3, d: V3, length: number): number {
    let nearest = Infinity;
    for (const av of this.avatars.values()) {
      if (!av.state.alive || (av.state.interior ?? null) !== this.game.state.interior) continue;
      const x = av.pos.x - origin.x, y = av.pos.y + .95 - origin.y, z = av.pos.z - origin.z;
      const t = Math.max(0, Math.min(length, x * d.x + y * d.y + z * d.z));
      if (t >= nearest || Math.hypot(x - t * d.x, z - t * d.z) > .47 || Math.abs(y - t * d.y) > .94) continue;
      nearest = t;
    }
    return nearest;
  }

  private checkPvpHit(origin: V3, direction: V3, weaponId: string): void {
    const maxRange = weaponId === 'fists' ? 3.2 : 85;
    const damage = weaponId === 'fists' ? 18 : weaponId === 'shotgun' ? 36 : weaponId === 'sniper' ? 65 : weaponId === 'revolver' ? 42 : 20;
    const dir = this.tmpVec.set(direction.x, direction.y, direction.z).normalize();

    let bestId: string | null = null;
    let bestT = maxRange;
    for (const [id, av] of this.avatars) {
      if (!av.state.alive || (av.state.interior ?? null) !== this.game.state.interior) continue;
      const dx = av.pos.x - origin.x;
      const dy = av.pos.y + 0.95 - origin.y;
      const dz = av.pos.z - origin.z;
      const t = dx * dir.x + dy * dir.y + dz * dir.z;
      if (t < 0 || t > bestT) continue;
      const px = dx - dir.x * t;
      const py = dy - dir.y * t;
      const pz = dz - dir.z * t;
      const horizDist = Math.hypot(px, pz);
      if (horizDist <= 0.72 && Math.abs(py) <= 1.05) {
        bestT = t;
        bestId = id;
      }
    }
    if (bestId) {
      this.transport.send({ type: 'hit', targetId: bestId, damage, weaponId });
      const target = this.avatars.get(bestId);
      if (target) {
        this.game.particles?.emit('blood', { x: target.pos.x, y: target.pos.y + 1.0, z: target.pos.z });
      }
    }
  }

  update(dt: number): void {
    // 1. Send local player state at 20 Hz while connected
    if (this.connState === 'connected' && this.game.systems.has('player')) {
      this.sendAccum += dt;
      if (this.sendAccum >= STATE_SEND_INTERVAL) {
        this.sendAccum = 0;
        const player = this.game.player;
        const ent = player.entity;
        const flight = this.game.interiors?.life.flight.run;
        const veh = ent.mounted?.vehicle as
          | { archetype?: { id: string }; color?: number; state?: { forwardSpeed?: number }; steerVisual?: number }
          | undefined;
        this.transport.send({
          type: 'state',
          state: {
            name: this.playerName,
            color: this.playerColor,
            interior: this.game.state.interior,
            actor: this.game.state.activeCharacter === 'lucia' ? 'mira' : 'kai',
            outfit: this.game.interiors?.life.journal.outfits[this.game.state.activeCharacter] ?? 0,
            aircraft: flight?.kind,
            bank: flight?.roll, nose: flight?.pitch,
            x: flight?.x ?? ent.chair?.x ?? ent.position.x,
            y: flight?.y ?? ent.chair?.y ?? ent.position.y,
            z: flight?.z ?? ent.chair?.z ?? ent.position.z,
            heading: ent.chair?.heading ?? ent.heading,
            aimPitch: ent.aiming && this.game.weapons?.current !== 'fists'
              ? Math.asin(this.game.viewCamera.getWorldDirection(this.tmpVec).y) : undefined,
            speed01: ent.moveSpeed01,
            forwardSpeed: veh?.state?.forwardSpeed,
            steer: veh?.steerVisual,
            seat: ent.mounted?.seat,
            jumping: !ent.grounded && !ent.swimming && !ent.mounted,
            swimming: ent.swimming,
            driving: ent.mounted !== null,
            vehicleArchetype: veh?.archetype?.id ?? null,
            vehicleColor: veh?.color ?? 0xffffff,
            health: ent.health,
            alive: ent.isAlive,
            weaponId: ent.sport ? 'fists' : this.game.weapons?.current ?? 'fists',
            emote: flight ? null : ent.sport === 'drive' ? 'helm' : ent.sport === 'pass' ? 'pass' : ent.rig.actor.state === 'paddle' ? 'board' + this.game.interiors?.life.journal.board
              : ent.chair ? 'lounge' : ent.greeting > 0 ? 'welcome' : ent.dancing > 0 ? 'dance' : null,
          },
        });
      }

      // Check local player checkpoint collection & Hot Property briefcase pickup
      if (!this.game.state.interior && !this.game.interiors?.life.flight.active) this.checkLocalEventInteractions();
    }

    // 2. Interpolate & animate all remote avatars + update radar blips
    const nav = this.game.navigation;
    const ev = this.activeEvent;
    let holderPos: V3 | null = null;
    if (ev?.holderId) {
      if (ev.holderId === this.localId && this.game.systems.has('player')) {
        holderPos = this.game.player.position;
      } else {
        const av = this.avatars.get(ev.holderId);
        if (av) holderPos = av.pos;
      }
    }

    for (const [id, av] of this.avatars) {
      const badge =
        ev?.holderId === id
          ? ev.mode === 'koth'
            ? '👑'
            : ev.mode === 'hot_property'
              ? '💼'
              : ev.mode === 'bounty'
                ? '💀'
                : ''
          : '';
      const address = av.state.interior;
      av.root.visible = (address ?? null) === this.game.state.interior && (!!address || av.state.y < 500);
      const door = address ? this.game.interiors?.framework.landmarkFor(address) : undefined;
      if (av.root.visible) av.update(dt, badge);
      nav?.addBlip({
        id: `mp_p_${id}`,
        kind: av.state.bounty > 0 || (ev?.mode === 'bounty' && ev.holderId === id) ? 'bountyTarget' : 'remotePlayer',
        position: door?.door ?? { x: av.state.x, y: av.state.y, z: av.state.z },
        label: door ? av.state.name + ' · ' + door.name : av.state.name,
      });
    }

    // 3. Update 3D Freemode World FX & event radar blip
    this.fx.update(dt, ev, this.localId, holderPos);
    if (ev && nav) {
      let blipPos: V3 | null = ev.zonePos;
      if (ev.mode === 'hot_property') blipPos = holderPos ?? ev.itemPos;
      else if (ev.mode === 'checkpoints') {
        const idx = this.localId ? (ev.playerProgress[this.localId] ?? 0) : 0;
        blipPos = ev.checkpoints[idx] ?? null;
      } else if (ev.mode === 'bounty') {
        blipPos = holderPos;
      }
      if (blipPos) {
        nav.addBlip({
          id: 'mp_event',
          kind: 'eventZone',
          position: { x: blipPos.x, y: blipPos.y, z: blipPos.z },
          label: getModeMeta(ev.mode).name,
        });
      }
    } else if (!ev) {
      nav?.removeBlip('mp_event');
    }

    // 4. Refresh top freemode banner countdown
    this.panel.updateEventBanner(ev, Array.from(this.latestPlayers.values()), this.localId, Date.now());
  }

  private checkLocalEventInteractions(): void {
    const ev = this.activeEvent;
    if (!ev || !this.localId || !this.game.systems.has('player')) return;
    const pos = this.game.player.position;

    if (ev.mode === 'checkpoints') {
      const idx = ev.playerProgress[this.localId] ?? 0;
      const cp = ev.checkpoints[idx];
      if (cp && dist2D(pos, cp) <= 7.5) {
        ev.playerProgress[this.localId] = idx + 1;
        this.transport.send({ type: 'claim_checkpoint', index: idx });
        this.game.audio.play('ui.blip', { volume: 0.7 });
        const nextCp = ev.checkpoints[idx + 1];
        if (nextCp) this.game.navigation?.setWaypoint(nextCp);
      }
    } else if (ev.mode === 'hot_property' && ev.holderId === null && this.game.player.isAlive) {
      if (dist2D(pos, ev.itemPos) <= 4.5) {
        this.transport.send({ type: 'pickup_briefcase' });
      }
    }
  }

  private clearRemoteWorld(): void {
    for (const id of Array.from(this.avatars.keys())) {
      this.removeAvatar(id);
    }
    this.latestPlayers.clear();
    this.activeEvent = null;
    this.localId = null;
    this.game.navigation?.removeBlip('mp_event');
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    for (const off of this.offs) off();
    this.disconnect();
    this.fx.dispose();
    this.panel.dispose();
  }
}

const module: SystemModule = {
  id: 'multiplayer',
  priority: PRIORITY.characters + 10,
  create: (game) => new MultiplayerSystem(game),
};

export default module;
