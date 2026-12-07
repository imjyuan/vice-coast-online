import type { DialogueLine } from '../core/peers';

/**
 * 剧情过场与任务对话（按场景键名索引）。
 */
export const DIALOGUE = {
  m1_gate: [
    { speaker: '杰森 (Jason)', text: '两年了。这两年你状态保持得不错。' },
    { speaker: '露西娅 (Lucia)', text: '少废话，开车走吧。' },
    { speaker: '杰森 (Jason)', text: '肌肉车、满箱油、无牌照。欢迎回到莱昂尼达。' },
  ],
  m1_safehouse: [
    { speaker: '杰森 (Jason)', text: '地方不大，老城区的租金，老城区的破墙。' },
    { speaker: '露西娅 (Lucia)', text: '有扇能从里面反锁的门，这就够了。' },
    { speaker: '杰森 (Jason)', text: '先睡一觉，明天再想办法搞钱。' },
  ],
  m2_start: [
    { speaker: '杰森 (Jason)', text: '我们彻底没钱了，穷得连硬币都得数着花。' },
    { speaker: '露西娅 (Lucia)', text: '前面的海湾加油站，就一个收银台、一个店员。' },
    { speaker: '杰森 (Jason)', text: '我守门，你负责拿钱。举枪、装包、然后撤。' },
  ],
  m2_done: [
    { speaker: '杰森 (Jason)', text: '看吧，来钱就是这么快。' },
    { speaker: '露西娅 (Lucia)', text: '招来两星通缉可不算轻松钱，杰森。' },
  ],
  m3_start: [
    { speaker: '曼尼·奥乔亚', text: '我是曼尼。我把车变成现金，把麻烦变成沉默。' },
    { speaker: '曼尼·奥乔亚', text: '海滩酒店停车场有辆红色跑车，完整开回来，别带尾巴。' },
    { speaker: '露西娅 (Lucia)', text: '那车主呢？' },
    { speaker: '曼尼·奥乔亚', text: '他有保险。在罪恶海滩每个人都有保险。' },
  ],
  m3_done: [{ speaker: '曼尼·奥乔亚', text: '干得干净。想接更多活，你知道码头和拆车厂在哪。' }],
  m4_start: [
    { speaker: '曼尼·奥乔亚', text: '城区有个家伙欠我八百块，以为我忘了。' },
    { speaker: '曼尼·奥乔亚', text: '去提醒提醒他。吓唬他或者揍他都行，让他想起来还钱。' },
    { speaker: '露西娅 (Lucia)', text: '吓唬他更省事。' },
  ],
  m4_intimidated: [{ speaker: '曼尼·奥乔亚', text: '他哭着把钱交出来了。干得漂亮。' }],
  m4_killed: [{ speaker: '曼尼·奥乔亚', text: '死人虽然不交钱，但话已经传出去了。拿着酬劳。' }],
  m5_start: [
    { speaker: '雷·蒂尔曼', text: '我是雷。餐厅只是门面，真正的生意在暗处。' },
    { speaker: '雷·蒂尔曼', text: '把包裹送到沙滩俱乐部，千万别打开。' },
    { speaker: '露西娅 (Lucia)', text: '里面是什么？' },
    { speaker: '雷·蒂尔曼', text: '你不想知道的东西。' },
  ],
  m5_ambush: [
    { speaker: '露西娅 (Lucia)', text: '这可不像俱乐部的欢迎仪式！' },
    { speaker: '雷·蒂尔曼', text: '车斗里有步枪，顶住他们，然后开皮卡冲出去！' },
  ],
  m5_done: [{ speaker: '雷·蒂尔曼', text: '你还活着，在这行这就叫本事。' }],
  m6_start: [
    { speaker: '多米尼克·雷耶斯', text: '多米尼克，棕榈湾赌场经理。我知道这栋楼里每一块钱藏在哪。' },
    { speaker: '多米尼克·雷耶斯', text: '证明你在牌桌前稳得住，赢够两千块再来和我谈大买卖。' },
    { speaker: '露西娅 (Lucia)', text: '如果我输了呢？' },
    { speaker: '多米尼克·雷耶斯', text: '那你就只是个普通游客。' },
  ],
  m6_done: [{ speaker: '多米尼克·雷耶斯', text: '赢了两千，手很稳。再来找我，我看上一家珠宝行。' }],
  m7_start: [
    { speaker: '多米尼克·雷耶斯', text: '干那票大的之前，我得先看看海滩警局到底有多难缠。' },
    { speaker: '多米尼克·雷耶斯', text: '引出四星通缉，步行坚持三分钟再甩掉他们。按星级给你算钱。' },
    { speaker: '露西娅 (Lucia)', text: '你疯了吧。' },
    { speaker: '多米尼克·雷耶斯', text: '我只是做事周全。' },
  ],
  m7_done: [{ speaker: '多米尼克·雷耶斯', text: '连特警和直升机都拿你没办法。很好，准备干大票吧。' }],
  m8_start: [
    { speaker: '杰森 (Jason)', text: '海洋珠宝行。多米尼克能切断监控九十秒。' },
    { speaker: '露西娅 (Lucia)', text: '保安呢？' },
    { speaker: '杰森 (Jason)', text: '两个。抢完立刻冲向游艇码头，五星通缉也拦不住我们。' },
    { speaker: '露西娅 (Lucia)', text: '干完这票我们就金盆洗手，杰森。' },
    { speaker: '杰森 (Jason)', text: '干完这票我们就发财了。' },
  ],
  m8_end: [
    { speaker: '杰森 (Jason)', text: '两万五千美金，而且没人追到海上。' },
    { speaker: '露西娅 (Lucia)', text: '从海面上看，莱昂尼达顺眼多了。' },
    { speaker: '杰森 (Jason)', text: '一切都顺眼多了。' },
  ],
  job_chopshop: [{ speaker: '曼尼·奥乔亚', text: '清单上写着今天双倍收购的车型，开一辆来给我。' }],
  job_robbery: [{ speaker: '雷·蒂尔曼', text: '城里任何一家便利店，清空收银台、甩掉警察再回来。' }],
} satisfies Record<string, DialogueLine[]>;

export type DialogueKey = keyof typeof DIALOGUE;

export function dialogue(key: DialogueKey): DialogueLine[] {
  return DIALOGUE[key];
}
