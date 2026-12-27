import { dialogue } from '../data/dialogue';
import { STORY_BY_ID } from '../data/story';
import { contactMarker, doorFront, sceneOrbit, sceneTalk } from './helpers';
import { goto } from './objectives';
import { cutscene, winAtCasino } from './objectivesWorld';
import type { MissionDef } from './types';

const story = STORY_BY_ID.get('m6')!;
const TARGET_WINNINGS = 2000;

/** 6 — High Roller: meet Dominic at Leonida Palms and walk out $2,000 up. */
export const m6: MissionDef = {
  id: story.id,
  name: story.name,
  contact: story.contact,
  position: contactMarker('m6'),
  unlockedAfter: story.unlockedAfter,
  reward: story.reward,
  repeatable: false,
  build() {
    const entrance = doorFront('casino', 5);
    return [
      goto(entrance, 6, '前往 ~y~棕榈湾赌场酒店~y~', { blip: 'casino' }),
      cutscene(sceneOrbit('m6_start', entrance, dialogue('m6_start'))),
      winAtCasino(TARGET_WINNINGS, entrance, '在场内 ~y~牌桌~y~ 赢取筹码，可玩二十一点'),
      cutscene(sceneTalk('m6_done', dialogue('m6_done'))),
    ];
  },
};
