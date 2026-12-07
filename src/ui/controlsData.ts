/** Controls table shown in the pause menu (SYSTEM_PROMPT §18). Keys are display labels. */
export interface ControlRow {
  keys: string[];
  action: string;
}

export const CONTROLS_ON_FOOT: readonly ControlRow[] = [
  { keys: ['W', 'A', 'S', 'D'], action: '移动' },
  { keys: ['鼠标'], action: '转动视角' },
  { keys: ['Shift'], action: '冲刺' },
  { keys: ['空格'], action: '跳跃' },
  { keys: ['右键'], action: '瞄准' },
  { keys: ['左键'], action: '开火 / 挥拳' },
  { keys: ['R'], action: '换弹' },
  { keys: ['Tab'], action: '武器轮盘 (长按)' },
  { keys: ['1', '\u2026', '7'], action: '快捷切枪' },
  { keys: ['滚轮'], action: '切换武器' },
  { keys: ['F'], action: '进入载具' },
  { keys: ['E'], action: '交互 / 医院买药 / 买枪 / 抢劫' },
  { keys: ['H'], action: '吃药治疗 (+60 生命值)' },
  { keys: ['Q'], action: '角色切换轮盘' },
  { keys: ['Caps'], action: '肾上腺素技能' },
  { keys: ['M'], action: '打开地图' },
  { keys: ['\u2191'], action: '打开手机' },
  { keys: ['V'], action: '相机视距' },
  { keys: ['Esc'], action: '暂停菜单' },
  { keys: ['O'], action: '打开联机大厅' },
  { keys: ['T'], action: '联机房间聊天' },
  { keys: ['C', 'Ctrl'], action: '水中下潜' },
  { keys: ['P'], action: '快速存档' },
];

export const CONTROLS_VEHICLE: readonly ControlRow[] = [
  { keys: ['W', 'S'], action: '油门 / 刹车与倒车' },
  { keys: ['A', 'D'], action: '转向' },
  { keys: ['空格'], action: '手刹漂移' },
  { keys: ['F'], action: '下车' },
  { keys: ['H'], action: '鸣笛' },
  { keys: ['L'], action: '车灯开关' },
  { keys: ['C'], action: '切换视角' },
  { keys: ['左键'], action: '车窗射击' },
  { keys: ['鼠标'], action: '环顾四周 (自动回正)' },
];
