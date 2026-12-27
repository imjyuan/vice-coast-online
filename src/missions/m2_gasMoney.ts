import { dialogue } from '../data/dialogue';
import { STORY_BY_ID } from '../data/story';
import { contactMarker, doorFront, sceneTalk, withCompanion } from './helpers';
import { goto } from './objectives';
import { cutscene, escapeWanted, robStore } from './objectivesWorld';
import type { MissionDef } from './types';

const story = STORY_BY_ID.get('m2')!;

/** 2 — Gas Money: hold up Gellhorn Gas with Kai covering the door, then lose the cops. */
export const m2: MissionDef = {
  id: story.id,
  name: story.name,
  contact: story.contact,
  position: contactMarker('m2'),
  unlockedAfter: story.unlockedAfter,
  reward: story.reward,
  repeatable: false,
  build() {
    const station = doorFront('gas_station', 6);
    return [
      withCompanion(),
      cutscene(sceneTalk('m2_start', dialogue('m2_start'))),
      goto(station, 8, '驾车前往 ~y~海湾加油站~y~', { blip: 'gas' }),
      robStore('gas_station', station, '走进商店，瞄准店员，拿走 ~y~收银台~y~ 的钱'),
      escapeWanted(),
      cutscene(sceneTalk('m2_done', dialogue('m2_done'))),
    ];
  },
};
