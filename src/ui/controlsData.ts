/** Controls table shown in the pause menu (SYSTEM_PROMPT §18). Keys are display labels. */
export interface ControlRow {
  keys: string[];
  action: string;
}

export const CONTROLS_ON_FOOT: readonly ControlRow[] = [
  { keys: ['W', 'A', 'S', 'D'], action: '移动' },
  { keys: ['鼠标'], action: '转动视角 · 上移抬头看天空' },
  { keys: ['PgUp / PgDn', 'Home'], action: '抬头 / 低头 · 回正' },
  { keys: ['Y'], action: '按住追踪飞过的飞机' },
  { keys: ['Shift'], action: '冲刺' },
  { keys: ['空格'], action: '跳跃' },
  { keys: ['右键'], action: '瞄准' },
  { keys: ['左键'], action: '开火 / 挥拳' },
  { keys: ['R'], action: '换弹' },
  { keys: ['Tab'], action: '武器轮盘 (长按)' },
  { keys: ['1', '\u2026', '9'], action: '切枪 · 7 火箭筒 / 8 榴弹发射器 / 9 左轮' },
  { keys: ['滚轮'], action: '切换武器' },
  { keys: ['F'], action: '进入载具' },
  { keys: ['E'], action: '进出房屋 / 互动 / 买药 / 购物' },
  { keys: ['I'], action: '室内电梯 · WASD 选层 / E 确认 / G 层回街道' },
  { keys: ['A / D', 'Shift', '空格'], action: '塔顶值班台 · 旋转灯室 / 微调 / 发信号' },
  { keys: ['W / S', 'A / D', '空格'], action: '台球 · 力度 / 方向 / 击球，按 J 离开' },
  { keys: ['J'], action: '漫游手册 · A D 换分类 / W S 选择 / E 导航' },
  { keys: ['J', '→', 'Y / N'], action: '导航至直升机 / 水上飞机，靠近按 E 登机' },
  { keys: ['W S', 'A D', '空格 / Shift'], action: '飞行 · 前后 / 转向 / 上升与下降' },
  { keys: ['C / R', 'J / E'], action: '飞行 · 视角 / 穿环挑战 / 返航 / 停稳下机' },
  { keys: ['J', '→', 'B / L'], action: '导航至快艇码头 / 追踪《末班船》' },
  { keys: ['J', '→', 'X / C'], action: '摄影委托 / 明信片册' },
  { keys: ['K'], action: '相机 · 1–3 人像 / 4 风景或露台航拍 / 空格下载' },
  { keys: ['X'], action: '到达委托地点后，在风景模式拍摄并收录，R 重新对准' },
  { keys: ['G'], action: '向路人招手 · 对方回应后靠近按 E 聊天、问路或共舞' },
  { keys: ['H'], action: '吃药治疗 (+60 生命值)' },
  { keys: ['Q'], action: '角色切换轮盘' },
  { keys: ['M'], action: '城市地图 · 可搜索店名、地址或楼上活动' },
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
  { keys: ['PgUp / PgDn', 'Home', 'Y'], action: '抬头与低头 / 回正 / 按住追踪飞机' },
];
