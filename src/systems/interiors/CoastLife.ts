import type { Game } from '../../core/Game';
import type { ShopSystem } from '../shops';
import type { V3 } from '../../core/entities';
import { FURNITURE } from '../../world/interiors/Apartment';
import { COMMISSIONS, nearbyPhoto } from './PhotoTour';
import { BeaconWatch } from './BeaconWatch';
import { atLight, LIGHT_ID, LIGHT_TOP } from '../../world/city/BeaconSite';
import { Billiards } from './Billiards';
import { Kitchen } from './Kitchen';
import { addressInterior, type Host, type Spot, type Visit } from '../../world/interiors/AddressInterior';
import { PRINT_NAMES, ROOM_X } from '../../world/interiors/RoomArt';
import { VENUES, type Place } from '../../world/Places';
import type { Interiors } from '../../world/interiors/Interiors';
import { landing, onTerrace } from '../../world/city/HotelDecks';
import { FOUNTAIN, LIGHT_SHOWS } from '../../world/city/TideGardens';
import { LANDING } from '../../world/city/PierWheel';
import { Viewfinder } from './Viewfinder';
import { directory, storeys } from '../../world/interiors/Floors';
import { CoastPanel, type Stop } from './CoastPanel';
import { StreetTalk } from './StreetTalk';
import { PilotLog, RESCUE_RADIO } from './PilotLog';
import { Treadmill } from './Treadmill';
import { HARBOUR_TRIP } from './Destinations';
import { Flight } from '../flight/Flight';
import { Boating } from './Boating';
import { BeachMatch } from './BeachMatch';
import { Journal, metres } from './Journal';
import type { Activity, Challenge } from './Activities';

const stories = [
  ['老码头的末班船', '以前，每到黄昏，码头铃声一响，街上的人就会放下手里的活。\n船头挂着两盏灯，一盏照航道，另一盏照回家的路。\n现在走到摩天轮东侧的栈桥小屋，仍能看到那条航道。'],
  ['海湾的另一面', '清早去西岸，背靠酒店，能看到远处的白帆一艘艘驶出港口。\n这里的旅馆一直保留着旧规矩，给远道来的客人留一间卧房。\n走过前厅的铜框拱门就是客房。'],
  ['风从沙滩来', '沿沙滩向北数，一共有六座彩色救生屋。\n值班员靠电台传递风向，靠望远镜寻找返航的帆。\n进站试试把三个频段都调准。'],
  ['一枚邮戳', '常客把四张画片寄给同一个地址，那人却从来没有回信。\n直到有一天，邮局外面多了一幅墙画，画的正是拼起来的海岸。\n公寓、画廊、冲浪社和舞厅里都能找到画片。'],
] as const;
const talk: Partial<Record<Place['venue'], string>> = {
  gallery: '我会把同一片海画上四遍。你到侧厅转转，那两张是早期的作品。',
  cafe: '闻到这股焦糖味了吗？研磨、萃取、奶泡，三次都稳住就成了。',
  clinic: '柜台可以补药。身体不舒服的话，去侧边诊疗室找空床就好。',
  hotel: '客房刚打扫完。过了旁边的拱门，衣架和床都可以用。',
  surf: '挑一块喜欢的板吧。下次游到深水区，它就会跟你一起下水。',
  post: '看看今天有什么要捎的。包裹要交到收件人店里靠门的寄件台。',
  florist: '今天的花束要按顺序插，先记住五种花材摆在哪个位置。',
  club: '唱机在台上，灯光调好以后，就到彩色地砖中间踩拍子吧。',
  records: '老唱机的开关有点松，不过台上的两只音箱状态还不错。',
  workshop: '工具都挂在红色台子上了。照工单把扳手顺序记住，别拿错。',
  station: '我们正准备收听下一班巡逻电报。记住五个按键，按顺序回复。',
  books: '窗边绿灯下的书是老船长的航海日志。翻开它，然后试试手册里的 L 键。',
  office: '桌上的沙盘记录了旧港的样子。书店的老船长日志里还有一张配套的图。',
  fashion: '外套和裙装都能试色。换好之后走到窗边，自然光下看得最准。',
  arcade: '开局有三颗球，先打碎五块砖试试。球打在挡板边上会拐得更急。',
  gym: '试试临窗靠门的那台跑步机。W 加速，S 减速，跑进绿区后就可以松手。',
};

export class CoastLife implements Host {
  readonly journal = new Journal();
  readonly finder: Viewfinder;
  readonly panel: CoastPanel;
  readonly boating: Boating;
  readonly flight: Flight;
  readonly volley: BeachMatch;
  readonly treadmill: Treadmill;
  readonly kitchen: Kitchen;
  readonly billiards: Billiards;
  readonly watch: BeaconWatch;
  private tower = false;
  private readonly log: PilotLog;
  private readonly streetTalk: StreetTalk;
  visit?: Visit;
  private previous = '';
  private plateTime = 0;
  private lastActor: unknown;
  private villa = false;
  private seated = false;

  constructor(private readonly game: Game, private readonly framework: Interiors) {
    this.panel = new CoastPanel(game, this.journal);
    this.finder = new Viewfinder(game, this.journal);
    this.streetTalk = new StreetTalk(game, this.panel);
    this.log = new PilotLog(game, this.panel, this.journal);
    this.billiards = new Billiards(game,this.panel,this.journal);
    this.kitchen = new Kitchen(game, this.panel, this.journal);
    this.treadmill = new Treadmill(game, this.panel, this.journal);
    this.watch = new BeaconWatch(game,this.panel,this.journal);
    this.flight = new Flight(game, this.journal);
    this.boating = new Boating(game, this.panel, this.journal);
    this.volley = new BeachMatch(game, this.panel, this.journal);
  }

  get places(): readonly Place[] { return this.game.world.city.places; }

  init(): void {
    this.boating.init();
    this.flight.init();
    this.volley.init();
    for (const p of this.places) {
      if (!p.interiorId || p.venue === 'original') continue;
      this.framework.register(addressInterior(p, this));
      for (const floor of directory(p)) this.framework.register(addressInterior(p, this, floor));
    }
    this.game.events.on('interior:entered', ({ id }) => {
      this.flight.close();
      this.boating.close();
      this.volley.close();
      this.streetTalk.clear();
      const place = this.framework.landmarkFor(id);
      if (place) this.stamp(place);
      if (this.visit?.floor) {
        const nav = this.game.navigation;
        const target = nav?.floorTarget;
        if (target && target.address === place?.id && target.stop === this.visit.floor.number + 'F') nav?.setWaypoint(null);
        this.journal.floors.add(id);
        this.plateTime = 0;
      }
    });
    this.game.events.on('interior:exited', () => { this.finder.close(); this.stand(); this.panel.close(); this.plateTime = 0; });
  }

  enter(visit: Visit): void { this.visit = visit; }
  leave(): void {
    this.billiards.close();
    this.kitchen.close();
    this.treadmill.close();
    this.finder.close();
    this.stand();
    this.visit = undefined;
    this.panel.close();
  }
  chestOpen(): boolean { return this.journal.log === 4; }
  lighting(id: string): boolean { return !this.journal.lightsOff.has(id); }

  private stamp(place: Place): void {
    const b = this.journal;
    this.plateTime = 5;
    this.previous = place.name + (storeys(place) > 1 ? '    ·    I  电梯' : '') + '    ·    J  漫游手册';
    if (b.visited.has(place.id)) return;
    b.visited.add(place.id);
    const n = b.visited.size;
    if ([5, 10, 25, 50, 100, this.places.length].includes(n)) {
      const cash = n === this.places.length ? 5000 : n * 10;
      this.game.economy?.add(cash, 'coast_explorer');
      this.note('探访 ' + n + ' 处地点，获得 $' + cash, 'money');
    }
  }

  private note(text: string, kind: 'money' | 'info' | 'warning' = 'info'): void {
    this.game.events.emit('notification', { text, kind });
  }

  private find(id: string) { return this.places.find(p => p.id === id); }

  private deliveryMarker(): void {
    const nav = this.game.navigation;
    nav?.removeBlip('coast-parcel');
    const id = this.journal.delivery?.to;
    const target = id && this.find(id);
    if (target) nav?.addBlip({ id: 'coast-parcel', position: target.door, label: '派送 · ' + target.name, kind: 'objective' });
  }

  private post(place: Place): void {
    const b = this.journal;
    if (b.delivery) {
      const target = this.find(b.delivery.to);
      if (target && target.id !== place.id) {
        this.panel.choose('派送途中', b.delivery.item + '  →  ' + target.name + '   /   $' + b.delivery.fee,
          ['重新导航到收件店铺', '退回包裹，取消本单'], choice => {
            if (!choice) this.panel.route(target);
            else {
              b.delivery = null;
              this.deliveryMarker();
              const way = this.game.navigation?.waypoint;
              if (way && metres(way, target.door) < 1) this.game.navigation?.setWaypoint(null);
              this.note('包裹已退回寄件人');
            }
          });
        return;
      }
      if (!target) { b.delivery = null; this.deliveryMarker(); return; }
      const { from, fee } = b.delivery;
      b.delivery = null;
      b.delivered++;
      b.firstToday('post:' + from, this.game.time.day);
      this.deliveryMarker();
      this.game.economy?.add(fee, 'coast_post');
      this.game.audio.play('pickup.cash');
      this.note('已签收 · 派送报酬 $' + fee, 'money');
      this.game.save.save();
      return;
    }
    const offer = b.offer(place, this.places, this.game.time.day);
    const target = offer && this.find(offer.to);
    if (!offer || !target) { this.note('今天这里的包裹已寄完，换一家店看看'); return; }
    this.panel.choose('代收寄   /   ' + place.name, '把' + offer.item + '送到「' + target.name + '」的代收寄台。\n' +
      target.address + '    ·    ' + Math.round(metres(place.door, target.door)) + ' 米    ·    报酬 $' + offer.fee, ['接单并开始导航', '稍后再来'], choice => {
        if (choice) return;
        b.delivery = offer;
        this.deliveryMarker();
        this.panel.route(target);
        this.game.save.save();
      });
  }

  private challenge(kind: Challenge, place: Place): void {
    const day = this.game.time.day;
    if (kind === 'dance') this.game.player.entity.dancing = 8;
    this.panel.challenge(kind, place.seed ^ day * 213789, (result: Activity) => {
      const score = result.score;
      if (kind === 'arcade') this.journal.best = Math.max(this.journal.best, score);
      if (!result.passed) {
        this.panel.note(result.title, '本次得分 ' + score + '  ·  再试一次吧。\n' + result.instruction);
        return;
      }
      const first = this.journal.firstToday(kind + ':' + place.id, day);
      const fee = kind === 'arcade' ? 10 + score * 3 : kind === 'repair' ? 85 : 42;
      if (first) this.game.economy?.add(fee, 'coast_' + kind);
      if (kind === 'exercise' || kind === 'dispatch') this.game.player.addArmor(18);
      if (kind === 'coffee' || kind === 'dance') this.game.player.heal(30);
      this.game.audio.play('ui.select');
      const rescued = kind === 'signal' && this.log.radio(place);
      this.panel.note(result.title, '挑战完成    ·    得分  ' + score +
        (first ? '    ·    收入  $' + fee : '    ·    今日奖励已领取') +
        (rescued ? '\n七频道收到留言，“我的船票在栈桥小屋的铜锁箱里。”\n在手册里按 L 追踪航海日志。' : '') +
        (kind === 'exercise' || kind === 'dispatch' ? '\n获得 18 点护甲' : kind === 'coffee' || kind === 'dance' ? '\n恢复 30 点生命' : ''));
    });
  }

  private elevator(visit: Visit) {
    const { place, floor } = visit;
    const list = directory(place);
    if (!list.length) return;
    const stops: Stop[] = [
      { number:'1F', label:place.venue === 'hotel' ? '酒店大堂' : '一层 · ' + VENUES[place.venue], visited:true, current:!floor },
      ...list.map(r => ({ number:r.number + 'F', label:r.name, visited:this.journal.floors.has(r.id), current:r.id === floor?.id })),
    ];
    if (place.roof) stops.push({ number:'RF', label:'观景露台', visited:false });
    stops.push({ number:'G', label:'回到街道', visited:false });
    const target = this.game.navigation?.floorTarget;
    this.panel.elevator(place.name + ' · 电梯', stops, index => {
      if (this.visit !== visit || stops[index].current) return;
      this.game.audio.play('ui.select');
      if (index === 0) void this.framework.enter(place.id);
      else if (list[index-1]) void this.framework.enter(list[index-1].id);
      else if (place.roof && stops[index].number === 'RF') void this.framework.exit(landing(place.roof).arrival);
      else void this.framework.exit();
    }, target?.address === place.id ? target.stop : undefined);
  }

  private use(visit: Visit, spot: Spot): void {
    const { game, journal: b, panel } = this;
    const place = visit.place;
    const key = visit.floor?.id ?? place.id;
    const actor = game.player.entity;
    switch (spot.action) {
      case 'coffee': case 'signal': case 'exercise': case 'arcade':
      case 'dispatch': case 'repair': case 'bouquet': case 'dance':
        this.challenge(spot.action, place);
        break;
      case 'floors': this.elevator(visit); break;
      case 'cue': this.billiards.offer(spot); break;
      case 'feed': visit.feature?.feed?.(); game.audio.play('ui.select'); break;
      case 'projector': visit.feature?.project?.(); game.audio.play('ui.select'); break;
      case 'package': this.post(place); break;
      case 'cook': this.kitchen.offer(spot); break;
      case 'groom':
        game.player.heal(12);
        actor.stamina = 1;
        actor.greeting = 1.69;
        this.note('洗掉了海盐和细沙，体力已恢复');
        break;
      case 'tap':
        visit.home?.tap();
        game.audio.play('ui.select');
        break;
      case 'furniture': {
        const current = b.home(place);
        panel.choose('客厅陈设', '挑选一套沙发和茶几。布置只保留在这间公寓。', FURNITURE.map((name, i) =>
          name + (current.set === i ? '    ·    正在使用' : '')), i => {
          if (!FURNITURE[i] || visit !== this.visit) return;
          current.set = i;
          visit.home?.decorate(i);
          game.audio.play('ui.select');
          this.note('客厅已换成「' + FURNITURE[i] + '」');
        });
        break;
      }
      case 'framing': {
        const home = b.home(place);
        const choices = COMMISSIONS.filter(c => b.photos.has(c.id));
        const labels = ['原有海岸画作', ...choices.map(c => c.title)];
        panel.choose('客厅相框', choices.length ? '从已冲洗的底片里选一张，摆在收音机上方。'
          : '在漫游手册按 X 查看摄影委托，拍到的照片可带回家展示。', labels, index => {
          if (this.visit !== visit) return;
          home.photo = choices[index - 1]?.id;
          visit.home?.hang(home.photo ? b.photos.get(home.photo) : undefined);
          this.note('已挂上「' + labels[index] + '」');
          game.audio.play('ui.select');
        });
        break;
      }
      case 'treadmill': this.treadmill.offer(spot); break;
      case 'mail': this.mailbox(place.door); break;
      case 'ledger': case 'survey': case 'locker': this.log.inspect(spot.action); break;
      case 'talk':
        visit.talking = 8;
        if (visit.floor) {
          panel.choose(visit.floor.name, '按 I 可以选层，带勾的是你已去过的楼层。还想去哪儿逛逛？',
            ['乘电梯', '打听附近的去处', '留在这里'], i => {
              if (i === 0) this.elevator(visit);
              if (i === 1) this.recommend(place);
            });
          break;
        }
        if (place.venue === 'marina') {
          panel.choose('南岸游艇会', '跨过会所对面的沙滩，穿过帆船拱门就到码头了。\n左侧登大船休息，右侧的快艇可以绕岛或计时。', ['标记快艇泊位', '附近还有什么好去处？', '下次再来'], i => {
            if (i === 0) panel.route(HARBOUR_TRIP);
            else if (i === 1) this.recommend(place);
          });
          break;
        }
        panel.choose(place.name, talk[place.venue] ?? '沿着街边的黄铜门牌走，每一扇门后都有不同的故事。',
          ['附近还有什么好去处？', '谢谢，下次见'], i => { if (!i) this.recommend(place); });
        break;
      case 'lift': {
        if (!place.roof) { this.recommend(place); break; }
        const { arrival } = landing(place.roof);
        panel.choose(place.name + ' · 电梯', '露台在海拔 ' + Math.round(arrival.y) + ' 米。观景镜朝向' +
          (place.roof.sign > 0 ? '白沙滩' : '落日湾') + '，回到黄铜电梯前可返回大堂。', ['上楼看海', '打听附近的去处', '留在大堂'], n => {
          if (n === 1) this.recommend(place);
          if (n === 0) void this.framework.exit(arrival);
        });
        break;
      }
      case 'radio':
        visit.lights = !visit.lights;
        game.audio.radio(visit.lights);
        this.note(visit.lights ? '唱机与灯光已开启' : '唱机与灯光已关闭');
        break;
      case 'seat': this.sit(spot); break;
      case 'rest':
        actor.stamina = 1;
        game.player.heal(100);
        game.time.addHours(3);
        this.note(game.save.save() ? '休息了 3 小时，已补满体力并保存进度' : '休息了 3 小时，保存失败');
        break;
      case 'light':
        visit.lights = !visit.lights;
        if (visit.lights) b.lightsOff.delete(key);
        else b.lightsOff.add(key);
        game.audio.play('ui.select');
        break;
      case 'print':
        if (!b.prints.has(spot.index)) {
          b.prints.add(spot.index);
          game.audio.play('ui.select');
          if (b.prints.size === 4) {
            game.economy?.add(400, 'coast_album');
            this.note('集齐海风明信片 · 获得 $400', 'money');
          } else this.note('已盖章 · 《' + PRINT_NAMES[spot.index] + '》   ' + b.prints.size + '/4');
        }
        panel.album(spot.index);
        break;
      case 'inspect': panel.album(); break;
      case 'tea':
        game.player.heal(22);
        actor.stamina = 1;
        this.note('烤面包和热茶 · 已恢复体力');
        break;
      case 'medkit': game.player.buyMedkit(); break;
      case 'healing':
        if (game.player.health >= 100) this.note('体检正常，无需付费');
        else if (game.economy?.trySpend(25, 'coast_clinic')) {
          game.player.heal(100);
          game.audio.play('pickup.health');
          this.note('治疗完成 · 已恢复全部生命');
        } else this.note('治疗需要 $25', 'warning');
        break;
      case 'read': {
        const story = stories[b.letters++ % stories.length];
        panel.note(story[0], story[1]);
        break;
      }
      case 'wardrobe':
        this.wardrobe(Math.atan2(spot.x - spot.ax, spot.z - spot.az));
        break;
      case 'surf':
        panel.choose('长板租借', '进入深水区后自动使用，随时可到冲浪社归还。', ['薄荷绿', '珊瑚橘', '日光黄', '归还长板'], i => {
          b.board = i === 3 ? -1 : i;
          this.note(i === 3 ? '已归还长板' : '已带上冲浪板，下水后划行速度提高');
        });
        break;
      case 'chart': panel.guide(7); break;
    }
  }

  wardrobe(heading: number): void {
    const { game } = this;
    const outfits = ['原色', '薄荷海盐', '珊瑚晚霞', '午夜海蓝'];
    if (this.chestOpen()) outfits.push('鸢尾暮金  ·  末班船');
    this.panel.choose('海滨衣橱', '选择一套衣料配色，随进度保存。', outfits, i => {
      this.journal.outfits[game.state.activeCharacter] = i;
      game.player.entity.rig.actor.dress(i);
      game.player.entity.heading = heading;
      game.camera.setOrbit(heading + .12, .075);
      game.camera.snap();
      this.note('衣橱已更新，按 K 拍照');
    });
  }

  private mailbox(pos: V3): void {
    const b = this.journal;
    const day = this.game.time.day;
    const ready = [...b.mailed].filter(([i, sent]) => sent < day && !b.replies.has(i));
    const post = this.places.filter(p => p.venue === 'post').sort((a, c) => metres(a.door, pos) - metres(c.door, pos))[0];
    this.panel.choose('海湾邮筒', '寄过的明信片会在次日收到回信，可以在任意红色邮筒领取。',
      [b.delivery ? '查看包裹去向' : '从附近邮局接派送单', '寄一张明信片', '查看回信（' + ready.length + ' 封新信）', '翻开明信片册'], choice => {
        if (!choice) {
          if (post) this.post(post);
        } else if (choice === 1) {
          const cards = [...b.prints].filter(i => !b.mailed.has(i));
          if (!cards.length) {
            this.panel.note('明信片', b.prints.size === 4 ? '四张明信片都寄出了。' : '去公寓、画廊或救生站看看墙上的画。\n在画框前按 E 盖章，带着画片来寄信。');
            return;
          }
          this.panel.choose('寄明信片', '邮资已付，寄出后仍然可以在手册里查看。', cards.map(i => PRINT_NAMES[i]), k => {
            if (!b.postCard(cards[k], day)) return;
            this.game.audio.play('ui.select');
            this.note('已寄出《' + PRINT_NAMES[cards[k]] + '》，明天再来看看吧');
            this.game.save.save();
          });
        } else if (choice === 2) {
          const ids = [...b.mailed].filter(([, d]) => d < day).map(([i]) => i);
          if (!ids.length) {
            this.panel.note('信箱空空的', b.mailed.size ? '信还在路上。明天再来看看。' : '先给海岸的朋友寄一张明信片吧。');
            return;
          }
          this.panel.choose('来自海湾的回信', '第一次读信时可收下随信寄来的谢礼。', ids.map(i =>
            (b.replies.has(i) ? '已读    ' : '未读    ') + PRINT_NAMES[i]), k => {
            const i = ids[k];
            const reply = [
              '你拍的这片椰林还在。傍晚从海洋大道走过去，\n第二张长椅总能晒到最后一点太阳。\n下回我来占座，你带两杯冰茶。',
              '我认出了照片里那间酒店。亮灯的那扇窗户\n正好对着旧码头，今天换了条蓝色的窗帘。\n我给你留了一把钥匙。',
              '那块长板已经补好了。清早涨潮的时候来冲浪社，\n我们沿着六座救生屋一路划到白沙滩的尽头。',
              '你寄来的摩天轮，我贴在了唱片架旁边。\n昨晚轮子转到最高处时，我看到整个城市亮灯了。\n到栈桥北侧的闸口就能坐上去。',
            ];
            if (b.collectReply(i, day)) {
              this.game.economy?.add(60, 'coast_mail');
              this.note('收到回信和 $60 谢礼', 'money');
              this.game.save.save();
            }
            this.panel.note('回信  /  ' + PRINT_NAMES[i], reply[i]);
          });
        } else this.panel.album();
      });
  }

  /** Evaluated after doors and existing shop prompts. Each target comes from
   * the exact transforms of its rendered model, including relocated props. */
  street(pos: V3, prompt: (text: string | null) => void): boolean {
    const game = this.game, input = game.input;
    if (this.flight.offer(pos, prompt)) return true;
    if (this.watch.offer(pos,prompt)) return true;
    if (pos.x > 946 && this.boating.offer(pos, prompt, (p, yaw) => this.sitAt(p, yaw, .146))) return true;
    if (this.volley.offer(pos, prompt)) return true;
    if (Math.abs(pos.y - LANDING.y) < .75 && metres(pos, LANDING) < 2.68) {
      prompt('乘坐日落摩天轮');
      if (input.wasPressed('KeyE')) {
        input.consume('KeyE');
        this.finder.ride();
        prompt(null);
      }
      return true;
    }
    if (pos.y > 8) {
      const hotel = this.places.find(p => onTerrace(pos,p));
      if (!hotel?.roof) return false;
      if (metres(pos, landing(hotel.roof).call) < 1.876) {
        prompt('搭乘电梯回到' + hotel.name + '大堂');
        if (input.wasPressed('KeyE')) {
          input.consume('KeyE');
          prompt(null);
          void this.framework.enter(hotel.id);
        }
        return true;
      }
    } else if (Math.abs(pos.y) > 1.31) return false;
    if (metres(pos, FOUNTAIN) < 5.93) {
      prompt('点亮珍珠喷泉');
      if (input.wasPressed('KeyE')) {
        input.consume('KeyE');
        this.panel.choose('潮汐花园', '挑选一场 24 秒的水舞。按 K 可以拍下喷泉与花园。', LIGHT_SHOWS, n => {
          game.world.city.gardens.play(n, game.time.elapsed);
          this.note(LIGHT_SHOWS[n] + ' · 喷泉表演开始');
          game.audio.play('pickup.health');
        });
        prompt(null);
      }
      return true;
    }
    const props = game.world.city.props;
    for (const kind of ['scope', 'mail', 'bench', 'cafeSet', 'cabana'] as const) {
      const radius = kind === 'cabana' ? 2.43 : kind === 'cafeSet' ? 1.87 : kind === 'bench' ? 1.58 : 1.69;
      for (const p of props.locations(kind)) {
        if (Math.abs(p.y - pos.y) > 1.311) continue;
        const dx = pos.x - p.x, dz = pos.z - p.z;
        if (Math.abs(dx) > radius || dx * dx + dz * dz > radius * radius) continue;
        const label = { bench: '在长椅坐下', scope: '用望远镜看海', mail: '查看海湾邮筒', cafeSet: '喝一杯冰茶 · $4', cabana: '在凉亭休息到黄昏' };
        prompt(label[kind]);
        if (input.wasPressed('KeyE')) {
          input.consume('KeyE');
          if (kind === 'bench') this.sitAt({ ...p, y: p.y - .064 }, p.rotY, .049);
          else if (kind === 'scope') this.finder.scope(p);
          else if (kind === 'mail') this.mailbox(pos);
          else if (kind === 'cafeSet') {
            if (game.economy?.trySpend(4, 'coast_tea')) {
              game.player.heal(16);
              game.player.entity.stamina = 1;
              this.note('冰茶已送到，恢复 16 点生命与体力');
              game.audio.play('pickup.health');
            } else this.note('冰茶需要 $4', 'warning');
          } else {
            this.panel.choose('海风凉亭', '等到下一次日落前后，休息并补满体力。', ['休息到 18 点', '再逛逛'], n => {
              if (n) return;
              game.time.addHours((18 - game.time.hour + 24) % 24 || 24);
              game.player.entity.stamina = 1;
              this.note('日落时分，去栈桥坐一趟摩天轮吧');
            });
          }
          prompt(null);
        }
        return true;
      }
    }
    return !this.villa && this.streetTalk.offer(pos, prompt);
  }

  private teller(): void {
    const cash = this.game.economy;
    if (!cash) return;
    const b = this.journal;
    this.panel.choose('海湾自助银行', '现金  $' + cash.cash + '       存款  $' + b.savings, ['存入 $100', '存入全部现金', '取出 $100', '取出全部存款'], n => {
      const amount = [100, cash.cash, -100, -b.savings][n];
      const ok = b.transfer(amount, x => cash.trySpend(x, 'coast_transfer'), x => cash.add(x, 'coast_transfer'));
      if (!ok) { this.note(n < 2 ? '可用现金不足或存款已满' : '可用存款不足', 'warning'); return; }
      this.note((n < 2 ? '已存入' : '已取出') + ' $' + Math.abs(amount) + ' · 存款余额 $' + b.savings);
      this.game.save.save();
    });
  }

  /** Existing story addresses keep their higher-priority clerk/mission
   * interactions and supply additional leisure spots in room coordinates. */
  private facility(pos: V3, prompt: (text: string | null) => void): boolean {
    const id = this.framework.current;
    if (!id) return false;
    const map = this.framework.floorMap;
    if (!map?.facilities?.length || this.game.shops?.isStoreClosed(id)) return false;
    const p = this.find(id);
    if (!p) return false;
    const ox = this.framework.origin.x + map.ox, oz = this.framework.origin.z + map.oz;
    const x = pos.x - ox, z = pos.z - oz;
    let nearest: typeof map.facilities[number] | undefined, d = 1.35 ** 2;
    for (const spot of map.facilities) {
      const dist = (spot.x - x) ** 2 + (spot.z - z) ** 2;
      if (dist < d) { nearest = spot; d = dist; }
    }
    if (!nearest) return false;
    prompt(nearest.label);
    if (!this.game.input.wasPressed('KeyE')) return true;
    this.game.input.consume('KeyE');
    switch (nearest.action) {
      case 'wardrobe': this.wardrobe(0); break;
      case 'bank': this.teller(); break;
      case 'seat':
        if (nearest.seat) this.sitAt({ x: ox + nearest.seat.x, z: oz + nearest.seat.z, y: this.framework.origin.y },
          nearest.seat.heading, .207);
        break;
      case 'coffee': case 'arcade': case 'dispatch': this.challenge(nearest.action, p); break;
      case 'inspect': this.panel.album(); break;
      case 'read': {
        const story = stories[this.journal.letters++ % stories.length];
        this.panel.note(story[0], story[1]);
        break;
      }
      case 'tea':
        this.game.player.heal(25);
        this.game.player.entity.stamina = 1;
        this.note('煮好了早餐和咖啡，已恢复体力');
        break;
    }
    prompt(null);
    return true;
  }

  private recommend(place: Place): void {
    const sorted = this.places.filter(p => p.id !== place.id && !this.journal.visited.has(p.id));
    sorted.sort((a, b) => metres(a.door, place.door) - metres(b.door, place.door));
    const choices = sorted.slice(0, 3);
    if (!choices.length) { this.note('你已经走遍海岸的每一处地址'); return; }
    this.panel.choose('街坊推荐', '还没去过这些地方？选一个，我给你指路。', choices.map(p =>
      p.name + '    ·    ' + Math.round(metres(p.door, place.door)) + ' 米'), i => this.panel.route(choices[i]));
  }

  private sit(s: Spot): void {
    const o = this.framework.origin;
    this.sitAt({ x: o.x + ROOM_X + s.ax, y: o.y, z: o.z + s.az }, s.index, .209);
  }

  sitAt(at: V3, heading: number, offset: number): void {
    this.seated = true;
    this.game.input.pushBlocker('coast-seat');
    this.game.player.entity.chair = { x: at.x + Math.sin(heading) * offset, y: at.y,
      z: at.z + Math.cos(heading) * offset, heading };
    this.game.camera.setOrbit(heading + .55, .115);
    this.game.camera.snap();
  }

  private stand(): void {
    this.game.input.popBlocker('coast-seat');
    if (this.seated) {
      this.game.player.entity.chair = null;
      this.seated = false;
      this.game.camera.setOrbit(this.game.player.entity.heading + Math.PI, .127);
      this.game.camera.snap();
    }
  }

  /** Return true when a room action or an overlay owns input this frame. */
  update(dt: number, pos: V3, prompt: (label: string | null) => void): boolean {
    const { game, visit, journal: b, panel } = this;
    const input = game.input;
    const actor = game.player.entity.rig.actor;
    if (actor !== this.lastActor) {
      this.lastActor = actor;
      actor.dress(b.outfits[game.state.activeCharacter]);
    }
    const airborne = this.flight.active;
    this.flight.update(dt);
    if (airborne) {
      prompt(null);
      panel.strip('');
      return true;
    }
    if (this.watch.active) {
      prompt(null);
      panel.strip('');
      this.watch.update(dt);
      return true;
    }
    if (this.boating.active) {
      prompt(null);
      panel.strip('');
      this.boating.update(dt);
      return true;
    }
    this.boating.idle(game.time.elapsed);
    if (this.billiards.run) {
      prompt(null);
      panel.strip('');
      this.billiards.update(dt);
      return true;
    }
    if (this.kitchen.active) {
      prompt(null);
      panel.strip('');
      this.kitchen.update(dt);
      return true;
    }
    if (this.treadmill.active) {
      prompt(null);
      panel.strip('');
      this.treadmill.update(dt);
      return true;
    }
    if (this.volley.active) {
      prompt(null);
      panel.strip('');
      this.volley.update(dt);
      return true;
    }
    if (!game.player.isAlive || this.framework.transitioning) {
      this.finder.close();
      panel.close();
      this.stand();
      panel.strip('');
      prompt(null);
      return true;
    }
    const villa = !game.state.interior && Math.abs(pos.x - 834) < 9.65 && Math.abs(pos.z - 50) < 8.63 && pos.y < 8.2;
    if (villa && !this.villa) this.stamp(this.find('ocean_villa')!);
    this.villa = villa;
    const light = atLight(pos, pos.y >= LIGHT_TOP-.63 ? 5.98 : 4.57);
    if (light && !this.tower) this.stamp(this.find(LIGHT_ID)!);
    this.tower = light;
    this.plateTime -= dt;
    let header = this.plateTime > 0 ? this.previous : '';
    if (light) {
      header = pos.y > LIGHT_TOP-.51 ? '北岬灯塔   ·   南侧值班台    /    K 拍照'
        : pos.y < 1.86 ? '北岬灯塔   ·   左侧楼梯    /    正前方升降机'
        : '北岬灯塔   ·   螺旋梯    /    距观景台 ' + Math.max(1, Math.ceil(LIGHT_TOP-pos.y)) + ' 米';
    }
    if (b.delivery && !light) {
      const dest = this.find(b.delivery.to);
      if (dest) header = '派送  /  ' + dest.name + (this.framework.current === dest.id ? '   ·   门边代收寄台'
        : '   ·   ' + Math.round(metres(this.framework.streetExit() ?? pos, dest.door)) + ' 米   ·   J 手册');
    }
    if (visit && !header) {
      const floor = visit.floor;
      const name = floor ? floor.number + 'F  ' + floor.name : VENUES[visit.place.venue];
      header = visit.place.name + '    ·    ' + name + (storeys(visit.place) > 1 ? '    /    I 电梯' : '') + '    /    J 手册';
    }
    if (!header && !game.state.interior && pos.y > 8) {
      const rooftop = this.places.find(p => onTerrace(pos,p));
      if (rooftop) header = rooftop.name + ' · 观景露台    /    K 拍照    ·    黄铜电梯返回大堂';
    }
    if (!header && !game.state.interior && pos.y < 4 && !this.finder.active) {
      const site = nearbyPhoto(pos,this.places);
      if (site) header = '摄影点   ·   ' + site.title + '   /   K 打开相机    4 取景';
    }
    const target = game.navigation?.floorTarget;
    if (target) {
      const goal = target.stop + '  ' + target.name;
      if (visit?.place.id === target.address) {
        header = visit.place.name + '   ·   按 I 乘电梯前往 ' + goal;
      } else if (!game.state.interior) {
        const address = this.find(target.address);
        if (address && target.stop === 'RF' && onTerrace(pos, address)) game.navigation?.setWaypoint(null);
        else if (address && metres(address.door, pos) < 16) header = address.name + '    ·    进门按 I 前往 ' + goal;
      }
    }
    if (!header && !game.state.interior && pos.y < 3.2 && pos.x > 883 && pos.x < 972 && Math.abs(pos.z + 238) < 16) {
      header = '北湾空港    /    H 停机坪 · 直升机      栈桥尽头 · 水上飞机';
    }
    if (game.state.interior === 'gunstore') {
      header = game.systems.get<ShopSystem>('shops')?.activeStore()?.interior.armory?.guide || header;
    }
    panel.strip(header);
    if (panel.active) {
      prompt(null);
      panel.update(game.time.realDt);
      return true;
    }
    if (this.finder.active) {
      prompt(null);
      this.finder.update();
      return true;
    }
    if (input.wasPressed('KeyK') && (!input.isBlocked || this.seated) && !game.ui?.isModal && !game.player.isMounted
      && game.camera.mode === 'thirdPerson' && !game.player.entity.swimming) {
      this.finder.photo();
      prompt(null);
      return true;
    }
    if (this.seated) {
      prompt('起身');
      game.player.heal(dt * 4);
      if (input.wasPressed('KeyE') || input.wasPressed('Space') || input.wasPressed('KeyW')) this.stand();
      return true;
    }
    if (input.isBlocked || game.ui?.isModal || game.player.isMounted) { prompt(null); return true; }
    if (input.wasPressed('KeyG')) {
      game.player.entity.greeting = 2.09;
      if (visit) visit.talking = 2.75;
      else if (!game.state.interior) this.streetTalk.greet(pos);
    }
    if (input.wasPressed('KeyJ')) {
      prompt(null);
      panel.guide();
      return true;
    }
    if (!visit) return this.facility(pos, prompt);
    if (input.wasPressed('KeyI') && storeys(visit.place) > 1) {
      input.consume('KeyI');
      prompt(null);
      this.elevator(visit);
      return true;
    }
    const localX = pos.x - this.framework.origin.x - ROOM_X;
    const localZ = pos.z - this.framework.origin.z;
    const spot = visit.nearest(localX, localZ);
    if (!spot) return false;
    let label = spot.label;
    if (spot.action === 'signal' && b.log === 2 && visit.place.id === RESCUE_RADIO) label = '末班船 · 接通值班电台';
    if (spot.action === 'locker' && this.chestOpen()) label = '再次阅读旧船票上的话';
    if (spot.action === 'tap' && visit.home?.running()) label = '关闭浴缸龙头';
    if (spot.action === 'medkit') label = '购买药品 · $150';
    if (spot.action === 'print' && b.prints.has(spot.index)) label = '查看已收集的明信片';
    if (spot.action === 'package' && b.delivery) label = b.delivery.to === visit.place.id ? '交付包裹 · $' + b.delivery.fee : '查看当前派送';
    prompt(label);
    if (input.wasPressed('KeyE')) {
      input.consume('KeyE');
      this.use(visit, spot);
      if (panel.active) prompt(null);
    }
    return true;
  }

  restore(data: unknown): void {
    this.watch.close();
    this.tower=false;
    this.billiards.close();
    this.kitchen.close();
    this.treadmill.close();
    this.boating.close();
    this.flight.reset();
    this.volley.close();
    this.finder.close();
    this.stand();
    this.panel.close();
    this.streetTalk.clear();
    this.journal.restore(data, this.places);
    this.lastActor = undefined;
    this.deliveryMarker();
  }

  dispose(): void {
    this.watch.dispose();
    this.flight.dispose();
    this.boating.dispose();
    this.billiards.dispose();
    this.kitchen.dispose();
    this.treadmill.dispose();
    this.volley.dispose();
    this.streetTalk.clear();
    this.finder.dispose();
    this.stand();
    this.panel.dispose();
    this.game.navigation?.removeBlip('coast-parcel');
  }
}
