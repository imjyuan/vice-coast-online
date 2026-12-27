/** Text formatting shared by HUD, notifications and menus. */

export function formatCash(amount: number): string {
  const n = Math.round(Math.abs(amount));
  return `${amount < 0 ? '-' : ''}$${n.toLocaleString('en-US')}`;
}

export function formatCashDelta(delta: number): string {
  return `${delta >= 0 ? '+' : '-'}$${Math.round(Math.abs(delta)).toLocaleString('en-US')}`;
}

/** `350 m` under a kilometre, `1.2 km` above. */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters / 5) * 5} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = m.toString().padStart(2, '0');
  const ss = r.toString().padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

const REASON_LABELS: Record<string, string> = {
  hospital: '医院账单',
  bail: '保释金',
  coast_log: '末班船寻宝奖励',
  coast_pool: '六球挑战首胜',
  coast_breakfast: '莓果松饼奖励',
  coast_pace: '变速跑训练奖金',
  coast_regatta: '南岸快艇计时赛',
  coast_volley: '沙滩排球首胜',
  coast_camera: '海岸摄影稿酬',
  coast_explorer: '探访里程碑',
  coast_post: '派送报酬',
  coast_album: '明信片收藏奖励',
  coast_mail: '信件回礼',
  coast_clinic: '诊疗与药品',
  coast_transfer: '银行存取',
  coast_tea: '海滨冰茶',
  coast_coffee: '咖啡师报酬',
  coast_arcade: '街机挑战奖金',
  coast_signal: '电台调频奖金',
  coast_dance: '舞池挑战奖金',
  coast_exercise: '训练奖金',
  coast_bouquet: '花艺报酬',
  coast_repair: '修车工费',
  coast_dispatch: '电报接收奖金',
  pickup: '拾取现金',
  chopshop: '出售车辆',
  chop_shop: '出售车辆',
  robbery: '抢劫商店',
  rob_store: '抢劫商店',
  rob_ped: '抢夺钱包',
  mission: '任务奖励',
  casino: '赌场',
  chips: '赌场筹码',
  shop: '商店消费',
  gunstore: '子弹谷仓',
  ammo: '弹药补给',
  food: '餐饮消费',
  respray: '车辆喷漆',
  debug: '调试',
  test: '测试',
};

/** Turns an economy reason id into feed text; unknown ids are capitalised with underscores spaced. */
export function humaniseReason(reason: string): string {
  const known = REASON_LABELS[reason];
  if (known) return known;
  const spaced = reason.replace(/[_-]+/g, ' ').trim();
  return spaced.length === 0 ? '现金' : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const WEAPON_LABELS: Record<string, string> = {
  pistol: '手枪',
  smg: '冲锋枪',
  shotgun: '霰弹枪',
  rifle: '突击步枪',
  sniper: '狙击步枪',
  rocket: '火箭筒',
  grenade: '榴弹发射器',
  revolver: '左轮手枪',
  fists: '拳头',
};

export function weaponLabel(id: string): string {
  return WEAPON_LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}

const MARKUP_COLORS: Record<string, string> = { y: 'yellow', b: 'blue', g: 'green', r: 'red' };

/**
 * Renders GTA-style `~y~word~y~` markup into `target` as colored spans. The text is
 * inserted with `textContent`, never `innerHTML`, so objective strings are safe.
 */
export function renderMarkup(target: HTMLElement, text: string): void {
  target.replaceChildren();
  const re = /~([ybgr])~/g;
  let last = 0;
  let color: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const chunk = text.slice(last, m.index);
    if (chunk) target.appendChild(span(chunk, color));
    color = color === null ? MARKUP_COLORS[m[1]] : null;
    last = m.index + m[0].length;
  }
  const tail = text.slice(last);
  if (tail) target.appendChild(span(tail, color));
}

function span(text: string, color: string | null): Node {
  if (!color) return document.createTextNode(text);
  const s = document.createElement('span');
  s.className = `markup-${color}`;
  s.textContent = text;
  return s;
}

/** Stable hue from a name so a speaker keeps their color between lines. */
export function nameColor(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === 'lucia') return 'var(--color-accent-pink)';
  if (key === 'jason') return 'var(--color-accent-cyan)';
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 85% 68%)`;
}
