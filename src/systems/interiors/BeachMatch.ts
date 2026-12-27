import type { Collider } from '@dimforge/rapier3d-compat';
import { CircleGeometry, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { fixture } from '../../gfx/Atelier';
import { CastActor } from '../../gfx/CastActor';
import type { CoastPanel } from './CoastPanel';
import type { Journal } from './Journal';
import { BALL_RADIUS, COURTS, type Court, SandVolley } from './SandVolley';
import './volley.css';

interface Field { place: Court; root: Group; ball: Mesh; cards: Mesh[] }

/** Both sides of the physical scoreboard carry the most recent result until
 * a new match begins here. Numerals share their Blender meshes across courts. */
function setCards(field: Field, home = 0, away = 0): void {
  for (const [i, card] of field.cards.entries()) {
    const digit = fixture('ScoreDigit' + (i === 0 ? home : away));
    if (digit) card.geometry = digit.geometry;
    card.scale.y = 1;
  }
}

/** The court is part of the normal beach scene. During a rally the existing
 * avatar and its Rapier body occupy the near side, with a camera on the baseline. */
export class BeachMatch {
  private readonly fields: Field[] = [];
  private readonly colliders: Collider[] = [];
  private readonly target = new Mesh(new RingGeometry(.63, .718, 48),
    new MeshBasicMaterial({ color: 0x08777c, side: DoubleSide, toneMapped: false }));
  private readonly shadow = new Mesh(new CircleGeometry(.155, 21),
    new MeshBasicMaterial({ color: 0x1a263d, transparent: true, depthWrite: false, opacity: .54 }));
  private readonly label = document.createElement('div');
  private readonly score = document.createElement('strong');
  private readonly line = document.createElement('span');
  private readonly help = document.createElement('p');
  private readonly start = new Vector3();
  private readonly input = { x: 0, z: 0, held: false, press: false };
  private heading = 0;
  private rival?: CastActor;
  private field?: Field;
  private match?: SandVolley;
  get active(): boolean { return !!this.match; }

  constructor(private readonly game: Game, private readonly panel: CoastPanel, private readonly journal: Journal) {
    this.label.id = 'sand-match';
    this.label.hidden = true;
    const board = document.createElement('div');
    board.append(this.score, this.line);
    this.label.append(board, this.help);
    document.body.append(this.label);
    this.target.rotation.x = this.shadow.rotation.x = -Math.PI / 2;
  }

  init(): void {
    const net = fixture('SandCourt'), ball = fixture('VolleyBall');
    if (!net || !ball) return;
    const game = this.game;
    const wood = { entity: game.world.city.entities.wood };
    for (const place of COURTS) {
      const root = new Group();
      root.name = place.name;
      root.position.copy(place);
      const court = net.clone(), piece = ball.clone();
      court.castShadow = court.receiveShadow = piece.castShadow = true;
      piece.position.set(-5.22, BALL_RADIUS, 5.13);
      root.add(court, piece);
      game.worldRoot.add(root);
      const cards: Mesh[] = [];
      const zero = fixture('ScoreDigit0');
      if (zero) for (const sign of [-1, 1]) {
        const card = zero.clone();
        card.position.set(-5.38 + sign * .244, 1.244, 5.82);
        cards.push(card);
        root.add(card);
      }
      this.fields.push({ root, place, ball: piece, cards });
      const {x,z} = place;
      // Keep the whole court open except for the real net, scoreboard and posts.
      this.colliders.push(game.physics.addStaticCuboid({ x, y: 1.14, z }, { x: 4.71, y: 1.14, z: .09 }, wood));
      this.colliders.push(game.physics.addStaticCuboid({ x: x - 5.38, y: .65, z: z + 5.82 },
        { x: .53, y: .65, z: .18 }, wood));
    }
  }

  offer(pos: V3, prompt: (label: string | null) => void): boolean {
    if (Math.abs(pos.y) > 1) return false;
    for (const field of this.fields) {
      const { place: p } = field;
      const dx = pos.x - p.x, dz = pos.z - p.z;
      if (Math.abs(dx) > 5.08 || Math.abs(dz) > 8.66) {
        if ((dx + 5.38) ** 2 + (dz - 5.82) ** 2 > 2.67 ** 2) continue;
      }
      prompt(p.name + ' · 打沙滩排球');
      if (this.game.input.wasPressed('KeyE')) {
        this.game.input.consume('KeyE');
        prompt(null);
        this.panel.choose(p.name, '跑进落点圈，按住空格垫球。击球瞬间用 A / D 选方向。\n先得 3 分获胜。每座球场每天可领一次挑战奖金。',
          ['练习赛   ·   慢球和更大接球范围', '挑战赛   ·   今日首胜 $180', '离开球场'], n => {
            if (n < 2) this.begin(field, n === 0);
          });
      }
      return true;
    }
    return false;
  }

  private begin(field: Field, friendly: boolean): void {
    const g = this.game, hero = g.player.entity;
    if (!hero.isAlive || hero.mounted || g.state.interior || this.active) return;
    this.match = new SandVolley(friendly, field.place.z + g.time.day * 13);
    this.field = field;
    setCards(field);
    this.heading = hero.heading;
    this.start.copy(hero.position);
    this.rival = new CastActor(field.place.rival);
    field.root.add(this.target, this.shadow, this.rival.root);
    g.input.pushBlocker('sand-match');
    hero.greeting = hero.dancing = 0;
    hero.aiming = false;
    hero.sport = 'idle';
    hero.sportTarget.copy(field.place).add(this.match.home);
    hero.sportTarget.y = .032;
    hero.teleport(hero.sportTarget, Math.PI);
    g.camera.snap();
    this.label.hidden = false;
    document.body.dataset.volley = 'playing';
    this.help.textContent = 'WASD 移动    ·    空格发球或接球    ·    A / D 调角度    ·    J 离场';
    g.audio.play('ui.select');
    this.draw(0);
  }

  update(dt: number): void {
    const m = this.match, g = this.game;
    if (!m || !this.field) return;
    if (!g.player.isAlive || g.player.isMounted || g.state.interior || g.camera.mode === 'cinematic') {
      this.close(false);
      return;
    }
    const input = g.input;
    if (input.wasPressed('KeyJ') || input.wasPressed('Escape') || input.wasPressed('Backspace')) {
      input.consume('Escape');
      input.consume('KeyJ');
      this.close(true);
      return;
    }
    const k = this.input;
    k.x = Number(input.isDown('KeyD') || input.isDown('ArrowRight')) - Number(input.isDown('KeyA') || input.isDown('ArrowLeft'));
    k.z = Number(input.isDown('KeyS') || input.isDown('ArrowDown')) - Number(input.isDown('KeyW') || input.isDown('ArrowUp'));
    k.press = input.wasPressed('Space');
    k.held = input.isDown('Space');
    if (k.press) input.consume('Space');
    const hits = m.contacts, score = m.homeScore + m.awayScore;
    m.update(dt, k);
    if (m.contacts !== hits) g.audio.play('ui.blip');
    if (m.homeScore + m.awayScore !== score) {
      setCards(this.field, m.homeScore, m.awayScore);
      g.audio.play(m.serving ? 'ui.select' : 'ui.back');
    }
    const card = this.field.cards[m.serving ? 0 : 1];
    if (m.phase === 'point' && card) card.scale.y = .045 + .955 * MathUtils.smoothstep(m.age, 0, .213);
    if (m.phase === 'over') {
      const field = this.field;
      const bonus = m.won && !m.friendly && this.journal.firstToday('volley:' + field.place.z, g.time.day);
      this.journal.rally = Math.max(this.journal.rally, m.best);
      if (bonus) g.economy?.add(180, 'coast_volley');
      this.close(true);
      const result = (m.won ? '赢下比赛' : '本场惜败') + '    ' + m.homeScore + ' – ' + m.awayScore + (bonus ? '   /   +$180' : '');
      this.panel.choose(result, '本场最长来回 ' + m.best + ' 次触球    ·    个人纪录 ' + this.journal.rally + ' 次',
        ['再来一场', '返回海滩'], n => { if (n === 0) this.begin(field, m.friendly); });
      return;
    }
    this.draw(dt);
  }

  private draw(dt: number): void {
    const m = this.match!, { place: p, ball } = this.field!, rival = this.rival!;
    const player = this.game.player.entity;
    player.sport = m.homePass > 0 ? 'pass' : m.homeSpeed ? 'run' : 'idle';
    player.sportTarget.copy(m.home).add(p);
    player.sportTarget.y = .032;
    player.moveSpeed01 = m.homeSpeed / 7;
    player.heading = Math.PI - MathUtils.clamp((m.ball.x - m.home.x) * .119, -.64, .64);
    rival.root.position.copy(m.away);
    rival.root.rotation.y = MathUtils.clamp((m.ball.x - m.away.x) * .133, -.58, .58);
    rival.play(m.awayPass > 0 ? 'pass' : m.awaySpeed ? 'walk' : 'idle');
    rival.update(dt);
    ball.position.copy(m.ball);
    ball.rotation.x += dt * m.velocity.z * .83;
    ball.rotation.z -= dt * m.velocity.x * .66;
    this.shadow.position.set(m.ball.x, .047, m.ball.z);
    this.shadow.material.opacity = .66 / (1 + .36 * m.ball.y);
    this.shadow.scale.setScalar(1 + m.ball.y * .19);
    const incoming = m.phase === 'rally' && m.toHome;
    this.target.visible = incoming;
    if (incoming) {
      this.target.position.set(m.receive.x, .038, m.receive.z);
      this.target.scale.setScalar(m.inRange ? 1.045 : 1.32);
      this.target.material.color.setHex(m.inRange ? 0x068964 : 0xe04a23);
    }
    const name = p.name + (m.friendly ? '   /   练习' : '   /   挑战');
    const score = name + '          ' + m.homeScore + '   —   ' + m.awayScore;
    if (this.score.textContent !== score) this.score.textContent = score;
    const cue = m.phase === 'serve' ? m.serving ? '按空格发球' : '对手准备发球'
      : m.phase === 'point' ? m.last + (m.serving ? '   ·   我方得分' : '   ·   对方得分')
      : !incoming ? '已过网   ·   ' + m.hits + ' 次触球' : m.inRange ? '已到位   ·   按住空格' : '跑进橘色落点圈';
    if (this.line.textContent !== cue) this.line.textContent = cue;
  }

  frame(pos: Vector3, look: Vector3): number {
    const p = this.field!.place;
    const portrait = Math.max(0, 1.28 - this.game.viewCamera.aspect);
    pos.set(p.x, p.y + 8.83 + portrait * 5, p.z + 14.95 + portrait * 7);
    look.set(p.x, p.y + .64, p.z + 2.18);
    return 51 + portrait * 9;
  }

  close(returnToStart = false): void {
    if (!this.active) return;
    const g = this.game;
    if (g.systems.has('player')) {
      const hero = g.player.entity;
      hero.sport = null;
      hero.moveSpeed01 = 0;
      if (returnToStart && hero.isAlive && !hero.mounted && !g.state.interior) hero.teleport(this.start, this.heading);
    }
    if (this.field && this.match) {
      if (this.match.phase === 'over') setCards(this.field, this.match.homeScore, this.match.awayScore);
      else setCards(this.field);
    }
    this.field?.ball.position.set(-5.22, BALL_RADIUS, 5.13);
    this.target.removeFromParent();
    this.shadow.removeFromParent();
    this.rival?.dispose();
    this.rival = undefined;
    this.match = undefined;
    this.field = undefined;
    this.label.hidden = true;
    delete document.body.dataset.volley;
    g.input.popBlocker('sand-match');
    if (g.systems.has('camera')) g.camera.snap();
  }

  dispose(): void {
    this.close();
    for (const f of this.fields) f.root.removeFromParent();
    for (const c of this.colliders) this.game.physics.removeCollider(c);
    this.label.remove();
    for (const mesh of [this.target, this.shadow]) { mesh.geometry.dispose(); mesh.material.dispose(); }
  }
}
