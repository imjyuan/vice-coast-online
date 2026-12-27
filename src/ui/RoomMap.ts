import type { Game } from '../core/Game';
import type { FloorMap } from '../world/interiors/Interiors';
import { drawPlayerArrow } from './MapDraw';
import { UiConfig } from '../systems/ui/config';

const symbols: Record<string, string> = {
  bank: '银', coffee: '饮', talk: '询', package: '寄', print: '画', light: '灯', seat: '坐', rest: '床',
  tip: '荐', wardrobe: '衣', inspect: '册', chart: '图', tea: '餐', arcade: '游', read: '书',
  exercise: '练', signal: '台', dance: '舞', radio: '音', dispatch: '报', repair: '修',
  lift: '梯', mail: '信', ledger: '航', survey: '城', locker: '箱', treadmill: '跑',
  floors: '梯', cue: '球', feed: '鱼', projector: '映', cook: '厨', furniture: '饰', framing: '照', tap: '水', groom: '洗',
  bouquet: '花', surf: '板', healing: '+', medkit: '药',
};

/** Keep a fixed bearing indoors. A rotation would let the wing slide off-screen
 * in the narrow minimap. Use the same origin and footprints as the colliders. */
export function drawFloorPlan(ctx: CanvasRenderingContext2D, game: Game, map: FloorMap, dpr: number): void {
  const interiors = game.interiors!;
  const { origin } = interiors.framework;
  const place = interiors.framework.landmarkFor(interiors.current!);
  const { width, height } = UiConfig.minimap;
  const px = game.player.entity.chair ?? game.state.playerPos;
  const heading = game.player.entity.chair?.heading ?? game.state.playerHeading;
  const scale = Math.min((width - 26) / map.width, (height - 53) / map.depth);
  const cx = width / 2 - (map.cx ?? 0) * scale, cy = height / 2 + 6;
  const dx = px.x - origin.x - map.ox, dz = px.z - origin.z - map.oz;
  const exit = interiors.framework.currentExitTrigger();
  const ex = (exit?.x ?? 0) - origin.x - map.ox;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0e2931ef';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffd59f';
  ctx.font = '600 13px "Microsoft YaHei",sans-serif';
  ctx.textBaseline = 'middle';
  const floor = interiors.life.visit?.floor;
  ctx.fillText(floor ? floor.number + 'F  ' + floor.name : place?.name ?? '室内地图', 12, 14, 161);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#92c4bb';
  ctx.font = 'bold 11px "Microsoft YaHei",sans-serif';
  ctx.fillText('J   漫游手册', width - 11, 14);
  ctx.translate(cx, cy);
  const w = map.width * scale, h = map.depth * scale;
  const x0 = (map.cx ?? 0) * scale - w * .5;
  ctx.fillStyle = '#29505a';
  ctx.fillRect(x0, -h / 2, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, -h / 2, w, h);
  ctx.clip();
  ctx.fillStyle = '#71948f';
  for (const box of map.obstacles) {
    ctx.fillRect((box.x - box.w / 2) * scale, (box.z - box.d / 2) * scale,
      Math.max(1, box.w * scale), Math.max(1, box.d * scale));
  }
  ctx.restore();
  ctx.strokeStyle = '#9bbfba';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x0, -h / 2, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffca80';
  ctx.fillRect(ex * scale - 10, h / 2 - 2, 20, 4);
  ctx.fillText('出口', ex * scale, h / 2 + 10);
  const closest = interiors.life.visit?.nearest(dx, dz);
  for (const p of map.points) {
    const gold = (p.action === 'package' && interiors.life.journal.delivery?.to === place?.id) || closest === p;
    const x = p.x * scale, z = p.z * scale;
    ctx.fillStyle = gold ? '#ffcb7d' : '#b5edd1';
    ctx.beginPath();
    ctx.arc(x, z, gold ? 8 : p.action ? 6.75 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (p.action) {
      ctx.fillStyle = '#153e41';
      ctx.font = 'bold 10px "Microsoft YaHei",sans-serif';
      ctx.fillText(symbols[p.action] ?? '·', x, z + .6);
    }
  }
  const x = scale * dx, z = scale * dz;
  ctx.strokeStyle = '#69dcb6';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(x, z, 10.1, 0, Math.PI * 2);
  ctx.stroke();
  drawPlayerArrow(ctx, x, z, Math.PI / 2 - heading, 7.4);
  ctx.restore();
}
