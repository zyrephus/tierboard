// Pure gauntlet state machine — no React, no side effects. Testable in isolation.

export const STREAK_CAP = 6;

export interface GauntletState {
  championId: string | null;
  streak: number;
}

export type VoteSource = 'gauntlet' | 'random';

export interface GauntletTransition {
  champion: string | null;
  streak: number;
  // The id to exclude from the very next fresh-pair draw (just-retired champion).
  excludeId: string | null;
  source: VoteSource;
}

/**
 * Advance gauntlet state after a vote.
 *
 * @param current  - current champion + streak
 * @param winnerId - the company that won the matchup
 * @param pairIds  - [companyA, companyB] that were in the matchup
 * @returns the new gauntlet transition to apply
 */
export function advanceGauntlet(
  current: GauntletState,
  winnerId: string,
  pairIds: [string, string],
): GauntletTransition {
  const loserId = pairIds[0] === winnerId ? pairIds[1] : pairIds[0];
  void loserId; // available for future use (e.g. logging)

  // `source` describes the matchup that was JUST voted on, for measuring sampling
  // skew later. A champion on screen pre-vote means this pair was gauntlet-selected;
  // no champion means it was a fresh/random draw. This is determined by the
  // PRE-vote state, never the outcome.
  const source: VoteSource = current.championId !== null ? 'gauntlet' : 'random';

  const isChampionWin = current.championId === winnerId;
  const newStreak = isChampionWin ? current.streak + 1 : 1;

  // Champion hits the cap — retire and draw fresh
  if (newStreak >= STREAK_CAP) {
    return {
      champion: null,
      streak: 0,
      excludeId: winnerId, // exclude the just-retired champion from immediate next draw
      source,
    };
  }

  // Normal win: winner becomes champion (could be same or new)
  return {
    champion: winnerId,
    streak: newStreak,
    excludeId: null,
    source,
  };
}

/**
 * Skip: always draw fresh, no champion carried, no exclude.
 */
export function skipGauntlet(): GauntletTransition {
  return { champion: null, streak: 0, excludeId: null, source: 'random' };
}

// ── Pre-queued Vote Deck (active pair + 2 upcoming cards per side) ──────────

export const DECK_QUEUE_SIZE = 2;

export type DeckSide = 'left' | 'right';

export interface VoteDeck {
  /** Currently active interactive matchup pair: [leftId, rightId]. */
  active: [string, string];
  /** Pre-picked upcoming cards behind the left slot (0 = next up, 1 = second next). */
  leftQueue: string[];
  /** Pre-picked upcoming cards behind the right slot (0 = next up, 1 = second next). */
  rightQueue: string[];
}

export interface DeckPickers {
  /** Pick a fresh [left, right] pair that strictly avoids `hardExclude`. */
  pickPair: (hardExclude: ReadonlySet<string>) => [string, string] | null;
  /**
   * Pick a single upcoming card (ideally ELO-matched against `anchorId`)
   * that strictly avoids `hardExclude`. Returns null if no unique candidate exists.
   */
  pickOne: (anchorId: string | null, hardExclude: ReadonlySet<string>) => string | null;
}

export interface DeckTransitionResult {
  deck: VoteDeck;
  transition: GauntletTransition;
  replacedSides: DeckSide[];
}

/**
 * Return the set of all company ids currently visible in the deck (active pair + both queues).
 */
export function getDeckVisibleIds(deck: VoteDeck): Set<string> {
  return new Set([deck.active[0], deck.active[1], ...deck.leftQueue, ...deck.rightQueue]);
}

function pickWithSoftAvoid(
  pickers: DeckPickers,
  anchorId: string | null,
  hardExclude: Set<string>,
  softAvoid: ReadonlySet<string>,
): string | null {
  if (softAvoid.size > 0) {
    const combined = new Set(hardExclude);
    for (const id of softAvoid) combined.add(id);
    const preferred = pickers.pickOne(anchorId, combined);
    if (preferred && !hardExclude.has(preferred)) return preferred;
  }
  const fallback = pickers.pickOne(anchorId, hardExclude);
  return fallback && !hardExclude.has(fallback) ? fallback : null;
}

function topUpQueues(
  active: [string, string],
  leftQueue: string[],
  rightQueue: string[],
  pickers: DeckPickers,
  extraExclude: Iterable<string | null | undefined>,
  queueSize: number,
  softAvoidIterable?: Iterable<string | null | undefined>,
): VoteDeck {
  const nextLeft = [...leftQueue];
  const nextRight = [...rightQueue];
  const exclude = new Set<string>([active[0], active[1], ...nextLeft, ...nextRight]);
  for (const id of extraExclude) {
    if (id) exclude.add(id);
  }
  const softAvoid = new Set<string>();
  if (softAvoidIterable) {
    for (const id of softAvoidIterable) {
      if (id && !exclude.has(id)) softAvoid.add(id);
    }
  }

  // Alternate filling left & right slots so both stacks stay balanced even in tiny pools.
  while (nextLeft.length < queueSize || nextRight.length < queueSize) {
    let addedAny = false;

    if (nextLeft.length < queueSize) {
      // If right wins, the next left card will face `active[1]`.
      const id = pickWithSoftAvoid(pickers, active[1], exclude, softAvoid);
      if (id) {
        nextLeft.push(id);
        exclude.add(id);
        addedAny = true;
      }
    }

    if (nextRight.length < queueSize) {
      // If left wins, the next right card will face `active[0]`.
      const id = pickWithSoftAvoid(pickers, active[0], exclude, softAvoid);
      if (id) {
        nextRight.push(id);
        exclude.add(id);
        addedAny = true;
      }
    }

    if (!addedAny) break;
  }

  return {
    active: [active[0], active[1]],
    leftQueue: nextLeft,
    rightQueue: nextRight,
  };
}

/**
 * Build an initial pre-queued vote deck with an active pair and up to `queueSize`
 * unique upcoming cards stacked behind each side.
 */
export function createVoteDeck(
  pickers: DeckPickers,
  options?: {
    initialPair?: [string, string] | null;
    exclude?: Iterable<string | null | undefined>;
    queueSize?: number;
  },
): VoteDeck | null {
  const queueSize = options?.queueSize ?? DECK_QUEUE_SIZE;
  const baseExclude = new Set<string>();
  if (options?.exclude) {
    for (const id of options.exclude) {
      if (id) baseExclude.add(id);
    }
  }

  let active: [string, string] | null = null;
  if (
    options?.initialPair &&
    options.initialPair[0] &&
    options.initialPair[1] &&
    options.initialPair[0] !== options.initialPair[1]
  ) {
    active = [options.initialPair[0], options.initialPair[1]];
  } else {
    active = pickers.pickPair(baseExclude);
  }

  if (!active) return null;

  return topUpQueues(active, [], [], pickers, baseExclude, queueSize);
}

/**
 * Build a pre-queued vote deck seeded with a specific company on the left
 * against an ELO-matched challenger on the right, keeping all visible slots
 * (active pair + both queues) strictly unique.
 */
export function createSeededVoteDeck(
  companyId: string,
  pickers: DeckPickers,
  options?: {
    exclude?: Iterable<string | null | undefined>;
    queueSize?: number;
  },
): VoteDeck | null {
  if (!companyId) return null;
  const hardExclude = new Set<string>([companyId]);
  if (options?.exclude) {
    for (const id of options.exclude) {
      if (id) hardExclude.add(id);
    }
  }

  const challengerId = pickers.pickOne(companyId, hardExclude);
  if (!challengerId || challengerId === companyId) return null;

  return createVoteDeck(pickers, {
    initialPair: [companyId, challengerId],
    exclude: options?.exclude,
    queueSize: options?.queueSize,
  });
}

/**
 * Promote both sides forward from their pre-queued stacks (used on Skip and champion retirement).
 */
function promoteBothSides(
  deck: VoteDeck,
  pickers: DeckPickers,
  excludeFromNext: Iterable<string | null | undefined>,
  queueSize: number,
): VoteDeck {
  const forbidden = new Set<string>();
  for (const id of excludeFromNext) {
    if (id) forbidden.add(id);
  }

  const remainingLeft = [...deck.leftQueue];
  const remainingRight = [...deck.rightQueue];

  // Pull top eligible queued card for left & right (distinct from each other and forbidden ids).
  let nextLeft: string | null = null;
  while (remainingLeft.length > 0 && !nextLeft) {
    const candidate = remainingLeft.shift()!;
    if (!forbidden.has(candidate)) nextLeft = candidate;
  }

  let nextRight: string | null = null;
  while (remainingRight.length > 0 && !nextRight) {
    const candidate = remainingRight.shift()!;
    if (!forbidden.has(candidate) && candidate !== nextLeft) nextRight = candidate;
  }

  if (!nextLeft || !nextRight) {
    const activeExclude = new Set<string>(forbidden);
    if (nextLeft) activeExclude.add(nextLeft);
    if (nextRight) activeExclude.add(nextRight);
    for (const id of remainingLeft) activeExclude.add(id);
    for (const id of remainingRight) activeExclude.add(id);

    if (!nextLeft && !nextRight) {
      const pair = pickers.pickPair(activeExclude) ?? pickers.pickPair(forbidden);
      if (pair) {
        [nextLeft, nextRight] = pair;
      }
    } else if (!nextLeft && nextRight) {
      nextLeft = pickers.pickOne(nextRight, activeExclude) ?? pickers.pickOne(nextRight, new Set([nextRight, ...forbidden]));
    } else if (nextLeft && !nextRight) {
      nextRight = pickers.pickOne(nextLeft, activeExclude) ?? pickers.pickOne(nextLeft, new Set([nextLeft, ...forbidden]));
    }
  }

  if (!nextLeft || !nextRight) {
    // Degenerate tiny-pool fallback: keep current active pair rather than crashing.
    return {
      active: [deck.active[0], deck.active[1]],
      leftQueue: [...deck.leftQueue],
      rightQueue: [...deck.rightQueue],
    };
  }

  // Filter any leftover queue entries that could collide with the promoted pair or forbidden ids.
  const activeSet = new Set([nextLeft, nextRight]);
  const cleanLeftQueue = remainingLeft.filter(id => !activeSet.has(id) && !forbidden.has(id));
  const cleanRightQueue = remainingRight.filter(
    id => !activeSet.has(id) && !forbidden.has(id) && !cleanLeftQueue.includes(id),
  );

  // Also avoid immediately recycling the just-exited cards into the back of the queue when other options exist.
  return topUpQueues(
    [nextLeft, nextRight],
    cleanLeftQueue,
    cleanRightQueue,
    pickers,
    forbidden,
    queueSize,
    deck.active,
  );
}

/**
 * Advance gauntlet + pre-queued deck after a user pick.
 * - Champion continues: champion stays on its winning side; loser's side promotes its top
 *   queued card forward and replenishes the rear of that side's queue.
 * - Champion retires at STREAK_CAP: both sides promote their top queued cards forward
 *   (excluding the retired champion) and replenish both queues.
 */
export function promoteVoteDeckOnPick(
  deck: VoteDeck,
  gauntlet: GauntletState,
  winnerId: string,
  pickers: DeckPickers,
  queueSize = DECK_QUEUE_SIZE,
): DeckTransitionResult {
  const transition = advanceGauntlet(gauntlet, winnerId, deck.active);
  const [prevLeft, prevRight] = deck.active;

  // Champion retired at STREAK_CAP — promote both sides cleanly, excluding the retired champion.
  if (transition.champion === null) {
    const nextDeck = promoteBothSides(
      deck,
      pickers,
      [transition.excludeId],
      queueSize,
    );
    return {
      deck: nextDeck,
      transition,
      replacedSides: ['left', 'right'],
    };
  }

  // Champion continues on its winning side; only the losing side promotes.
  const champOnLeft = prevLeft === transition.champion;
  if (champOnLeft) {
    const remainingRight = [...deck.rightQueue];
    let promotedRight: string | null = null;
    while (remainingRight.length > 0 && !promotedRight) {
      const candidate = remainingRight.shift()!;
      if (candidate !== transition.champion) promotedRight = candidate;
    }

    if (!promotedRight) {
      const exclude = new Set([transition.champion, ...deck.leftQueue, ...remainingRight]);
      promotedRight =
        pickers.pickOne(transition.champion, exclude) ??
        pickers.pickOne(transition.champion, new Set([transition.champion]));
    }

    if (!promotedRight) {
      return {
        deck: {
          active: [prevLeft, prevRight],
          leftQueue: [...deck.leftQueue],
          rightQueue: [...deck.rightQueue],
        },
        transition,
        replacedSides: [],
      };
    }

    const active: [string, string] = [transition.champion, promotedRight];
    const cleanLeftQueue = deck.leftQueue.filter(id => id !== promotedRight && id !== transition.champion);
    const cleanRightQueue = remainingRight.filter(
      id => id !== promotedRight && id !== transition.champion && !cleanLeftQueue.includes(id),
    );

    const nextDeck = topUpQueues(active, cleanLeftQueue, cleanRightQueue, pickers, [], queueSize, [prevRight]);
    return {
      deck: nextDeck,
      transition,
      replacedSides: ['right'],
    };
  } else {
    const remainingLeft = [...deck.leftQueue];
    let promotedLeft: string | null = null;
    while (remainingLeft.length > 0 && !promotedLeft) {
      const candidate = remainingLeft.shift()!;
      if (candidate !== transition.champion) promotedLeft = candidate;
    }

    if (!promotedLeft) {
      const exclude = new Set([transition.champion, ...deck.rightQueue, ...remainingLeft]);
      promotedLeft =
        pickers.pickOne(transition.champion, exclude) ??
        pickers.pickOne(transition.champion, new Set([transition.champion]));
    }

    if (!promotedLeft) {
      return {
        deck: {
          active: [prevLeft, prevRight],
          leftQueue: [...deck.leftQueue],
          rightQueue: [...deck.rightQueue],
        },
        transition,
        replacedSides: [],
      };
    }

    const active: [string, string] = [promotedLeft, transition.champion];
    const cleanRightQueue = deck.rightQueue.filter(id => id !== promotedLeft && id !== transition.champion);
    const cleanLeftQueue = remainingLeft.filter(
      id => id !== promotedLeft && id !== transition.champion && !cleanRightQueue.includes(id),
    );

    const nextDeck = topUpQueues(active, cleanLeftQueue, cleanRightQueue, pickers, [], queueSize, [prevLeft]);
    return {
      deck: nextDeck,
      transition,
      replacedSides: ['left'],
    };
  }
}

/**
 * Promote both sides forward on Skip, clearing the gauntlet champion and replenishing both queues.
 */
export function promoteVoteDeckOnSkip(
  deck: VoteDeck,
  pickers: DeckPickers,
  queueSize = DECK_QUEUE_SIZE,
): DeckTransitionResult {
  const transition = skipGauntlet();
  const nextDeck = promoteBothSides(deck, pickers, [], queueSize);
  return {
    deck: nextDeck,
    transition,
    replacedSides: ['left', 'right'],
  };
}
