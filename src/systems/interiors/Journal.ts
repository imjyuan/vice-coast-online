import type { V3 } from '../../core/entities';
import type { Decor } from '../../world/interiors/Apartment';
import { directory } from '../../world/interiors/Floors';
import type { Place } from '../../world/Places';
import { REGATTA_TIME } from './Regatta';
import { COMMISSIONS, FILM_BONUS, PHOTO_FEE, validThumbnail } from './PhotoTour';

export interface Delivery { from: string; to: string; fee: number; item: string }
export function metres(a: V3, b: V3): number { return Math.hypot(a.x - b.x, a.z - b.z); }
const items = ['一箱胶片', '一包咖啡豆', '一卷冲浪社海报', '一捆新书', '一束晚香玉', '一张黑胶唱片'];

function validRoute(from: Place, to: Place): boolean {
  if (to.source !== 'block' && to.source !== 'bay') return false;
  const distance = metres(from.door, to.door);
  return from.id !== to.id && distance >= 64 && distance <= 270;
}
const deliveryFee = (from: Place, to: Place) => 40 + Math.round(metres(from.door, to.door) * .64);

/** Saved by stable address id. Transient pose and modal state never enter a save. */
export class Journal {
  visited = new Set<string>();
  floors = new Set<string>();
  lightsOff = new Set<string>();
  prints = new Set<number>();
  photos = new Map<string, string>();
  mailed = new Map<number, number>();
  replies = new Set<number>();
  rewards = new Map<string, number>();
  delivery: Delivery | null = null;
  delivered = 0;
  savings = 0;
  outfits = { lucia: 0, jason: 0 };
  board = -1;
  best = 0;
  rally = 0;
  /** Personal best in hundredths of a second. Zero means no finish yet. */
  regatta = 0;
  airTime = 0;
  letters = 0;
  log = 0;
  tempo = 0;
  brunch = 0;
  balls = 0;
  homes = new Map<string, Decor>();

  home(place: Place): Decor {
    const saved = this.homes.get(place.id);
    if (saved) return saved;
    const decor = { set: (place.seed >>> 5) % 3 };
    if (place.venue === 'apartment') this.homes.set(place.id, decor);
    return decor;
  }

  /** Retakes can improve the local album, but never repeat a payment. */
  develop(id: string, image: string): number {
    if (!validThumbnail(image) || !COMMISSIONS.some(c => c.id === id)) return 0;
    const first = !this.photos.has(id);
    this.photos.set(id, image);
    return first ? PHOTO_FEE + (this.photos.size === COMMISSIONS.length ? FILM_BONUS : 0) : 0;
  }

  firstToday(id: string, day: number): boolean {
    if (this.rewards.get(id) === day) return false;
    this.rewards.set(id, day);
    return true;
  }

  offer(from: Place, places: readonly Place[], day: number): Delivery | null {
    if (this.delivery) return this.delivery;
    if (this.rewards.get('post:' + from.id) === day) return null;
    const choices = places.filter(p => validRoute(from, p));
    if (!choices.length) return null;
    const seed = from.seed + this.delivered * 3 + day;
    choices.sort((a, b) => metres(from.door, a.door) - metres(from.door, b.door));
    const to = choices[seed % Math.min(choices.length, 8 + this.delivered * 2)];
    return {
      from: from.id, to: to.id, item: items[seed % items.length],
      fee: deliveryFee(from, to),
    };
  }

  /** Positive amounts deposit cash. Withdrawals never exceed the balance. */
  transfer(delta: number, spend: (amount: number) => boolean, credit: (amount: number) => void): boolean {
    if (!Number.isSafeInteger(delta) || delta === 0 || this.savings + delta < 0 || this.savings + delta > 99999999) return false;
    if (delta > 0 && !spend(delta)) return false;
    this.savings += delta;
    if (delta < 0) credit(-delta);
    return true;
  }

  postCard(index: number, day: number): boolean {
    if (!Number.isSafeInteger(day) || day < 0 || !this.prints.has(index) || this.mailed.has(index)) return false;
    this.mailed.set(index, day);
    return true;
  }

  collectReply(index: number, day: number): boolean {
    const sent = this.mailed.get(index);
    if (!Number.isSafeInteger(day) || sent === undefined || day <= sent || this.replies.has(index)) return false;
    this.replies.add(index);
    return true;
  }

  serialize() {
    return {
      visited: [...this.visited], floors: [...this.floors], prints: [...this.prints], photos: Object.fromEntries(this.photos), lightsOff: [...this.lightsOff],
      rewards: Object.fromEntries(this.rewards), delivery: this.delivery && { ...this.delivery }, delivered: this.delivered,
      mailed: Object.fromEntries(this.mailed), replies: [...this.replies],
      savings: this.savings, outfits: { ...this.outfits }, board: this.board, best: this.best, rally: this.rally, letters: this.letters,
      log: this.log, tempo: this.tempo, regatta: this.regatta, airTime: this.airTime, brunch: this.brunch, balls: this.balls,
      homes: Object.fromEntries(Array.from(this.homes, ([key, decor]) => [key, { ...decor }] as const)),
    };
  }

  restore(raw: unknown, places: readonly Place[]): void {
    const saved = raw as Partial<ReturnType<Journal['serialize']>> | undefined;
    const ids = new Set(places.map(p => p.id));
    const subset = (a?: string[]) => new Set(Array.isArray(a) ? a.filter(id => ids.has(id)) : []);
    const count = (x: unknown, max = 999999) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max ? x : 0;
    this.visited = subset(saved?.visited);
    const upper = new Set(places.flatMap(p => directory(p).map(d => d.id)));
    this.floors = new Set(Array.isArray(saved?.floors) ? saved.floors.filter(id => upper.has(id)) : []);
    this.lightsOff = new Set(Array.isArray(saved?.lightsOff) ? saved.lightsOff.filter(id => ids.has(id) || upper.has(id)) : []);
    this.photos = new Map();
    for (const c of COMMISSIONS) {
      const image = saved?.photos?.[c.id];
      if (validThumbnail(image)) this.photos.set(c.id, image);
    }
    this.prints = new Set(Array.isArray(saved?.prints) ? saved.prints.filter(n => Number.isInteger(n) && n >= 0 && n < 4) : []);
    this.rewards = new Map(Object.entries(saved?.rewards ?? {}).filter(([id, day]) =>
      id.length < 100 && Number.isSafeInteger(day) && day >= 0));
    this.mailed = new Map();
    for (const i of this.prints) {
      const day = saved?.mailed?.[i];
      if (Number.isSafeInteger(day) && day! >= 0) this.mailed.set(i, day!);
    }
    this.replies = new Set(Array.isArray(saved?.replies) ? saved.replies.filter(n => this.mailed.has(n)) : []);
    const d = saved?.delivery;
    const from = d && places.find(p => p.id === d.from);
    const to = d && places.find(p => p.id === d.to);
    this.delivery = d && from && to && validRoute(from, to) && d.fee === deliveryFee(from, to) && items.includes(d.item)
      ? { from: from.id, to: to.id, fee: d.fee, item: d.item } : null;
    this.delivered = count(saved?.delivered);
    this.savings = count(saved?.savings, 99999999);
    this.log = count(saved?.log, 4);
    this.tempo = count(saved?.tempo, 100);
    const dyeCount = this.log === 4 ? 4 : 3;
    this.outfits = { lucia: count(saved?.outfits?.lucia, dyeCount), jason: count(saved?.outfits?.jason, dyeCount) };
    this.board = typeof saved?.board === 'number' && [0, 1, 2].includes(saved.board) ? saved.board : -1;
    this.best = count(saved?.best);
    this.rally = count(saved?.rally);
    this.airTime = count(saved?.airTime);
    this.regatta = count(saved?.regatta, REGATTA_TIME * 100);
    this.brunch = count(saved?.brunch, 100);
    this.balls = count(saved?.balls, 6);
    this.homes.clear();
    for (const p of places) {
      const decor = saved?.homes?.[p.id];
      if (p.venue !== 'apartment' || !decor || ![0, 1, 2].includes(decor.set)) continue;
      const photo = decor.photo && this.photos.has(decor.photo) ? decor.photo : undefined;
      this.homes.set(p.id, photo ? { set: decor.set, photo } : { set: decor.set });
    }
    this.letters = count(saved?.letters);
  }
}
