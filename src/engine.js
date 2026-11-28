/**
 * Core Shelf Triple-Sort Gameplay Engine
 *
 * Features:
 *  - Silky Drag & Drop AND Tap-to-Select/Move dual controls
 *  - Multi-layer depth promotion (spring pop-in when a shelf clears)
 *  - Locked velvet shelves + Mystery "?" silhouette reveal
 *  - Combo streak gauge & FEVER x2 mode
 *  - VIP Customer Order bonuses (+coins & +time)
 *  - 4 Commercial Boosters: Magnet (Auto-Match), Shuffle, Freeze (+25s), Undo
 *  - Revive recovery (+60s + Auto-Clear 1 triplet)
 *  - Deadlock / Win / Time-Out detection
 */

import { generateLevel } from './levels.js';

export class GameEngine {
  constructor({ renderer, vfx, audio, getRegion, getUnlockedDecos, callbacks }) {
    this.renderer = renderer;
    this.vfx = vfx;
    this.audio = audio;
    this.getRegion = getRegion;
    this.getUnlockedDecos = getUnlockedDecos;
    this.cb = callbacks;

    this.state = null;
    this.running = false;
    this.paused = false;
    this.lastTs = 0;
    this.elapsed = 0;
    this.hitStopTimer = 0;
    this.lastTickSec = -1;

    this._bindInput();
  }

  startLevel(levelNum) {
    const levelData = generateLevel(levelNum);
    this.state = {
      ...levelData,
      timeLeft: levelData.config.timeSec,
      maxTime: levelData.config.timeSec,
      freezeTimeLeft: 0,
      score: 0,
      earnedCoins: 0,
      combo: 0,
      maxCombo: 0,
      comboTimer: 0,
      comboMaxTime: 4.8,
      feverActive: false,
      dragging: null,
      selected: null,
      hoverTarget: null,
      history: [],
      status: 'playing', // playing | won | failed_time | failed_stuck
      busyCount: 0,
      tutorialHint: levelNum === 1 ? { fromShelf: 1, fromSlot: 1, toShelf: 0, toSlot: 2 } : null,
      movesCount: 0,
    };

    this.lastTickSec = -1;
    this.audio.setFever(false);
    this.vfx.particles = [];
    this.vfx.rings = [];
    this.vfx.merges = [];
    this.vfx.flightItems = [];
    this.vfx.floatTexts = [];
    this.paused = false;
    this.running = true;

    this._emitHud();
    if (!this._rafId) {
      this.lastTs = performance.now();
      this._rafId = requestAnimationFrame((ts) => this._loop(ts));
    }
  }

  setPaused(p) {
    this.paused = p;
  }

  _loop(ts) {
    this._rafId = requestAnimationFrame((t) => this._loop(t));
    const rawDt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    if (!this.state) return;

    this.elapsed += rawDt;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.renderer.render(this.state, this.vfx, this.getRegion(), this.getUnlockedDecos(), this.elapsed);
      return;
    }

    const dt = this.paused ? 0 : rawDt;
    this._update(dt);
    this.renderer.render(this.state, this.vfx, this.getRegion(), this.getUnlockedDecos(), this.elapsed);
  }

  _update(dt) {
    const st = this.state;
    if (!st) return;

    // Update spring animations on all items & shelves
    for (const shelf of st.shelves) {
      if (shelf.pulseAnim > 0) {
        shelf.pulseAnim = Math.max(0, shelf.pulseAnim - dt * 2.5);
      }
      for (const it of shelf.front) {
        if (!it) continue;
        if (Math.abs(it.scale - 1) > 0.005) {
          it.scale += (1 - it.scale) * Math.min(1, dt * 14);
        } else {
          it.scale = 1;
        }
        if (Math.abs(it.offsetY) > 0.2) {
          it.offsetY *= Math.pow(0.08, dt * 3);
        } else {
          it.offsetY = 0;
        }
      }
    }

    this.vfx.update(dt, st.feverActive, st.freezeTimeLeft > 0);

    if (st.status !== 'playing' || dt === 0) return;

    // Freeze timer & countdown
    if (st.freezeTimeLeft > 0) {
      st.freezeTimeLeft = Math.max(0, st.freezeTimeLeft - dt);
    } else if (st.movesCount > 0 || st.config.level > 1) {
      // On level 1, don't stress player until first move
      st.timeLeft = Math.max(0, st.timeLeft - dt);
      const secInt = Math.ceil(st.timeLeft);
      if (secInt <= 12 && secInt > 0 && secInt !== this.lastTickSec) {
        this.lastTickSec = secInt;
        this.audio.playTick();
      }
      if (st.timeLeft <= 0 && st.busyCount === 0) {
        st.status = 'failed_time';
        this.audio.playFail();
        this._emitHud();
        this.cb.onLevelFail('time', st);
        return;
      }
    }

    // Combo decay timer
    if (st.combo > 0) {
      st.comboTimer = Math.max(0, st.comboTimer - dt);
      if (st.comboTimer <= 0) {
        st.combo = 0;
        if (st.feverActive) {
          st.feverActive = false;
          this.audio.setFever(false);
        }
      }
    }

    this._emitHud();
  }

  _bindInput() {
    const canvas = this.renderer.canvas;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const pt = e.touches ? e.touches[0] || e.changedTouches[0] : e;
      return {
        x: pt.clientX - rect.left,
        y: pt.clientY - rect.top,
      };
    };

    const onDown = (e) => {
      if (!this.state || this.state.status !== 'playing' || this.paused) return;
      e.preventDefault();
      this.audio.unlock();
      const pos = getPos(e);
      const hit = this._hitTestSlot(pos.x, pos.y);
      if (!hit) {
        this.state.selected = null;
        return;
      }

      const shelf = this.state.shelves[hit.shelfIndex];
      if (shelf.lockedMatches > 0) {
        this.audio.playInvalid();
        shelf.pulseAnim = 0.8;
        return;
      }

      const item = shelf.front[hit.slotIndex];

      // Case A: Tapping an empty slot while an item is already selected -> smooth arc move!
      if (!item && this.state.selected) {
        const sel = this.state.selected;
        this.state.selected = null;
        this._executeMove(sel.shelfIndex, sel.slotIndex, hit.shelfIndex, hit.slotIndex, true);
        return;
      }

      // Case B: Tapping an item -> begin drag (and treat short tap as selection toggle)
      if (item) {
        if (item.mystery) {
          // Mystery items can still be moved? Even better: moving any neighbor reveals them,
          // OR tapping them wiggles them? Let's allow moving mystery items once revealed,
          // or if ALL visible items are mystery, let player move them freely!
          // Actually in top Goods Sort games, you CAN grab mystery items OR they reveal when sibling moves;
          // letting them reveal as soon as you grab a neighbor OR pick them up feels way less frustrating!
          item.mystery = false;
          this.audio.playMysteryReveal();
          const slotBox = this.renderer.layout.compartments[hit.shelfIndex].slots[hit.slotIndex];
          this.vfx.spawnDustPuff(slotBox.cx, slotBox.cy, '#FFE98A');
        }
        this.audio.playPick();
        this.state.dragging = {
          item,
          fromShelf: hit.shelfIndex,
          fromSlot: hit.slotIndex,
          startX: pos.x,
          startY: pos.y,
          x: pos.x,
          y: pos.y,
          lastX: pos.x,
          tilt: 0,
          movedDist: 0,
        };
        this.state.hoverTarget = null;
      }
    };

    const onMove = (e) => {
      if (!this.state || !this.state.dragging) return;
      e.preventDefault();
      const pos = getPos(e);
      const d = this.state.dragging;
      const dx = pos.x - d.lastX;
      d.movedDist += Math.hypot(pos.x - d.x, pos.y - d.y);
      d.lastX = d.x;
      d.x = pos.x;
      d.y = pos.y;
      // Smooth velocity-driven tilt
      const targetTilt = Math.max(-0.26, Math.min(0.26, dx * 0.022));
      d.tilt += (targetTilt - d.tilt) * 0.35;

      this.state.hoverTarget = this._findBestDropTarget(pos.x, pos.y, d.fromShelf, d.fromSlot);
    };

    const onUp = (e) => {
      if (!this.state || !this.state.dragging) return;
      e.preventDefault();
      const d = this.state.dragging;
      const target = this.state.hoverTarget;
      this.state.dragging = null;
      this.state.hoverTarget = null;

      // Tap gesture (barely dragged) -> toggle selection for effortless one-hand tap-to-move!
      if (d.movedDist < 12) {
        if (this.state.selected && this.state.selected.item.uid === d.item.uid) {
          this.state.selected = null;
        } else {
          this.state.selected = {
            item: d.item,
            shelfIndex: d.fromShelf,
            slotIndex: d.fromSlot,
          };
        }
        return;
      }

      if (target && (target.shelfIndex !== d.fromShelf || target.slotIndex !== d.fromSlot)) {
        this.state.selected = null;
        this._executeMove(d.fromShelf, d.fromSlot, target.shelfIndex, target.slotIndex, false);
      } else {
        // Spring back home
        this.audio.playDrop();
        d.item.scale = 1.18;
      }
    };

    canvas.addEventListener('pointerdown', onDown, { passive: false });
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp, { passive: false });
    window.addEventListener('pointercancel', onUp, { passive: false });
  }

  _hitTestSlot(px, py) {
    const layout = this.renderer.layout;
    if (!layout) return null;
    for (const comp of layout.compartments) {
      if (px >= comp.x && px <= comp.x + comp.w && py >= comp.y && py <= comp.y + comp.h) {
        let bestSlot = 0;
        let bestDist = Infinity;
        for (const s of comp.slots) {
          const dist = Math.abs(px - s.cx);
          if (dist < bestDist) {
            bestDist = dist;
            bestSlot = s.slotIndex;
          }
        }
        return { shelfIndex: comp.index, slotIndex: bestSlot };
      }
    }
    return null;
  }

  _findBestDropTarget(px, py, fromShelf, fromSlot) {
    const layout = this.renderer.layout;
    if (!layout) return null;
    // Allow generous magnetic snap radius around compartments
    for (const comp of layout.compartments) {
      const shelf = this.state.shelves[comp.index];
      if (shelf.lockedMatches > 0) continue;
      if (px >= comp.x - 14 && px <= comp.x + comp.w + 14 && py >= comp.y - 16 && py <= comp.y + comp.h + 16) {
        // Prefer nearest empty slot in this compartment
        let best = null;
        let bestDist = Infinity;
        for (const s of comp.slots) {
          const isEmpty = shelf.front[s.slotIndex] === null;
          const isSelf = comp.index === fromShelf && s.slotIndex === fromSlot;
          if (isEmpty || isSelf) {
            const dist = Math.abs(px - s.cx);
            if (dist < bestDist) {
              bestDist = dist;
              best = { shelfIndex: comp.index, slotIndex: s.slotIndex };
            }
          }
        }
        return best;
      }
    }
    return null;
  }

  _executeMove(fromShelfIdx, fromSlotIdx, toShelfIdx, toSlotIdx, animateArc) {
    const st = this.state;
    const fromShelf = st.shelves[fromShelfIdx];
    const toShelf = st.shelves[toShelfIdx];
    const item = fromShelf.front[fromSlotIdx];
    if (!item || toShelf.front[toSlotIdx] !== null || toShelf.lockedMatches > 0) return;

    // Record undo snapshot (only simple non-match moves)
    st.history.push({
      fromShelf: fromShelfIdx,
      fromSlot: fromSlotIdx,
      toShelf: toShelfIdx,
      toSlot: toSlotIdx,
      itemUid: item.uid,
    });
    if (st.history.length > 20) st.history.shift();

    fromShelf.front[fromSlotIdx] = null;
    st.movesCount++;
    st.tutorialHint = null;

    // Reveal any mystery items left on the source shelf!
    this._revealShelfMysteries(fromShelf);

    const finalizeLanding = () => {
      toShelf.front[toSlotIdx] = item;
      item.scale = 1.24;
      item.offsetY = -6;
      this.audio.playDrop();

      const slotBox = this.renderer.layout.compartments[toShelfIdx].slots[toSlotIdx];
      this.vfx.spawnDustPuff(slotBox.cx, slotBox.cy + 14);

      // Promote source shelf if it just became completely empty
      this._checkAndPromoteShelf(fromShelf);
      // Check triple match on target shelf
      this._checkTripleMatch(toShelf);
      // Check potential deadlock after moves settle
      this._checkGameEndState();
    };

    if (animateArc && this.renderer.layout) {
      const sBox = this.renderer.layout.compartments[fromShelfIdx].slots[fromSlotIdx];
      const tBox = this.renderer.layout.compartments[toShelfIdx].slots[toSlotIdx];
      st.busyCount++;
      this.vfx.addFlightItem(item.typeId, sBox.cx, sBox.cy, tBox.cx, tBox.cy, 0.2, () => {
        st.busyCount = Math.max(0, st.busyCount - 1);
        finalizeLanding();
      });
    } else {
      finalizeLanding();
    }
  }

  _revealShelfMysteries(shelf) {
    const comp = this.renderer.layout?.compartments[shelf.index];
    let revealed = false;
    shelf.front.forEach((it, idx) => {
      if (it && it.mystery) {
        it.mystery = false;
        it.scale = 1.25;
        revealed = true;
        if (comp) {
          this.vfx.spawnDustPuff(comp.slots[idx].cx, comp.slots[idx].cy, '#FFE88A');
        }
      }
    });
    if (revealed) this.audio.playMysteryReveal();
  }

  _checkAndPromoteShelf(shelf) {
    if (shelf.front[0] === null && shelf.front[1] === null && shelf.front[2] === null) {
      if (shelf.backLayers.length > 0) {
        const nextRow = shelf.backLayers.shift();
        shelf.front = nextRow;
        for (const it of shelf.front) {
          if (it) {
            it.scale = 0.62;
            it.offsetY = -16;
          }
        }
        shelf.pulseAnim = 0.7;
        this.audio.playBackRowPop();
      }
    }
  }

  _checkTripleMatch(shelf) {
    const [a, b, c] = shelf.front;
    if (!a || !b || !c) return false;
    if (a.typeId !== b.typeId || b.typeId !== c.typeId) return false;

    const st = this.state;
    const typeId = a.typeId;
    const comp = this.renderer.layout.compartments[shelf.index];
    const centerX = comp.x + comp.w / 2;
    const centerY = comp.y + comp.h * 0.52;

    const mergeList = [0, 1, 2].map((s) => ({
      typeId,
      sx: comp.slots[s].cx,
      sy: comp.slots[s].cy,
    }));

    // Remove immediately from logical front slots and clear undo history (cannot undo a completed match)
    shelf.front = [null, null, null];
    st.history = [];
    st.busyCount++;

    this.vfx.addMergeAnimation(mergeList, centerX, centerY, () => {
      st.busyCount = Math.max(0, st.busyCount - 1);
      this._onTripletCleared(typeId, centerX, centerY, shelf);
    });
    return true;
  }

  _onTripletCleared(typeId, cx, cy, sourceShelf = null) {
    const st = this.state;
    const region = this.getRegion();
    const itemMeta = region.items[typeId] || region.items[0];

    // Increment combo & check Fever Mode!
    st.combo += 1;
    st.maxCombo = Math.max(st.maxCombo, st.combo);
    st.comboTimer = st.comboMaxTime;
    if (st.combo >= 4 && !st.feverActive) {
      st.feverActive = true;
      this.audio.setFever(true);
    }

    st.matchedTriplets += 1;
    const mult = st.feverActive ? 2 : 1;
    const scoreGain = (100 + (st.combo - 1) * 35) * mult;
    const coinGain = (8 + Math.min(12, st.combo * 2)) * mult;
    st.score += scoreGain;
    st.earnedCoins += coinGain;

    // Notify collection tracker
    if (this.cb.onItemMatched) this.cb.onItemMatched(region.id, typeId);

    // Hit-stop on high combos for juicy weight!
    if (st.combo >= 3) {
      this.hitStopTimer = 0.032;
    }

    this.audio.playMatch(st.combo);

    // Regional callout text
    const callouts = region.callouts;
    const callout = callouts[Math.min(callouts.length - 1, st.combo - 1)];

    // Coin HUD target position (top right inside canvas coords)
    const coinTarget = { x: this.renderer.width - 54, y: 12 };
    this.vfx.spawnMatchBurst(
      cx,
      cy,
      itemMeta.color,
      st.combo,
      callout,
      coinTarget,
      st.feverActive ? 7 : 4,
      () => {
        this.audio.playCoin();
        if (this.cb.onCoinTick) this.cb.onCoinTick(Math.ceil(coinGain / (st.feverActive ? 7 : 4)));
      }
    );

    // Check VIP Customer Orders
    for (const order of st.vipOrders) {
      if (!order.done && order.typeId === typeId) {
        order.done = true;
        st.earnedCoins += order.bonusCoins;
        st.timeLeft = Math.min(st.maxTime + 30, st.timeLeft + order.bonusTime);
        this.audio.playVipComplete();
        this.vfx.spawnFloatingNotice(
          cx,
          cy - 44,
          `VIP +${order.bonusCoins}G  +${order.bonusTime}s`,
          '#FFE97A'
        );
        if (this.cb.onCoinTick) this.cb.onCoinTick(order.bonusCoins);
        break;
      }
    }

    // Decrement locked shelves!
    for (const s of st.shelves) {
      if (s.lockedMatches > 0) {
        s.lockedMatches -= 1;
        if (s.lockedMatches === 0) {
          const b = this.renderer.layout.compartments[s.index];
          this.audio.playUnlock();
          this.vfx.spawnUnlockBurst(b.x + b.w / 2, b.y + b.h / 2);
        }
      }
    }

    // Promote source shelf back-row
    if (sourceShelf) {
      this._checkAndPromoteShelf(sourceShelf);
    }
    // Also promote any other empty shelf (e.g. from Magnet booster)
    for (const s of st.shelves) {
      this._checkAndPromoteShelf(s);
    }

    this._emitHud();
    this._checkGameEndState();
  }

  _checkGameEndState() {
    const st = this.state;
    if (!st || st.status !== 'playing' || st.busyCount > 0) return;

    // Win check: zero items remaining anywhere!
    let remaining = 0;
    let emptyUnlockedSlots = 0;
    for (const s of st.shelves) {
      for (const it of s.front) {
        if (it) remaining++;
        else if (s.lockedMatches === 0) emptyUnlockedSlots++;
      }
      for (const bl of s.backLayers) {
        for (const it of bl) if (it) remaining++;
      }
    }

    if (remaining === 0) {
      st.status = 'won';
      // Check deco +10% bonus
      const hasBonusDeco = this.getUnlockedDecos().some(
        (d) => d.endsWith('_cat') || d.endsWith('_bell')
      );
      const timeBonus = Math.floor(st.timeLeft * 0.5);
      let totalReward = st.config.baseReward + st.earnedCoins + timeBonus;
      if (hasBonusDeco) totalReward = Math.round(totalReward * 1.1);
      st.finalReward = totalReward;
      this.audio.playWin();
      this._emitHud();
      setTimeout(() => {
        if (this.state === st && st.status === 'won') {
          this.cb.onLevelWin(st);
        }
      }, 420);
      return;
    }

    // Deadlock check: 0 open slots on unlocked shelves!
    if (emptyUnlockedSlots === 0) {
      st.status = 'failed_stuck';
      this.audio.playFail();
      this._emitHud();
      setTimeout(() => {
        if (this.state === st && st.status === 'failed_stuck') {
          this.cb.onLevelFail('stuck', st);
        }
      }, 360);
    }
  }

  // ==================== COMMERCIAL BOOSTERS ====================

  /**
   * Booster 1: Magnet Auto-Match (Finds 3 identical items anywhere & auto-clears them!)
   */
  useMagnet() {
    const st = this.state;
    if (!st || st.status !== 'playing') return false;

    // Prefer a type that is on a VIP order or already has >=2 on front shelves
    const occurrences = new Map();
    const record = (shelfIdx, layerIdx, slotIdx, item) => {
      if (!item) return;
      if (!occurrences.has(item.typeId)) occurrences.set(item.typeId, []);
      occurrences.get(item.typeId).push({ shelfIdx, layerIdx, slotIdx, item });
    };

    for (const s of st.shelves) {
      s.front.forEach((it, sl) => record(s.index, -1, sl, it));
      s.backLayers.forEach((row, li) => row.forEach((it, sl) => record(s.index, li, sl, it)));
    }

    let chosenList = null;
    // Prefer unlocked front-heavy triplets
    let bestScore = -1;
    for (const [typeId, list] of occurrences.entries()) {
      if (list.length < 3) continue;
      // Sort list so front unlocked items are picked first
      list.sort((a, b) => {
        const aScore = (a.layerIdx === -1 ? 0 : 10 + a.layerIdx) + (st.shelves[a.shelfIdx].lockedMatches > 0 ? 50 : 0);
        const bScore = (b.layerIdx === -1 ? 0 : 10 + b.layerIdx) + (st.shelves[b.shelfIdx].lockedMatches > 0 ? 50 : 0);
        return aScore - bScore;
      });
      const vipBoost = st.vipOrders.some((o) => !o.done && o.typeId === typeId) ? 50 : 0;
      const frontCount = list.slice(0, 3).filter((x) => x.layerIdx === -1).length;
      const sc = vipBoost + frontCount * 10;
      if (sc > bestScore) {
        bestScore = sc;
        chosenList = list.slice(0, 3);
      }
    }

    if (!chosenList) return false;

    const mergeList = [];
    const targetX = this.renderer.width / 2;
    const targetY = this.renderer.height * 0.42;

    for (const pick of chosenList) {
      const shelf = st.shelves[pick.shelfIdx];
      const comp = this.renderer.layout.compartments[pick.shelfIdx];
      const slot = comp.slots[pick.slotIdx];
      mergeList.push({
        typeId: pick.item.typeId,
        sx: slot.cx,
        sy: pick.layerIdx === -1 ? slot.cy : slot.backCy,
      });
      if (pick.layerIdx === -1) {
        shelf.front[pick.slotIdx] = null;
      } else {
        shelf.backLayers[pick.layerIdx][pick.slotIdx] = null;
      }
    }

    // Clean out any completely empty back layers
    for (const s of st.shelves) {
      s.backLayers = s.backLayers.filter((row) => row.some((x) => x !== null));
    }

    st.selected = null;
    st.history = [];
    st.busyCount++;
    this.vfx.addMergeAnimation(mergeList, targetX, targetY, () => {
      st.busyCount = Math.max(0, st.busyCount - 1);
      this._onTripletCleared(chosenList[0].item.typeId, targetX, targetY, null);
    });
    return true;
  }

  /**
   * Booster 2: Whirlwind Shuffle (Redistributes all item types cleanly while keeping slot structure)
   */
  useShuffle() {
    const st = this.state;
    if (!st || st.status !== 'playing') return false;

    const refs = [];
    const types = [];
    for (const s of st.shelves) {
      for (let i = 0; i < 3; i++) {
        if (s.front[i]) {
          refs.push(s.front[i]);
          types.push(s.front[i].typeId);
        }
      }
      for (const bl of s.backLayers) {
        for (let i = 0; i < 3; i++) {
          if (bl[i]) {
            refs.push(bl[i]);
            types.push(bl[i].typeId);
          }
        }
      }
    }
    if (refs.length < 3) return false;

    // Fisher-Yates shuffle
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    refs.forEach((it, idx) => {
      it.typeId = types[idx];
      it.scale = 0.5;
      it.mystery = false;
    });

    // Avoid accidental instant pre-match on front rows
    for (const s of st.shelves) {
      const [a, b, c] = s.front;
      if (a && b && c && a.typeId === b.typeId && b.typeId === c.typeId) {
        const swapRef = refs.find((r) => r.typeId !== a.typeId);
        if (swapRef) {
          const tmp = b.typeId;
          b.typeId = swapRef.typeId;
          swapRef.typeId = tmp;
        }
      }
    }

    st.selected = null;
    st.history = [];
    this.audio.playShuffle();
    this.vfx.triggerShake(4, 0.25);
    this.vfx.triggerFlash(0.16, '#FFF2C6');
    return true;
  }

  /**
   * Booster 3: Time Freeze (+25s icy pause)
   */
  useFreeze() {
    const st = this.state;
    if (!st || st.status !== 'playing') return false;
    st.freezeTimeLeft += 25;
    this.audio.playFreeze();
    this.vfx.spawnFloatingNotice(this.renderer.width / 2, this.renderer.height * 0.3, '❄️ +25s FREEZE!', '#B8F2FF');
    this._emitHud();
    return true;
  }

  /**
   * Booster 4: Undo last move
   */
  useUndo() {
    const st = this.state;
    if (!st || st.status !== 'playing' || st.history.length === 0) return false;
    const last = st.history.pop();
    const toShelf = st.shelves[last.toShelf];
    const fromShelf = st.shelves[last.fromShelf];
    const item = toShelf.front[last.toSlot];
    if (!item || item.uid !== last.itemUid || fromShelf.front[last.fromSlot] !== null) {
      return false;
    }

    toShelf.front[last.toSlot] = null;
    const sBox = this.renderer.layout.compartments[last.toShelf].slots[last.toSlot];
    const tBox = this.renderer.layout.compartments[last.fromShelf].slots[last.fromSlot];
    st.busyCount++;
    this.audio.playPick();
    this.vfx.addFlightItem(item.typeId, sBox.cx, sBox.cy, tBox.cx, tBox.cy, 0.18, () => {
      st.busyCount = Math.max(0, st.busyCount - 1);
      fromShelf.front[last.fromSlot] = item;
      item.scale = 1.15;
      this.audio.playDrop();
    });
    return true;
  }

  /**
   * High-Conversion Failure Revive (+60s + Auto-Clear 1 triplet to break any deadlock!)
   */
  reviveLevel() {
    const st = this.state;
    if (!st) return;
    st.status = 'playing';
    st.timeLeft = Math.max(st.timeLeft + 60, 60);
    this.lastTickSec = -1;
    this.paused = false;
    this._emitHud();
    this.useMagnet();
  }

  _emitHud() {
    if (this.cb.onHudUpdate && this.state) {
      this.cb.onHudUpdate(this.state);
    }
  }
}
