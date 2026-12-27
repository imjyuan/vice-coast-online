import type { V3 } from '../../core/entities.ts';

export type OnlineModeId = 'koth' | 'hot_property' | 'checkpoints' | 'bounty';

export interface OnlineModeMeta {
  id: OnlineModeId;
  name: string;
  subtitle: string;
  description: string;
  durationSec: number;
  reward: number;
  icon: string;
}

export const ONLINE_MODES: readonly OnlineModeMeta[] = [
  {
    id: 'koth',
    name: '占山为王',
    subtitle: 'King of the Castle',
    description: '抢占并守住发光据点区域，持续获取积分与现金，击退前来夺权的对手。',
    durationSec: 90,
    reward: 5000,
    icon: '👑',
  },
  {
    id: 'hot_property',
    name: '烫手山芋',
    subtitle: 'Hot Property',
    description: '抢夺全图刷新的黄金公文包！持有越久得分越高，全图雷达将暴露你的行踪。',
    durationSec: 90,
    reward: 6000,
    icon: '💼',
  },
  {
    id: 'checkpoints',
    name: '检查点竞速',
    subtitle: 'Checkpoint Rush',
    description: '徒步或驾车飞驰，争分夺秒穿过海滩与街道上的 10 个发光检查点赢取高额奖金。',
    durationSec: 90,
    reward: 7500,
    icon: '🏁',
  },
  {
    id: 'bounty',
    name: '赏金猎人',
    subtitle: 'Bounty Hunt',
    description: '锁定一名高额悬赏目标！猎人击杀目标独吞赏金，目标存活至倒计时结束则反杀夺奖。',
    durationSec: 90,
    reward: 5000,
    icon: '💀',
  },
] as const;

export function getModeMeta(id: OnlineModeId): OnlineModeMeta {
  return ONLINE_MODES.find((m) => m.id === id) ?? ONLINE_MODES[0];
}

/** Curated playable Vice Beach coordinates (mainland x: 520..920, z: -380..380) for freemode events. */
export const FREEMODE_ZONES: readonly { name: string; pos: V3 }[] = [
  { name: '罪恶海滩广场', pos: { x: 896, y: 0.1, z: 32 } },
  { name: '棕榈大道十字口', pos: { x: 820, y: 0.1, z: 120 } },
  { name: '海滨酒店前坪', pos: { x: 880, y: 0.1, z: -120 } },
  { name: '中城区金融广场', pos: { x: 680, y: 0.1, z: 0 } },
  { name: '南湾码头入口', pos: { x: 840, y: 0.1, z: 260 } },
  { name: '北滩观景大道', pos: { x: 850, y: 0.1, z: -240 } },
];

export const CHECKPOINT_COURSE: readonly V3[] = [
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

export interface PlayerNetState {
  /** Legacy clients omit these fields. Street players always have a null address. */
  interior?: string | null;
  actor?: 'mira' | 'kai';
  outfit?: number;
  /** Radians above the horizon. Omitted when the actor is not aiming. */
  aimPitch?: number;
  aircraft?: 'helicopter' | 'seaplane';
  bank?: number;
  nose?: number;
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed01: number;
  /** Signed forward velocity in metres/second, front wheel angle in radians. */
  forwardSpeed?: number;
  steer?: number;
  seat?: number;
  jumping: boolean;
  swimming: boolean;
  driving: boolean;
  vehicleArchetype: string | null;
  vehicleColor: number;
  health: number;
  alive: boolean;
  weaponId: string;
  emote: string | null;
  score: number;
  bounty: number;
}

export interface ActiveFreemodeEvent {
  id: string;
  mode: OnlineModeId;
  startedAt: number;
  endsAt: number;
  zoneName: string;
  zonePos: V3;
  zoneRadius: number;
  /** Holder of the crown (koth), briefcase (hot_property), or bounty target (bounty). */
  holderId: string | null;
  /** World position of dropped briefcase (hot_property) when holderId === null. */
  itemPos: V3;
  /** Active checkpoint indices collected per player id (checkpoints mode). */
  checkpoints: V3[];
  playerProgress: Record<string, number>;
  scores: Record<string, number>;
  reward: number;
}

export interface ChatEntry {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'chat' | 'system' | 'kill' | 'event';
  timestamp: number;
}

export type ClientMessage =
  | { type: 'join'; room: string; name: string; color: string }
  | { type: 'state'; state: Omit<PlayerNetState, 'id' | 'score' | 'bounty'> }
  | { type: 'chat'; text: string }
  | { type: 'shoot'; shotId?: number; burst?: boolean; origin: V3; direction: V3; end?: V3; weaponId: string }
  | { type: 'hit'; targetId: string; damage: number; weaponId: string }
  | { type: 'died'; killerId: string | null }
  | { type: 'start_event'; mode: OnlineModeId; targetId?: string }
  | { type: 'stop_event' }
  | { type: 'place_bounty'; targetId: string; amount: number }
  | { type: 'claim_checkpoint'; index: number }
  | { type: 'pickup_briefcase' }
  | { type: 'ping'; t: number };

export type ServerMessage =
  | {
      type: 'welcome';
      id: string;
      room: string;
      players: PlayerNetState[];
      event: ActiveFreemodeEvent | null;
    }
  | { type: 'player_joined'; player: PlayerNetState }
  | { type: 'player_left'; id: string; name: string }
  | { type: 'room_snapshot'; players: PlayerNetState[]; event: ActiveFreemodeEvent | null }
  | { type: 'chat'; entry: ChatEntry }
  | { type: 'shoot'; shotId?: number; burst?: boolean; shooterId: string; origin: V3; direction: V3; end?: V3; weaponId: string }
  | { type: 'damage'; attackerId: string; attackerName: string; damage: number; weaponId: string }
  | { type: 'event_started'; event: ActiveFreemodeEvent }
  | {
      type: 'event_finished';
      mode: OnlineModeId;
      winnerId: string | null;
      winnerName: string;
      winnerScore: number;
      reward: number;
    }
  | { type: 'reward'; amount: number; reason: string }
  | { type: 'pong'; t: number };

export function sanitizeRoomCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12);
  return clean || 'VICE01';
}

export function sanitizePlayerName(raw: string): string {
  const clean = raw.trim().replace(/[\r\n\t]/g, ' ').slice(0, 16);
  return clean || `玩家${Math.floor(100 + Math.random() * 900)}`;
}

export function dist2D(a: V3, b: V3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Pure helper: selects the leading player ID and score from a score map. */
export function selectEventWinner(
  scores: Record<string, number>,
): { winnerId: string | null; winnerScore: number } {
  let winnerId: string | null = null;
  let winnerScore = -1;
  for (const [id, score] of Object.entries(scores)) {
    if (score > winnerScore) {
      winnerScore = score;
      winnerId = id;
    }
  }
  return winnerScore > 0 ? { winnerId, winnerScore } : { winnerId: null, winnerScore: 0 };
}
