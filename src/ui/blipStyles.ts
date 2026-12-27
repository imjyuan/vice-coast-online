import type { BlipKind } from '../core/GameState';

export interface BlipStyle {
  color: string;
  /** Glyph drawn on the badge; 'label' takes the first character of the blip label. */
  glyph: string;
  glyphColor: string;
  /** Rendering shape: square with glyph, plain dot, or area circle. */
  shape: 'square' | 'dot' | 'pin' | 'area';
  /** Kept on the minimap rim when off-screen instead of being culled. */
  pinToRim?: boolean;
  legend: string;
}

const DARK = '#0b0b0f';
const LIGHT = '#ffffff';

export const BLIP_STYLES: Record<BlipKind, BlipStyle> = {
  safehouse: { color: '#4ee06a', glyph: '家', glyphColor: DARK, shape: 'square', legend: '安全屋 (存档)' },
  hospital: { color: '#ff3838', glyph: '医', glyphColor: LIGHT, shape: 'square', pinToRim: true, legend: '医院 (买药回血)' },
  police: { color: '#3a7bff', glyph: '警', glyphColor: LIGHT, shape: 'square', legend: '警察局' },
  prison: { color: '#8c8c96', glyph: '狱', glyphColor: LIGHT, shape: 'square', legend: '拘留中心' },
  casino: { color: '#ffd23f', glyph: '赌', glyphColor: DARK, shape: 'square', legend: '赌场酒店' },
  gunstore: { color: '#ff8c2a', glyph: '枪', glyphColor: DARK, shape: 'square', pinToRim: true, legend: '武器店 (买枪/抢店)' },
  store: { color: '#35e6ff', glyph: '超', glyphColor: DARK, shape: 'square', legend: '24/7 便利店' },
  gas: { color: '#ffb347', glyph: '油', glyphColor: DARK, shape: 'square', legend: '加油站' },
  food: { color: '#f4d06f', glyph: '餐', glyphColor: DARK, shape: 'square', legend: '海岸餐厅' },
  jewelry: { color: '#e2c2ff', glyph: '珠', glyphColor: '#4c1d95', shape: 'square', legend: '珠宝行' },
  bank: { color: '#6de096', glyph: '银', glyphColor: DARK, shape: 'square', legend: '信托银行' },
  respray: { color: '#ff4fa3', glyph: '喷', glyphColor: LIGHT, shape: 'square', legend: '喷漆改车行' },
  chopshop: { color: '#d49a6a', glyph: '拆', glyphColor: DARK, shape: 'square', legend: '拆车回收厂' },
  airport: { color: '#7eead3', glyph: '飞', glyphColor: DARK, shape: 'square', legend: '北湾空港' },
  marina: { color: '#4fb8c9', glyph: '码', glyphColor: DARK, shape: 'square', legend: '游艇码头' },
  club: { color: '#a35bff', glyph: '吧', glyphColor: LIGHT, shape: 'square', legend: '沙滩俱乐部' },
  mission: { color: '#ffd23f', glyph: 'label', glyphColor: DARK, shape: 'square', pinToRim: true, legend: '任务' },
  contact: { color: '#ffb52e', glyph: 'label', glyphColor: DARK, shape: 'square', legend: '联系人' },
  objective: { color: '#ffd23f', glyph: '', glyphColor: DARK, shape: 'dot', pinToRim: true, legend: '当前目标' },
  waypoint: { color: '#a35bff', glyph: '', glyphColor: LIGHT, shape: 'pin', pinToRim: true, legend: '导航标点' },
  vehicle: { color: '#f2f2f2', glyph: '', glyphColor: DARK, shape: 'dot', legend: '载具' },
  cop: { color: '#3a7bff', glyph: '', glyphColor: DARK, shape: 'dot', legend: '警力单位' },
  hotScene: { color: 'rgba(255, 59, 59, 0.35)', glyph: '', glyphColor: DARK, shape: 'area', legend: '案发现场' },
  remotePlayer: { color: '#35e6ff', glyph: '友', glyphColor: DARK, shape: 'square', pinToRim: true, legend: '在线玩家' },
  bountyTarget: { color: '#ff3b3b', glyph: '赏', glyphColor: LIGHT, shape: 'square', pinToRim: true, legend: '悬赏目标' },
  eventZone: { color: '#ffd23f', glyph: '赛', glyphColor: DARK, shape: 'square', pinToRim: true, legend: '联机活动' },
};

/** Legend order: key destinations first, then facilities. */
export const LEGEND_KINDS: readonly BlipKind[] = [
  'hospital',
  'gunstore',
  'safehouse',
  'police',
  'casino',
  'bank',
  'jewelry',
  'store',
  'gas',
  'food',
  'respray',
  'chopshop',
  'marina',
  'airport',
  'club',
  'prison',
  'waypoint',
  'mission',
  'objective',
];
