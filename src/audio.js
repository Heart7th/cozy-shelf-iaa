/**
 * Zero-dependency Procedural Web Audio Engine
 * Warm cozy tactile soundscape:
 *  - Wood/ceramic pickup & drop foley
 *  - Ascending pentatonic crystal chimes on combo streaks (C5 -> E6)
 *  - Triple-match pop + chord sparkle + coin cascade
 *  - Lock shatter, mystery flip, freeze crystal, shuffle whoosh
 *  - Gentle cozy kalimba/marimba lo-fi background loop (with Fever uplift!)
 */

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.bgmEnabled = true;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.feverActive = false;
    this.regionId = 'cn';
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.bgmEnabled && !this.bgmTimer) {
      this.startBgm();
    }
  }

  setRegion(regionId) {
    this.regionId = regionId;
  }

  setFever(active) {
    this.feverActive = active;
  }

  toggleSfx() {
    this.sfxEnabled = !this.sfxEnabled;
    return this.sfxEnabled;
  }

  toggleBgm() {
    this.bgmEnabled = !this.bgmEnabled;
    if (this.bgmEnabled) {
      this.unlock();
      this.startBgm();
    } else {
      this.stopBgm();
    }
    return this.bgmEnabled;
  }

  _now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  _tone(freq, dur, type = 'sine', vol = 0.14, delay = 0, endFreq = null) {
    if (!this.sfxEnabled || !this.ctx) return;
    const t = this._now() + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playPick() {
    this.unlock();
    // Soft crisp wooden tap upward
    this._tone(340, 0.07, 'triangle', 0.14, 0, 560);
    this._tone(920, 0.04, 'sine', 0.06, 0.01, 1180);
  }

  playDrop() {
    this.unlock();
    // Grounded cozy wooden shelf knock
    this._tone(260, 0.08, 'triangle', 0.18, 0, 145);
    this._tone(510, 0.045, 'sine', 0.06, 0.005, 380);
  }

  playInvalid() {
    this.unlock();
    this._tone(200, 0.11, 'sawtooth', 0.07, 0, 140);
  }

  playMatch(combo = 1) {
    this.unlock();
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, combo - 1));
    const root = PENTATONIC_HZ[idx];
    // Juicy pop + warm marimba triad sparkle
    this._tone(root * 0.5, 0.14, 'triangle', 0.16, 0, root);
    this._tone(root, 0.28, 'sine', 0.16, 0.04);
    this._tone(root * 1.25, 0.28, 'sine', 0.13, 0.085);
    this._tone(root * 1.5, 0.36, 'triangle', 0.12, 0.13);
    if (combo >= 4) {
      // Fever harmonic shimmer!
      this._tone(root * 2.0, 0.42, 'sine', 0.1, 0.17);
      this._tone(root * 2.5, 0.44, 'sine', 0.07, 0.22);
    }
  }

  playBackRowPop() {
    this.unlock();
    this._tone(290, 0.09, 'sine', 0.1, 0, 480);
  }

  playCoin() {
    if (!this.sfxEnabled || !this.ctx) return;
    this._tone(1318.5, 0.09, 'sine', 0.08, 0);
    this._tone(1760, 0.16, 'sine', 0.09, 0.045);
  }

  playUnlock() {
    this.unlock();
    this._tone(440, 0.14, 'triangle', 0.15, 0, 660);
    this._tone(660, 0.18, 'sine', 0.14, 0.08, 990);
    this._tone(1320, 0.26, 'sine', 0.12, 0.14);
  }

  playMysteryReveal() {
    this.unlock();
    this._tone(620, 0.12, 'sine', 0.1, 0, 980);
    this._tone(1180, 0.16, 'triangle', 0.08, 0.06);
  }

  playVipComplete() {
    this.unlock();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(f, 0.28, 'triangle', 0.13, i * 0.065);
    });
  }

  playShuffle() {
    this.unlock();
    for (let i = 0; i < 6; i++) {
      this._tone(320 + i * 95, 0.08, 'triangle', 0.09, i * 0.045, 280 + i * 110);
    }
  }

  playFreeze() {
    this.unlock();
    [1567.98, 1318.51, 1046.5, 1975.53].forEach((f, i) => {
      this._tone(f, 0.34, 'sine', 0.09, i * 0.06);
    });
  }

  playTick() {
    this._tone(880, 0.05, 'sine', 0.06, 0, 660);
  }

  playWin() {
    this.unlock();
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
    const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6];
    fanfare.forEach((f, i) => {
      this._tone(f, i === 5 ? 0.65 : 0.22, 'triangle', 0.15, times[i]);
    });
  }

  playFail() {
    this.unlock();
    [440, 392, 349.23, 293.66].forEach((f, i) => {
      this._tone(f, 0.26, 'triangle', 0.12, i * 0.13);
    });
  }

  playWheelTick() {
    this._tone(740, 0.035, 'triangle', 0.1, 0, 520);
  }

  startBgm() {
    if (this.bgmTimer || !this.bgmEnabled) return;
    // Gentle regional pentatonic/cozy progression (very quiet, non-fatiguing!)
    const melodies = {
      cn: [523.25, 659.25, 783.99, 659.25, 587.33, 440.0, 523.25, 0, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 523.25, 0],
      jp: [440.0, 523.25, 587.33, 659.25, 587.33, 523.25, 440.0, 0, 587.33, 659.25, 783.99, 659.25, 523.25, 587.33, 440.0, 0],
      us: [392.0, 493.88, 587.33, 739.99, 659.25, 587.33, 493.88, 0, 523.25, 659.25, 783.99, 659.25, 587.33, 493.88, 392.0, 0],
    };

    const tick = () => {
      if (!this.bgmEnabled) return;
      if (this.ctx && this.ctx.state === 'running') {
        const seq = melodies[this.regionId] || melodies.cn;
        const note = seq[this.bgmStep % seq.length];
        if (note > 0) {
          const t = this._now();
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          const freq = this.feverActive ? note * 1.122 : note * 0.5;
          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(this.feverActive ? 0.032 : 0.022, t + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(t);
          osc.stop(t + 0.45);
        }
        this.bgmStep++;
      }
      const tempoMs = this.feverActive ? 340 : 480;
      this.bgmTimer = setTimeout(tick, tempoMs);
    };
    this.bgmTimer = setTimeout(tick, 600);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
