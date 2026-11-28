/**
 * Main Application Controller
 * Connects GameEngine, ShelfRenderer, VFXSystem, SoundEngine, AdManager,
 * Multi-Region Packaging (CN / JP / US), Persistence, Lucky Wheel, Gallery & Shop Deco.
 */

import { REGIONS } from './regions.js';
import { SoundEngine } from './audio.js';
import { AdManager } from './ads.js';
import { VFXSystem } from './vfx.js';
import { ShelfRenderer } from './renderer.js';
import { GameEngine } from './engine.js';

const SAVE_KEY = 'cozy_shelf_iaa_v1';

const DEFAULT_SAVE = {
  region: 'cn',
  level: 1,
  coins: 120,
  boosters: { magnet: 2, shuffle: 2, freeze: 1, undo: 2 },
  collection: { cn: {}, jp: {}, us: {} },
  unlockedDecos: [],
  freeSpinDate: '',
};

const WHEEL_SLICES = [
  { label: '+80🪙', type: 'coins', val: 80, color: '#E85D4A' },
  { label: '🧲 ×1', type: 'magnet', val: 1, color: '#F2A92C' },
  { label: '+150🪙', type: 'coins', val: 150, color: '#45A86E' },
  { label: '🌀 ×1', type: 'shuffle', val: 1, color: '#498CE0' },
  { label: '+250🪙', type: 'coins', val: 250, color: '#D4579A' },
  { label: '❄️ ×1', type: 'freeze', val: 1, color: '#39A8B8' },
];

class App {
  constructor() {
    this.save = this._loadSave();
    this.audio = new SoundEngine();
    this.vfx = new VFXSystem();
    this.canvas = document.getElementById('gameCanvas');
    this.stageWrap = document.getElementById('stageWrap');
    this.renderer = new ShelfRenderer(this.canvas);
    this.wheelAngle = 0;
    this.wheelSpinning = false;
    this.activeAdCancel = null;

    this.ads = new AdManager({
      onTelemetryChange: (stats) => this._renderTelemetry(stats),
      onOpenAdModal: (opts) => this._openSimulatedAd(opts),
    });

    this.engine = new GameEngine({
      renderer: this.renderer,
      vfx: this.vfx,
      audio: this.audio,
      getRegion: () => REGIONS[this.save.region],
      getUnlockedDecos: () => this.save.unlockedDecos,
      callbacks: {
        onHudUpdate: (st) => this._syncHud(st),
        onCoinTick: (delta) => this._addCoinsAnimated(delta),
        onItemMatched: (regId, typeId) => this._recordCollection(regId, typeId),
        onLevelWin: (st) => this._showWinModal(st),
        onLevelFail: (reason, st) => this._showFailModal(reason, st),
      },
    });

    this._bindDom();
    this._handleResize();
    window.addEventListener('resize', () => this._handleResize());

    // Periodic realistic banner impression refresh every 35s
    setInterval(() => this.ads.tickBannerImpression(), 35000);

    // Initialize region assets & UI
    this.applyRegion(this.save.region, true);
  }

  _loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_SAVE,
          ...parsed,
          boosters: { ...DEFAULT_SAVE.boosters, ...(parsed.boosters || {}) },
          collection: {
            cn: {},
            jp: {},
            us: {},
            ...(parsed.collection || {}),
          },
          unlockedDecos: Array.isArray(parsed.unlockedDecos) ? parsed.unlockedDecos : [],
        };
      }
    } catch (_) {}
    return structuredClone(DEFAULT_SAVE);
  }

  _persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch (_) {}
  }

  _handleResize() {
    const rect = this.stageWrap.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(320, Math.floor(rect.height));
    this.renderer.resize(w, h);
    this.vfx.resize(w, h);
  }

  async applyRegion(regionId, isBoot = false) {
    if (!REGIONS[regionId]) return;
    this.save.region = regionId;
    this._persist();

    const reg = REGIONS[regionId];
    document.body.setAttribute('data-region', regionId);
    document.title = `${reg.gameTitle} · ${reg.gameSubtitle}`;

    // Background image
    const bgLayer = document.getElementById('bgLayer');
    bgLayer.style.backgroundImage = `url("${reg.background}")`;

    this.audio.setRegion(regionId);
    this.ads.setRegion(regionId);
    this.vfx.setAmbientType(reg.palette.ambientType);

    // Load region icons & background into Canvas renderer
    await this.renderer.loadRegionAssets(regionId, reg);

    // Clear previous region's transient quip so switching language updates speech bubble immediately
    this._mascotQuipUntil = 0;

    // Update all localized labels + 3D Mascot Shopkeeper!
    document.getElementById('hudFlag').textContent = reg.flag;
    document.getElementById('mascotImg').src = reg.mascot;
    document.getElementById('heroMascotImg').src = reg.mascot;
    document.getElementById('mascotName').textContent = reg.mascotName;
    document.getElementById('startMarketTag').textContent = reg.marketTag;
    document.getElementById('startTitle').textContent = reg.gameTitle;
    document.getElementById('startSub').textContent = reg.gameSubtitle;
    document.getElementById('btnStartGame').textContent =
      this.save.level > 1 ? `${reg.ui.continueBtn} (${reg.ui.levelPrefix}${this.save.level}${reg.ui.levelSuffix})` : reg.ui.playBtn;
    document.getElementById('vipTitle').textContent = reg.ui.orderTitle;
    document.getElementById('adBannerCopy').textContent = reg.ui.bannerText;

    const noAdsBtn = document.getElementById('btnNoAdsQuick');
    noAdsBtn.classList.toggle('hidden', !reg.adPacing.showIapOffer || this.ads.noAdsPurchased);
    noAdsBtn.textContent = regionId === 'jp' ? '広告オフ ¥650' : 'No Ads $4.99';

    // Booster labels
    document.getElementById('nameMagnet').textContent = reg.ui.boosters.magnet.name;
    document.getElementById('nameShuffle').textContent = reg.ui.boosters.shuffle.name;
    document.getElementById('nameFreeze').textContent = reg.ui.boosters.freeze.name;
    document.getElementById('nameUndo').textContent = reg.ui.boosters.undo.name;

    // Meta labels
    document.getElementById('lblWheel').textContent = regionId === 'cn' ? '转盘' : regionId === 'jp' ? '福引き' : 'Spin';
    document.getElementById('lblGallery').textContent = regionId === 'cn' ? '图鉴' : regionId === 'jp' ? '図鑑' : 'Gallery';
    document.getElementById('lblShop').textContent = regionId === 'cn' ? '装扮' : regionId === 'jp' ? 'デコ' : 'Decor';

    // Start showcase icons (first 4 iconic treats of this region!)
    const showcase = document.getElementById('startShowcase');
    showcase.innerHTML = [0, 1, 2, 3]
      .map((i) => `<img src="assets/items/${regionId}/${i}.png" alt="${reg.items[i].name}" />`)
      .join('');

    // Sync active buttons across all 3 region switchers
    document.querySelectorAll('[data-reg]').forEach((el) => {
      el.classList.toggle('active', el.dataset.reg === regionId);
    });

    this._renderBoosterBadges();
    this._renderCoinHud();
    this._renderWheelDot();

    // Start (or keep) current level rendered behind splash!
    if (isBoot) {
      this.engine.startLevel(this.save.level);
      this.engine.setPaused(true);
    } else if (this.engine.state) {
      this._syncHud(this.engine.state);
    }
  }

  _bindDom() {
    // Start button
    document.getElementById('btnStartGame').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playPick();
      document.getElementById('overlayStart').classList.remove('active');
      this.engine.setPaused(false);
    });

    // Region switchers (Start screen, bottom bar, inspector)
    document.querySelectorAll('[data-reg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playPick();
        this.applyRegion(btn.dataset.reg, false);
      });
    });

    // Audio toggle
    document.getElementById('btnAudio').addEventListener('click', (e) => {
      const sfx = this.audio.toggleSfx();
      this.audio.toggleBgm();
      e.currentTarget.textContent = sfx ? '🔊' : '🔇';
    });

    // Boosters
    document.querySelectorAll('.booster-btn').forEach((btn) => {
      btn.addEventListener('click', () => this._onBoosterClick(btn.dataset.booster));
    });

    // Meta modals
    document.getElementById('btnWheel').addEventListener('click', () => this._openWheelModal());
    document.getElementById('btnGallery').addEventListener('click', () => this._openGalleryModal());
    document.getElementById('btnShop').addEventListener('click', () => this._openShopModal());
    document.getElementById('btnInspector').addEventListener('click', () => {
      this.engine.setPaused(true);
      this._renderTelemetry({
        ...this.ads.stats,
        revenue: this.ads.getEstimatedRevenue(),
        noAdsPurchased: this.ads.noAdsPurchased,
      });
      document.getElementById('overlayInspector').classList.add('active');
    });

    // Modal close buttons
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.close).classList.remove('active');
        if (!document.getElementById('overlayStart').classList.contains('active')) {
          this.engine.setPaused(false);
        }
      });
    });

    // Hybrid IAP No-Ads quick demo button
    document.getElementById('btnNoAdsQuick').addEventListener('click', () => {
      this.ads.enableNoAdsIap(4.99);
      document.getElementById('adBannerBar').classList.add('hidden');
      this.audio.playWin();
      this.vfx.spawnFloatingNotice(this.renderer.width / 2, this.renderer.height * 0.35, '✨ NO ADS UNLOCKED!', '#FFE77A');
    });

    // Win modal actions
    document.getElementById('btnWinDouble').addEventListener('click', async () => {
      const st = this.engine.state;
      const reg = REGIONS[this.save.region];
      const ok = await this.ads.showRewarded('win_double_coins', `${reg.ui.claimDouble} (+${st.finalReward * 2}🪙)`);
      if (ok) {
        this._completeLevelAdvance(st.finalReward * 2);
      }
    });

    document.getElementById('btnWinNormal').addEventListener('click', () => {
      const st = this.engine.state;
      this._completeLevelAdvance(st.finalReward);
    });

    // Fail modal actions
    document.getElementById('btnFailReviveAd').addEventListener('click', async () => {
      const reg = REGIONS[this.save.region];
      const ok = await this.ads.showRewarded('fail_revive', reg.ui.reviveAdBtn);
      if (ok) {
        document.getElementById('overlayFail').classList.remove('active');
        this.engine.reviveLevel();
      }
    });

    document.getElementById('btnFailReviveCoin').addEventListener('click', () => {
      if (this.save.coins < 100) {
        this.audio.playInvalid();
        return;
      }
      this.save.coins -= 100;
      this._persist();
      this._renderCoinHud();
      document.getElementById('overlayFail').classList.remove('active');
      this.engine.reviveLevel();
    });

    document.getElementById('btnFailRetry').addEventListener('click', () => {
      document.getElementById('overlayFail').classList.remove('active');
      this.engine.startLevel(this.save.level);
    });

    // Lucky Wheel spin
    document.getElementById('btnSpinWheel').addEventListener('click', () => this._onSpinWheel());

    // Inspector level jumpers
    document.querySelectorAll('.lvl-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const lvl = Number(chip.dataset.lvl);
        this.save.level = lvl;
        this._persist();
        document.getElementById('overlayInspector').classList.remove('active');
        document.getElementById('overlayStart').classList.remove('active');
        this.engine.startLevel(lvl);
      });
    });

    document.getElementById('btnResetProgress').addEventListener('click', () => {
      this.save.coins += 500;
      this.save.boosters = { magnet: 2, shuffle: 2, freeze: 2, undo: 2 };
      this._persist();
      this._renderCoinHud();
      this._renderBoosterBadges();
      this.audio.playCoin();
    });
  }

  async _onBoosterClick(key) {
    if (!this.engine.state || this.engine.state.status !== 'playing') return;
    const reg = REGIONS[this.save.region];

    const runBooster = () => {
      if (key === 'magnet') return this.engine.useMagnet();
      if (key === 'shuffle') return this.engine.useShuffle();
      if (key === 'freeze') return this.engine.useFreeze();
      if (key === 'undo') return this.engine.useUndo();
      return false;
    };

    if (this.save.boosters[key] > 0) {
      if (runBooster()) {
        this.save.boosters[key] -= 1;
        this._persist();
        this._renderBoosterBadges();
      } else {
        this.audio.playInvalid();
      }
    } else {
      // Zero inventory -> Seamless IAA Rewarded Video Funnel!
      this.engine.setPaused(true);
      const ok = await this.ads.showRewarded(`booster_${key}`, `${reg.ui.boosters[key].name} ×1`);
      this.engine.setPaused(false);
      if (ok) {
        runBooster();
      }
    }
  }

  _syncHud(st) {
    const reg = REGIONS[this.save.region];
    // Level badge
    document.getElementById('levelBadge').textContent = `${reg.ui.levelPrefix}${st.config.level}${reg.ui.levelSuffix}`;

    // Timer
    const sec = Math.ceil(st.timeLeft);
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    document.getElementById('timerText').textContent = `${m}:${s}`;
    const timerPill = document.getElementById('timerPill');
    const isFrozen = st.freezeTimeLeft > 0;
    document.getElementById('timerIcon').textContent = isFrozen ? '❄️' : '⏱';
    timerPill.classList.toggle('frozen', isFrozen);
    timerPill.classList.toggle('danger', !isFrozen && sec <= 15);

    // Mascot live mood & reactive quips!
    const mascotWrap = document.getElementById('mascotWrap');
    const isUrgent = !isFrozen && sec <= 15 && st.status === 'playing';
    mascotWrap.classList.toggle('fever', st.feverActive);
    mascotWrap.classList.toggle('urgent', isUrgent);
    if (st.matchedTriplets > (this._lastMatchedTriplets || 0)) {
      mascotWrap.classList.remove('happy');
      void mascotWrap.offsetWidth;
      mascotWrap.classList.add('happy');
      const pool = st.feverActive ? reg.mascotLines.fever : reg.mascotLines.match;
      this._mascotQuip = pool[st.matchedTriplets % pool.length];
      this._mascotQuipUntil = Date.now() + 2600;
    }
    this._lastMatchedTriplets = st.matchedTriplets;

    const socialEl = document.getElementById('socialStrip');
    if (isUrgent) {
      socialEl.textContent = reg.mascotLines.urgent[0];
    } else if (this._mascotQuipUntil && Date.now() < this._mascotQuipUntil) {
      socialEl.textContent = this._mascotQuip;
    } else {
      socialEl.textContent = reg.ui.socialProof(st.config.level);
    }

    // Progress bar
    const pct = st.totalTriplets > 0 ? Math.min(100, (st.matchedTriplets / st.totalTriplets) * 100) : 0;
    document.getElementById('progressFill').style.width = `${pct}%`;
    document.getElementById('progressLabel').textContent = `${st.matchedTriplets}/${st.totalTriplets}`;

    // Combo & Fever Gauge
    const comboBox = document.getElementById('comboBox');
    comboBox.classList.toggle('fever', st.feverActive);
    document.getElementById('comboLabel').textContent = st.feverActive ? reg.ui.feverLabel : 'COMBO';
    document.getElementById('comboCount').textContent = `×${st.combo}`;
    const cPct = st.combo > 0 ? Math.min(100, (st.comboTimer / st.comboMaxTime) * 100) : 0;
    document.getElementById('comboBarFill').style.width = `${cPct}%`;

    // VIP Orders (re-render only when state changes)
    const vipKey = `${reg.id}_${st.vipOrders.map((o) => `${o.typeId}:${o.done ? 1 : 0}`).join(',')}`;
    if (this._lastVipKey !== vipKey) {
      this._lastVipKey = vipKey;
      const vipSlots = document.getElementById('vipSlots');
      vipSlots.innerHTML = st.vipOrders
        .map(
          (o) => `
        <div class="vip-item ${o.done ? 'done' : ''}" title="${reg.items[o.typeId]?.name || ''}">
          <img src="assets/items/${reg.id}/${o.typeId}.png" alt="" />
        </div>`
        )
        .join('');
    }

    // Tutorial banner on Level 1 before first move
    const tutBanner = document.getElementById('tutorialBanner');
    if (st.tutorialHint) {
      tutBanner.textContent = reg.ui.tutorialDrag;
      tutBanner.classList.remove('hidden');
    } else {
      tutBanner.classList.add('hidden');
    }
  }

  _renderBoosterBadges() {
    const reg = REGIONS[this.save.region];
    const map = [
      ['magnet', 'badgeMagnet'],
      ['shuffle', 'badgeShuffle'],
      ['freeze', 'badgeFreeze'],
      ['undo', 'badgeUndo'],
    ];
    for (const [k, elId] of map) {
      const el = document.getElementById(elId);
      const count = this.save.boosters[k] || 0;
      if (count > 0) {
        el.textContent = String(count);
        el.classList.remove('is-ad');
      } else {
        el.textContent = `📺${reg.ui.adBadge}`;
        el.classList.add('is-ad');
      }
    }
  }

  _renderCoinHud() {
    document.getElementById('coinVal').textContent = String(this.save.coins);
  }

  _addCoinsAnimated(delta) {
    this.save.coins += delta;
    this._persist();
    this._renderCoinHud();
    const pill = document.getElementById('coinPill');
    pill.classList.add('pop');
    clearTimeout(this._coinPopT);
    this._coinPopT = setTimeout(() => pill.classList.remove('pop'), 150);
  }

  _recordCollection(regionId, typeId) {
    if (!this.save.collection[regionId]) this.save.collection[regionId] = {};
    this.save.collection[regionId][typeId] = (this.save.collection[regionId][typeId] || 0) + 1;
    this._persist();
  }

  _showWinModal(st) {
    const reg = REGIONS[this.save.region];
    document.getElementById('winTitle').textContent = reg.ui.winTitle;
    document.getElementById('winSub').textContent = reg.ui.winSub;
    document.getElementById('winCoinsNum').textContent = `+${st.finalReward}`;
    const sec = Math.ceil(st.timeLeft);
    document.getElementById('winStatsText').textContent = `MAX COMBO ×${st.maxCombo} · TIME LEFT ${sec}s`;
    document.getElementById('winDoubleLabel').textContent = reg.ui.claimDouble;
    document.getElementById('winDoubleCoins').textContent = `+${st.finalReward * 2}🪙`;
    document.getElementById('btnWinNormal').textContent = `${reg.ui.claimNormal} (+${st.finalReward}🪙)`;
    document.getElementById('overlayWin').classList.add('active');
  }

  async _completeLevelAdvance(rewardCoins) {
    document.getElementById('overlayWin').classList.remove('active');
    this.save.coins += rewardCoins;
    const finishedLevel = this.save.level;
    this.save.level += 1;
    this._persist();
    this._renderCoinHud();

    // Smart Anti-Churn Interstitial Check between levels
    await this.ads.maybeShowInterstitial(finishedLevel);
    this.engine.startLevel(this.save.level);
  }

  _showFailModal(reason) {
    const reg = REGIONS[this.save.region];
    document.getElementById('failTitle').textContent =
      reason === 'time' ? reg.ui.failTimeTitle : reg.ui.failStuckTitle;
    document.getElementById('failSub').textContent = reg.ui.failSub;
    document.getElementById('failReviveAdLabel').textContent = reg.ui.reviveAdBtn;
    document.getElementById('failReviveCoinLabel').textContent = `${reg.ui.reviveCoinBtn} (100🪙)`;
    document.getElementById('btnFailRetry').textContent = reg.ui.retryBtn;
    document.getElementById('overlayFail').classList.add('active');
  }

  // ==================== LUCKY WHEEL ====================
  _hasFreeSpinToday() {
    const today = new Date().toISOString().slice(0, 10);
    return this.save.freeSpinDate !== today;
  }

  _renderWheelDot() {
    document.getElementById('wheelDot').classList.toggle('hidden', !this._hasFreeSpinToday());
  }

  _openWheelModal() {
    this.engine.setPaused(true);
    const reg = REGIONS[this.save.region];
    document.getElementById('wheelTitle').textContent = reg.ui.wheelTitle;
    document.getElementById('wheelResult').textContent = '';
    this._syncWheelBtn();
    this._drawWheel();
    document.getElementById('overlayWheel').classList.add('active');
  }

  _syncWheelBtn() {
    const reg = REGIONS[this.save.region];
    const btn = document.getElementById('btnSpinWheel');
    btn.textContent = this._hasFreeSpinToday() ? `🎁 ${reg.ui.wheelFreeBtn}` : `📺 ${reg.ui.wheelBtn}`;
  }

  _drawWheel() {
    const canvas = document.getElementById('wheelCanvas');
    const ctx = canvas.getContext('2d');
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const r = cx - 10;
    const n = WHEEL_SLICES.length;
    const arc = (Math.PI * 2) / n;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.wheelAngle);

    for (let i = 0; i < n; i++) {
      const a0 = i * arc - Math.PI / 2;
      const a1 = a0 + arc;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = WHEEL_SLICES[i].color;
      ctx.fill();
      ctx.strokeStyle = '#FFF3C4';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      ctx.rotate(a0 + arc / 2);
      ctx.fillStyle = '#fff';
      ctx.font = '900 15px "Nunito", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(WHEEL_SLICES[i].label, r - 16, 0);
      ctx.restore();
    }

    // Center hub
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#FFE37A';
    ctx.fill();
    ctx.strokeStyle = '#6B3410';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  async _onSpinWheel() {
    if (this.wheelSpinning) return;
    const reg = REGIONS[this.save.region];
    if (!this._hasFreeSpinToday()) {
      const ok = await this.ads.showRewarded('lucky_wheel', reg.ui.wheelTitle);
      if (!ok) return;
    } else {
      this.save.freeSpinDate = new Date().toISOString().slice(0, 10);
      this._persist();
      this._renderWheelDot();
    }

    this.wheelSpinning = true;
    const winIdx = Math.floor(Math.random() * WHEEL_SLICES.length);
    const sliceArc = (Math.PI * 2) / WHEEL_SLICES.length;
    const targetMod = -(winIdx + 0.5) * sliceArc;
    const startAng = this.wheelAngle;
    const extraTurns = Math.PI * 2 * 5;
    const endAng = startAng + extraTurns + ((targetMod - startAng) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);

    const startTs = performance.now();
    const dur = 2600;
    let lastSliceTick = -1;

    const anim = (now) => {
      const u = Math.min(1, (now - startTs) / dur);
      const ease = 1 - Math.pow(1 - u, 4);
      this.wheelAngle = startAng + (endAng - startAng) * ease;
      const sliceNow = Math.floor((((this.wheelAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / sliceArc);
      if (sliceNow !== lastSliceTick) {
        lastSliceTick = sliceNow;
        this.audio.playWheelTick();
      }
      this._drawWheel();
      if (u < 1) {
        requestAnimationFrame(anim);
      } else {
        this.wheelSpinning = false;
        const prize = WHEEL_SLICES[winIdx];
        if (prize.type === 'coins') {
          this.save.coins += prize.val;
        } else {
          this.save.boosters[prize.type] = (this.save.boosters[prize.type] || 0) + prize.val;
        }
        this._persist();
        this._renderCoinHud();
        this._renderBoosterBadges();
        this.audio.playWin();
        document.getElementById('wheelResult').textContent = `🎉 获得奖励：${prize.label}！`;
        this._syncWheelBtn();
      }
    };
    requestAnimationFrame(anim);
  }

  // ==================== GALLERY & SHOP DECO ====================
  _openGalleryModal() {
    this.engine.setPaused(true);
    const reg = REGIONS[this.save.region];
    const regCol = this.save.collection[reg.id] || {};
    document.getElementById('galleryTitle').textContent = reg.ui.galleryTitle;
    const lockedLabel = reg.id === 'cn' ? '待解锁' : reg.id === 'jp' ? '未発見' : 'Locked';
    const sortedPrefix = reg.id === 'cn' ? '已整理 ×' : reg.id === 'jp' ? '片付け ×' : 'Sorted ×';
    const grid = document.getElementById('galleryGrid');
    grid.innerHTML = reg.items
      .map((it) => {
        const cnt = regCol[it.id] || 0;
        return `
        <div class="gallery-item ${cnt > 0 ? 'unlocked' : 'locked'}">
          <img src="assets/items/${reg.id}/${it.id}.png" alt="${it.name}" />
          <div class="gi-name">${it.name}</div>
          <div class="gi-cnt">${cnt > 0 ? `${sortedPrefix}${cnt}` : lockedLabel}</div>
        </div>`;
      })
      .join('');
    document.getElementById('overlayGallery').classList.add('active');
  }

  _openShopModal() {
    this.engine.setPaused(true);
    const reg = REGIONS[this.save.region];
    document.getElementById('shopTitle').textContent = reg.ui.shopTitle;
    const ownedText = reg.id === 'cn' ? '✓ 已装扮' : reg.id === 'jp' ? '✓ 設置済' : '✓ Equipped';
    const list = document.getElementById('shopList');
    list.innerHTML = reg.decorations
      .map((d) => {
        const owned = this.save.unlockedDecos.includes(d.id);
        return `
        <div class="shop-row">
          <div class="shop-icon">${d.icon}</div>
          <div class="shop-info">
            <div class="shop-name">${d.name}</div>
            <div class="shop-desc">${d.desc}</div>
          </div>
          <button class="shop-buy ${owned ? 'owned' : ''}" data-deco="${d.id}" data-cost="${d.cost}">
            ${owned ? ownedText : `<span class="gold-coin-dot">★</span> ${d.cost}`}
          </button>
        </div>`;
      })
      .join('');

    list.querySelectorAll('.shop-buy:not(.owned)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cost = Number(btn.dataset.cost);
        const decoId = btn.dataset.deco;
        if (this.save.coins < cost) {
          this.audio.playInvalid();
          return;
        }
        this.save.coins -= cost;
        this.save.unlockedDecos.push(decoId);
        this._persist();
        this._renderCoinHud();
        this.audio.playWin();
        this._openShopModal();
      });
    });

    document.getElementById('overlayShop').classList.add('active');
  }

  // ==================== SIMULATED COMMERCIAL AD PLAYER ====================
  _openSimulatedAd({ type, placementKey, rewardLabel, durationSec, onComplete }) {
    const overlay = document.getElementById('overlayAd');
    const badge = document.getElementById('adTypeBadge');
    const countdown = document.getElementById('adCountdown');
    const headline = document.getElementById('adHeadline');
    const tag = document.getElementById('adPlacementTag');
    const fill = document.getElementById('adProgressFill');
    const btnClaim = document.getElementById('btnAdClaim');
    const btnSkip = document.getElementById('btnAdSkip');

    badge.textContent = type === 'rewarded' ? 'REWARDED VIDEO' : 'INTERSTITIAL AD';
    headline.textContent = rewardLabel || 'Sponsored Showcase';
    tag.textContent = `placement: ${placementKey} · region: ${this.save.region.toUpperCase()}`;
    fill.style.width = '0%';
    btnClaim.disabled = true;
    btnClaim.textContent = type === 'rewarded' ? '观看中，请稍候…' : '即将可关闭…';
    btnSkip.classList.toggle('hidden', type !== 'rewarded');
    overlay.classList.add('active');

    const startTs = performance.now();
    const totalMs = durationSec * 1000;
    let finished = false;
    let rafId = null;

    const cleanup = (result) => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(rafId);
      btnClaim.onclick = null;
      btnSkip.onclick = null;
      overlay.classList.remove('active');
      onComplete(result);
    };

    btnSkip.onclick = () => cleanup(false);

    const tick = (now) => {
      if (finished) return;
      const elapsed = now - startTs;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      fill.style.width = `${pct}%`;
      const rem = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      countdown.textContent = rem > 0 ? `${rem}s` : '✓';

      if (elapsed >= totalMs) {
        btnClaim.disabled = false;
        btnClaim.textContent = type === 'rewarded' ? '✓ 领取广告奖励' : '继续游戏';
        btnClaim.onclick = () => {
          this.audio.playCoin();
          cleanup(true);
        };
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  _renderTelemetry(stats) {
    document.getElementById('kpiRev').textContent = stats.revenue.formatted;
    document.getElementById('kpiRv').textContent = String(stats.rewardedCount);
    document.getElementById('kpiInt').textContent = String(stats.interstitialCount);
    document.getElementById('kpiEcpm').textContent = `${stats.revenue.symbol}${stats.revenue.ecpm.rewarded}`;
    document.getElementById('inspAdapter').textContent = `SDK: ${stats.adapter}`;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__COZY_APP__ = new App();
});
