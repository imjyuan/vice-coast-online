import type { Game } from '../../core/Game';
import type { IPed, V3 } from '../../core/entities';
import { Groups } from '../../physics/Physics';
import type { Venue } from '../../world/Places';
import type { CoastPanel } from './CoastPanel';
import { metres } from './Journal';

const locals: Record<string, [string, Venue, string]> = {
  beachgoer: ['沙滩常客', 'surf', '想试试划水吗？去冲浪社挑块板，再往海里游。'],
  tourist: ['背包客', 'gallery', '我收集了四张明信片。画廊的画框旁就有一枚印章。'],
  clubber: ['舞者', 'club', '傍晚的舞池最热闹。试试跟上地板的节奏。'],
  business: ['上班族', 'cafe', '忙里偷闲，我总去街角喝一杯。你也可以自己拉花。'],
  jogger: ['晨跑爱好者', 'gym', '这附近有家健身房，柜台旁的训练区可以练耐力。'],
  elderly: ['老街坊', 'books', '书店里那本旧札记，写的都是这里的故事。'],
  worker: ['街区工人', 'post', '我刚从邮局出来，那边正缺人跑腿呢。'],
};

export function willing(p: IPed): boolean {
  return p.isAlive && Object.hasOwn(locals, p.typeId) && !p.vehicle && !p.handsUp &&
    (p.state === 'wander' || p.state === 'idleGroup');
}

/** Briefly hold one pedestrian after a wave. An address, facility or shop
 * always gets its E prompt first. Combat, damage and despawn cancel the visit. */
export class StreetTalk {
  private readonly candidates: IPed[] = [];
  private friend?: IPed;
  private id = -1;
  constructor(private readonly game: Game, private readonly panel: CoastPanel) {}

  clear(): void {
    if (this.friend?.id === this.id) this.friend.social = undefined;
    this.friend = undefined;
  }

  greet(pos: V3): void {
    const { peds, physics, player, time } = this.game;
    this.clear();
    if (!peds || player.entity.swimming || player.entity.aiming) return;
    let nearest = 6.45;
    for (const p of peds.query(pos, nearest, this.candidates, willing)) {
      const d = metres(pos, p.position);
      if (d >= nearest || d < .28 || Math.abs(p.position.y - pos.y) > 1.38) continue;
      const from = { x: pos.x, y: pos.y + 1.32, z: pos.z };
      const dir = { x: (p.position.x - pos.x) / d, y: 0, z: (p.position.z - pos.z) / d };
      if (physics.raycast(from, dir, d, { groups: Groups.STATIC | Groups.VEHICLE })) continue;
      nearest = d;
      this.friend = p;
    }
    if (!this.friend) return;
    this.id = this.friend.id;
    this.friend.social = { motion: 'welcome', until: time.elapsed + 8.2 };
  }

  offer(pos: V3, prompt: (s: string | null) => void): boolean {
    const p = this.friend;
    if (!p) return false;
    if (p.id !== this.id || !p.social || !willing(p) || Math.abs(p.position.y - pos.y) > 1.4 || metres(pos, p.position) > 8) {
      this.clear();
      return false;
    }
    if (p.social.motion === 'dance' || metres(pos, p.position) > 3.4) return false;
    const [role, venue, tip] = locals[p.typeId];
    const { input, player, time, world } = this.game;
    prompt('和' + role + '聊聊');
    if (!input.wasPressed('KeyE')) return true;
    input.consume('KeyE');
    prompt(null);
    player.entity.heading = Math.atan2(p.position.x - pos.x, p.position.z - pos.z);
    const destination = world.city.places.filter(q => q.venue === venue).sort((a, b) => metres(pos, a.door) - metres(pos, b.door))[0];
    p.social = { motion: 'talk', until: time.elapsed + 15 };
    this.panel.choose(role, tip, ['带我去找「' + destination.name + '」', '邀请对方一起跳舞', '谢谢，再见'], n => {
      if (n === 1 && p.id === this.id && willing(p) && metres(player.position, p.position) < 4.6) {
        p.social = { motion: 'dance', until: time.elapsed + 9.4 };
        player.entity.dancing = 9.4;
        this.game.ui?.notify('两人舞步    ·    按 K 拍照留念', 'info');
      } else {
        this.clear();
        if (n === 0) this.panel.route(destination);
      }
    });
    return true;
  }
}
