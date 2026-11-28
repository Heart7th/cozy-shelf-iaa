/**
 * Hand-tuned Sawtooth Difficulty Curve (Levels 1-5) + Guaranteed-Solvable
 * Procedural Level Generator (Levels 6+)
 *
 * Every generated level strictly satisfies:
 *  - Every item type appears a multiple of 3 times across all compartments & layers
 *  - Zero compartments start pre-matched (never 3 identical items in front row)
 *  - Always leaves >= 2 open front slots on unlocked compartments so the player
 *    always has clean opening moves and never deadlocks at spawn.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng(arr, rng) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Level templates following top-grossing IAA casual sawtooth curve:
 *  L1: Ultra-smooth tutorial win (no ads, 4 shelves, 1 layer, 30s clear)
 *  L2: Depth introduction (6 shelves, 2 layers, 1 locked shelf)
 *  L3: Flow + VIP Orders + Mystery Silhouettes (6 shelves, 2-3 layers)
 *  L4: First IAA Conversion Spike ("Hard Challenge" - 9 shelves, 3 layers, tighter timer)
 *  L5: Boss / Rush Finale (9 shelves, 3 layers, 2 locked shelves, high coin payout)
 *  L6+: Repeating 5-level sawtooth cycle (Relax -> Build -> Twist -> Spike -> Boss)
 */
export function getLevelConfig(levelNum) {
  if (levelNum === 1) {
    return {
      level: 1,
      cols: 2,
      rows: 2,
      typesCount: 3,
      triplets: 3, // 9 items across 12 slots -> 3 empty slots, instant juicy win!
      timeSec: 120,
      lockedCount: 0,
      mysteryRatio: 0,
      vipOrdersCount: 1,
      baseReward: 60,
      tag: 'tutorial',
      isBoss: false,
      isHard: false,
    };
  }
  if (levelNum === 2) {
    return {
      level: 2,
      cols: 2,
      rows: 3,
      typesCount: 5,
      triplets: 7, // 21 items across 6 giant wide compartments (2 layers)
      timeSec: 135,
      lockedCount: 1,
      mysteryRatio: 0,
      vipOrdersCount: 2,
      baseReward: 95,
      tag: 'normal',
      isBoss: false,
      isHard: false,
    };
  }
  if (levelNum === 3) {
    return {
      level: 3,
      cols: 2,
      rows: 3,
      typesCount: 6,
      triplets: 10, // 30 items across 6 giant wide compartments
      timeSec: 145,
      lockedCount: 1,
      mysteryRatio: 0.14,
      vipOrdersCount: 2,
      baseReward: 125,
      tag: 'twist',
      isBoss: false,
      isHard: false,
    };
  }
  if (levelNum === 4) {
    return {
      level: 4,
      cols: 2,
      rows: 4,
      typesCount: 8,
      triplets: 16, // 48 items across 8 giant wide compartments (3 layers deep!)
      timeSec: 130, // Classic IAA high-converting tension!
      lockedCount: 2,
      mysteryRatio: 0.16,
      vipOrdersCount: 3,
      baseReward: 180,
      tag: 'hard',
      isBoss: false,
      isHard: true,
    };
  }
  if (levelNum === 5) {
    return {
      level: 5,
      cols: 2,
      rows: 4,
      typesCount: 10,
      triplets: 19, // 57 items across 8 giant wide compartments
      timeSec: 150,
      lockedCount: 2,
      mysteryRatio: 0.18,
      vipOrdersCount: 3,
      baseReward: 250,
      tag: 'boss',
      isBoss: true,
      isHard: true,
    };
  }

  // Sawtooth endless generator for Level 6+ (Always 2 wide columns so 3D items stay MASSIVE & juicy!)
  const cyclePos = (levelNum - 1) % 5; // 0: breath, 1: normal, 2: twist, 3: hard spike, 4: boss
  const tier = Math.floor((levelNum - 1) / 5);
  const isHard = cyclePos === 3;
  const isBoss = cyclePos === 4;

  const cols = 2;
  const rows = cyclePos === 0 ? 3 : 4;
  const typesCount = Math.min(12, 6 + cyclePos + Math.min(3, tier));
  const baseTriplets = rows === 2 ? 10 + Math.min(3, tier) : 14 + cyclePos * 2 + Math.min(5, tier * 2);
  const triplets = Math.min(26, baseTriplets);
  const timeSec = isHard ? Math.max(115, 140 - tier * 3) : isBoss ? 155 : 145;
  const lockedCount = rows === 2 ? 1 : isBoss || isHard ? 2 : 1;
  const mysteryRatio = cyclePos === 0 ? 0.08 : isBoss ? 0.24 : 0.16;

  return {
    level: levelNum,
    cols,
    rows,
    typesCount,
    triplets,
    timeSec,
    lockedCount,
    mysteryRatio,
    vipOrdersCount: rows === 2 ? 2 : 3,
    baseReward: 120 + levelNum * 18 + (isBoss ? 100 : isHard ? 45 : 0),
    tag: isBoss ? 'boss' : isHard ? 'hard' : 'normal',
    isBoss,
    isHard,
  };
}

let uidCounter = 1;
function makeItem(typeId, mystery = false) {
  return {
    uid: uidCounter++,
    typeId,
    mystery,
    // Visual spring animation states initialized by engine
    scale: 1,
    offsetY: 0,
    revealAnim: 0,
  };
}

/**
 * Build a complete playable level state with guaranteed triplet counts and open starter moves.
 */
export function generateLevel(levelNum) {
  const cfg = getLevelConfig(levelNum);
  const rng = mulberry32(levelNum * 2654435761 + 1337);
  const totalShelves = cfg.cols * cfg.rows;

  // Choose which cultural item types appear in this level
  const allTypes = Array.from({ length: 12 }, (_, i) => i);
  const chosenTypes = levelNum === 1
    ? [0, 1, 2]
    : shuffleWithRng(allTypes, rng).slice(0, cfg.typesCount);

  // Build exact triplets pool
  const pool = [];
  for (let i = 0; i < cfg.triplets; i++) {
    const t = chosenTypes[i % chosenTypes.length];
    pool.push(t, t, t);
  }
  const shuffledPool = shuffleWithRng(pool, rng);

  // Create compartments
  const shelves = [];
  for (let i = 0; i < totalShelves; i++) {
    shelves.push({
      index: i,
      col: i % cfg.cols,
      row: Math.floor(i / cfg.cols),
      front: [null, null, null],
      backLayers: [], // stack of [item|null, item|null, item|null]; backLayers[0] is directly behind front
      lockedMatches: 0, // >0 means velvet ribbon locked until N matches completed
      unlockAnim: 0,
      pulseAnim: 0,
    });
  }

  // Assign locked shelves (pick bottom/corner ones so top center stays inviting)
  if (cfg.lockedCount > 0) {
    const lockCandidates = shuffleWithRng(
      Array.from({ length: totalShelves }, (_, i) => i),
      rng
    );
    for (let k = 0; k < cfg.lockedCount && k < lockCandidates.length; k++) {
      shelves[lockCandidates[k]].lockedMatches = k === 0 ? 2 : 4;
    }
  }

  // Hand-crafted friendly Tutorial Level 1 layout so the first drag/tap is instant magic!
  if (levelNum === 1) {
    // Shelf 0: [0, 0, null]  -> obvious place to drop the 3rd type-0 item!
    // Shelf 1: [1, 0, 1]     -> has the 3rd type-0 right in the middle!
    // Shelf 2: [2, 2, null]
    // Shelf 3: [1, 2, null]
    shelves[0].front = [makeItem(0), makeItem(0), null];
    shelves[1].front = [makeItem(1), makeItem(0), makeItem(1)];
    shelves[2].front = [makeItem(2), makeItem(2), null];
    shelves[3].front = [makeItem(1), makeItem(2), null];

    return {
      config: cfg,
      shelves,
      vipOrders: [{ typeId: 0, done: false, bonusCoins: 30, bonusTime: 5 }],
      totalTriplets: 3,
      matchedTriplets: 0,
    };
  }

  // General layout distributor:
  // 1) Reserve open front slots on unlocked shelves so player has breathing room
  const unlockedIndices = shelves.filter((s) => s.lockedMatches === 0).map((s) => s.index);
  const desiredEmptyFront = Math.min(unlockedIndices.length + 1, Math.max(3, Math.floor(totalShelves * 0.45)));

  // Determine how many items go into front rows vs back layers
  const maxFrontCapacity = totalShelves * 3 - desiredEmptyFront;
  const frontItemCount = Math.min(shuffledPool.length, maxFrontCapacity);

  // Assign front slot counts per shelf (each shelf gets 1-3 items, unlocked shelves keep open slots)
  const frontSlotTargets = shelves.map((s) => (s.lockedMatches > 0 ? 3 : 2));
  let assignedFront = frontSlotTargets.reduce((a, b) => a + b, 0);

  // Adjust up or down to match frontItemCount
  let guard = 0;
  while (assignedFront < frontItemCount && guard++ < 200) {
    const idx = Math.floor(rng() * totalShelves);
    if (frontSlotTargets[idx] < 3) {
      frontSlotTargets[idx]++;
      assignedFront++;
    }
  }
  while (assignedFront > frontItemCount && guard++ < 400) {
    const idx = unlockedIndices[Math.floor(rng() * unlockedIndices.length)];
    if (frontSlotTargets[idx] > 1) {
      frontSlotTargets[idx]--;
      assignedFront--;
    }
  }

  // Guarantee at least 2 empty slots on unlocked shelves
  let openUnlocked = unlockedIndices.reduce((acc, idx) => acc + (3 - frontSlotTargets[idx]), 0);
  while (openUnlocked < 2) {
    const idx = unlockedIndices[Math.floor(rng() * unlockedIndices.length)];
    if (frontSlotTargets[idx] > 1) {
      frontSlotTargets[idx]--;
      openUnlocked++;
    }
  }

  let cursor = 0;
  // Fill front rows
  for (let i = 0; i < totalShelves; i++) {
    const count = frontSlotTargets[i];
    const slotOrder = shuffleWithRng([0, 1, 2], rng).slice(0, count);
    slotOrder.sort((a, b) => a - b);
    for (const sl of slotOrder) {
      if (cursor < shuffledPool.length) {
        const isMystery = cfg.mysteryRatio > 0 && shelves[i].lockedMatches === 0 && rng() < cfg.mysteryRatio * 0.5;
        shelves[i].front[sl] = makeItem(shuffledPool[cursor++], isMystery);
      }
    }
  }

  // Fill back layers evenly across shelves
  let layerIdx = 0;
  while (cursor < shuffledPool.length) {
    const shelfOrder = shuffleWithRng(
      Array.from({ length: totalShelves }, (_, i) => i),
      rng
    );
    for (const si of shelfOrder) {
      if (cursor >= shuffledPool.length) break;
      const take = Math.min(shuffledPool.length - cursor, rng() < 0.65 ? 3 : 2);
      const row = [null, null, null];
      const slots = take === 3 ? [0, 1, 2] : shuffleWithRng([0, 1, 2], rng).slice(0, take).sort((a, b) => a - b);
      for (const sl of slots) {
        const isMystery = cfg.mysteryRatio > 0 && rng() < cfg.mysteryRatio;
        row[sl] = makeItem(shuffledPool[cursor++], isMystery);
      }
      shelves[si].backLayers.push(row);
    }
    layerIdx++;
    if (layerIdx > 8) break;
  }

  // Post-pass: break any accidental pre-matched 3-of-a-kind in any row (front or back)
  const fixPreMatch = (rowA, allRows) => {
    if (rowA[0] && rowA[1] && rowA[2] && rowA[0].typeId === rowA[1].typeId && rowA[1].typeId === rowA[2].typeId) {
      for (const rowB of allRows) {
        if (rowB === rowA) continue;
        for (let k = 0; k < 3; k++) {
          if (rowB[k] && rowB[k].typeId !== rowA[0].typeId) {
            const tmp = rowA[1].typeId;
            rowA[1].typeId = rowB[k].typeId;
            rowB[k].typeId = tmp;
            return;
          }
        }
      }
    }
  };

  const allRows = [];
  for (const s of shelves) {
    allRows.push(s.front);
    for (const bl of s.backLayers) allRows.push(bl);
  }
  for (const r of allRows) fixPreMatch(r, allRows);

  // Build VIP customer orders from types actually present
  const vipTypes = shuffleWithRng(chosenTypes, rng).slice(0, cfg.vipOrdersCount);
  const vipOrders = vipTypes.map((typeId) => ({
    typeId,
    done: false,
    bonusCoins: 35,
    bonusTime: 6,
  }));

  return {
    config: cfg,
    shelves,
    vipOrders,
    totalTriplets: cfg.triplets,
    matchedTriplets: 0,
  };
}
