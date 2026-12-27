import type { IVehicle } from '../core/entities';
import { dialogue } from '../data/dialogue';
import { STORY_BY_ID } from '../data/story';
import { contactMarker, doorFront, parkingNear, sceneOrbit, spawnVehicle, withCompanion } from './helpers';
import { action, enterVehicle, goto } from './objectives';
import { cutscene } from './objectivesWorld';
import type { MissionDef } from './types';

const story = STORY_BY_ID.get('m1')!;

/** 1 — 重获自由：在罪恶海滩与凯会合，驾驶跑车前往安全屋。 */
export const m1: MissionDef = {
  id: story.id,
  name: story.name,
  contact: story.contact,
  position: contactMarker('m1'),
  unlockedAfter: story.unlockedAfter,
  reward: story.reward,
  repeatable: false,
  build(attempt) {
    let car: IVehicle | null = null;
    const beachStart = { x: 896, y: 0.1, z: 32 };
    const safehouse = doorFront('safehouse', 8);
    return [
      action((ctx) => {
        if (!ctx.restoring && ctx.game.systems.has('player')) {
          ctx.game.player.teleport(beachStart, -Math.PI / 2);
        }
        const spot = parkingNear(ctx.game, { x: 863, y: 0, z: 32 }, 40);
        car = spawnVehicle(ctx, 'muscle', spot.pos, spot.heading, { color: 0x1f2a44, persistent: true });
      }),
      withCompanion(),
      ...(attempt.restoring ? [] : [cutscene(sceneOrbit('m1_gate', beachStart, dialogue('m1_gate')))]),
      enterVehicle(() => car, '找到 ~y~凯的肌肉车~y~，靠近按 F 上车'),
      goto(safehouse, 7, '驾驶前往 ~y~海滨安全屋~y~', { vehicle: () => car, blip: 'safehouse' }),
      action((ctx) => {
        if (ctx.game.systems.has('player') && ctx.game.player.isMounted) ctx.game.vehicles?.exitCurrent();
      }),
      cutscene(sceneOrbit('m1_safehouse', safehouse, dialogue('m1_safehouse'))),
      action((ctx) => ctx.game.ui?.notify('安全屋已解锁 — 回家休息即可存档', 'info')),
    ];
  },
};
