/**
 * Story data (SYSTEM_PROMPT §14): the eight missions plus the post-finale jobs.
 * Beats live in `src/missions/m*.ts`; this table holds what the phone, the map and
 * the mission list need without loading any mission code.
 */
export type ContactId = 'jason' | 'manny' | 'ray' | 'dominic';

export interface ContactDef {
  id: ContactId;
  name: string;
  /** Landmark whose door the contact hangs out at. */
  landmarkId: string;
  /** Meters from the door along the door heading where the marker sits (keeps the E prompt off the door). */
  doorOffset: number;
}

export const CONTACTS: Record<ContactId, ContactDef> = {
  jason: { id: 'jason', name: '杰森', landmarkId: 'safehouse', doorOffset: 6 },
  manny: { id: 'manny', name: '曼尼·奥乔亚', landmarkId: 'chop_shop', doorOffset: 7 },
  ray: { id: 'ray', name: '雷·蒂尔曼', landmarkId: 'waffle_hut', doorOffset: 6 },
  dominic: { id: 'dominic', name: '多米尼克·雷耶斯', landmarkId: 'casino', doorOffset: 7 },
};

export interface StoryMissionDef {
  id: string;
  name: string;
  contact: ContactId;
  /** Overrides the contact's landmark for the marker (mission 1 starts at the prison gate). */
  markerLandmarkId?: string;
  markerOffset?: number;
  unlockedAfter?: string;
  /** Base cash reward; some missions compute the final amount from what happened. */
  reward: number;
  repeatable: boolean;
  /** One-line pitch for the phone contact list. */
  blurb: string;
}

export const STORY_MISSIONS: readonly StoryMissionDef[] = [
  { id: 'm1', name: '重获自由', contact: 'jason', markerLandmarkId: 'prison', markerOffset: 8, reward: 500, repeatable: false, blurb: '露西娅出狱，杰森在门外接应。' },
  { id: 'm2', name: '油钱危机', contact: 'jason', unlockedAfter: 'm1', reward: 300, repeatable: false, blurb: '身无分文，但加油站收银台里可有不少。' },
  { id: 'm3', name: '海滩收车', contact: 'manny', unlockedAfter: 'm2', reward: 1500, repeatable: false, blurb: '海滩酒店停车场有辆跑车需要换个主人。' },
  { id: 'm4', name: '追讨坏账', contact: 'manny', unlockedAfter: 'm3', reward: 800, repeatable: false, blurb: '城区有人欠了曼尼钱，去帮他讨回来。' },
  { id: 'm5', name: '暗夜快递', contact: 'ray', unlockedAfter: 'm4', reward: 2000, repeatable: false, blurb: '把重要包裹送到海岸沙滩俱乐部。' },
  { id: 'm6', name: '豪赌之夜', contact: 'dominic', unlockedAfter: 'm5', reward: 2500, repeatable: false, blurb: '去棕榈湾赌场大赢一笔。' },
  { id: 'm7', name: '通缉试炼', contact: 'dominic', unlockedAfter: 'm6', reward: 1000, repeatable: false, blurb: '见识一下海滩警局的全力追捕。' },
  { id: 'm8', name: '终极劫案', contact: 'jason', unlockedAfter: 'm7', reward: 25000, repeatable: false, blurb: '海洋珠宝行，杰森与露西娅的最后一票。' },
  { id: 'job_chopshop', name: '通缉寻车', contact: 'manny', unlockedAfter: 'm8', reward: 3000, repeatable: true, blurb: '给曼尼弄来今天高价悬赏的车辆。' },
  { id: 'job_robbery', name: '便利店劫掠', contact: 'ray', unlockedAfter: 'm8', reward: 500, repeatable: true, blurb: '洗劫任意一家便利店并甩掉警察。' },
];

export const STORY_BY_ID: ReadonlyMap<string, StoryMissionDef> = new Map(STORY_MISSIONS.map((m) => [m.id, m]));

/** Story order used for unlock checks and the "next mission" hint. */
export const STORY_ORDER: readonly string[] = STORY_MISSIONS.filter((m) => !m.repeatable).map((m) => m.id);
