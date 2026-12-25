import { alterFuture } from './alterFuture';
import { atomicBomb } from './atomicBomb';
import { bury } from './bury';
import { digDeeper } from './digDeeper';
import { garbageCollection } from './garbage';
import { mark } from './mark';
import { personalAttack } from './personalAttack';
import { revealFuture } from './revealFuture';
import { swapHands } from './swapHands';
import { swapTopBottom } from './swapTopBottom';
import { takeNext } from './takeNext';
import { attack } from './attack';
import { blindfold } from './blindfold';
import { comboPair, comboTriple } from './combo';
import { drawBottom } from './drawBottom';
import { favor } from './favor';
import { reverse } from './reverse';
import { seeTheFuture } from './seeTheFuture';
import { shuffle } from './shuffle';
import { skip } from './skip';
import type { EffectHandler } from './types';

export type { EffectHandler, EffectInput } from './types';

/** Registry: tên handler trong cấu hình bài → cài đặt. Thêm lá mới = thêm handler + dòng cấu hình. */
export const effectHandlers: Record<string, EffectHandler> = Object.fromEntries(
  [
    attack,
    skip,
    reverse,
    drawBottom,
    atomicBomb,
    favor,
    shuffle,
    seeTheFuture,
    alterFuture,
    blindfold,
    comboPair,
    comboTriple,
    personalAttack,
    takeNext,
    swapTopBottom,
    bury,
    digDeeper,
    mark,
    garbageCollection,
    revealFuture,
    swapHands,
  ].map((h) => [h.id, h]),
);
