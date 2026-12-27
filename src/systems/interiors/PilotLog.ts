import type { Game } from '../../core/Game';
import type { V3 } from '../../core/entities';
import type { Place } from '../../world/Places';
import type { CoastPanel } from './CoastPanel';
import { Journal, metres } from './Journal';

type Clue = 'ledger' | 'survey' | 'signal' | 'locker';
const chain: readonly Clue[] = ['ledger', 'survey', 'signal', 'locker'];
const steps = [
  ['失踪的航海日志', '过去的渡船船长留下了一份日志。书店里那盏绿灯下，\n摊开的书还停在最后一页。'],
  ['绿灯下的地图', '“从沙盘上数一数并排伸向大海的短栈桥，这是第一位。\n最中间的桥下，藏着一封信。”  去事务所看看。'],
  ['沙盘里的纸条', '三座栈桥，第一位是 3。纸条上写着“找白沙滩第 4 号\n救生站，站号就是第二位。把值班电台调准。”'],
  ['远方的呼号', '三座栈桥、四号站、七频道。船长说，最后一班船的\n票根藏在摩天轮东边那间栈桥小屋的铜锁箱里。'],
  ['末班船已靠岸', '船票的背面写着“谢谢你替我把灯留到最后。”\n衣橱已解锁限定配色「鸢尾暮金」。'],
] as const;
export const RESCUE_RADIO = 'rescue_25';

export function nextStop(places: readonly Place[], from: V3, stage: number): Place | undefined {
  const needed = ['books', 'office', 'rescue', 'pier'][stage];
  if (!needed) return;
  const valid = places.filter(p => p.venue === needed && (stage !== 2 || p.id === RESCUE_RADIO));
  return valid.sort((a, b) => metres(from, a.door) - metres(from, b.door))[0];
}

/** The log may be read from any bookshop, the scale model from any practice.
 * The numbered lifeguard station and the pier, however, have a single identity. */
export function openLog(game: Game, panel: CoastPanel, book: Journal): void {
  const from = game.interiors?.framework.streetExit() ?? game.player.position;
  const target = nextStop(game.world.city.places, from, book.log);
  const [title, note] = steps[book.log];
  if (!target) { panel.note(title, note); return; }
  panel.choose('末班船  ·  ' + title, note, ['标记 ' + target.name, '先自己找找'], i => {
    if (i === 0) panel.route(target);
  });
}

export class PilotLog {
  constructor(private readonly game: Game, private readonly panel: CoastPanel, private readonly book: Journal) {}

  private reveal(expected: Clue): boolean {
    if (chain[this.book.log] !== expected) return false;
    this.book.log++;
    this.game.audio.play('ui.select');
    return true;
  }

  private save(): void {
    if (!this.game.save.save()) this.game.ui?.notify('日志已更新，进度暂时未能写入存档', 'warning');
  }

  radio(place: Place): boolean {
    if (place.id !== RESCUE_RADIO || !this.reveal('signal')) return false;
    this.save();
    return true;
  }

  inspect(clue: Exclude<Clue, 'signal'>): void {
    const { book, panel, game } = this;
    const hint = () => openLog(game, panel, book);
    if (chain[book.log] !== clue) { hint(); return; }
    if (clue === 'ledger') {
      if (this.reveal(clue)) this.save();
      hint();
    } else if (clue === 'survey') {
      panel.choose('船长留下的机关', '按下模型里正对中间栈桥的按钮。旁边的小窗亮了。\n水面上并排伸出去的短栈桥有几座？',
        ['两座', '三座', '四座'], i => {
          if (i !== 1) { panel.note('机关没有打开', '数木色的小栈桥，别把白色的小船也算进去。'); return; }
          if (this.reveal(clue)) this.save();
          hint();
        });
    } else {
      panel.choose('旧船长的铜锁箱', '三枚铜轮对应栈桥、救生站和呼叫频道。\n在手册里按 L 能翻看线索。', ['3   7   4', '4   3   7', '3   4   7'], i => {
        if (i !== 2) { panel.note('锁簧轻轻一响', '铜轮又弹回了原位。想想线索出现的先后顺序。'); return; }
        if (!this.reveal(clue)) return;
        game.economy?.add(680, 'coast_log');
        this.save();
        panel.note('末班船已靠岸    /    +$680', steps[4][1] + '\n去裁缝店、酒店客房或家中试穿吧。');
      });
    }
  }
}
