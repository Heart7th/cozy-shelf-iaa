/**
 * Commercial-Grade Canvas 2D Particle, Lighting, Shockwave & Game-Juice VFX Engine
 *
 * Includes:
 *  - Expanding radial shockwaves & glowing star flashes
 *  - Sparkle stars, colored confetti ribbons, soft wood/dust puffs
 *  - Flying Bezier coins that arc into the top coin HUD & pop on arrival
 *  - Flying VIP Order item glow trails
 *  - Floating regional callout badges ("财源滚滚!", "すっきり！", "AMAZING!")
 *  - Ambient regional atmosphere (CN lantern embers, JP drifting sakura petals, US golden bakery motes)
 *  - Micro-screen-shake & hit-stop support
 *  - Frost crystal overlay during Freeze Booster
 */

export class VFXSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.floatTexts = [];
    this.flyingCoins = [];
    this.ambient = [];
    this.merges = []; // Triple-match magnetic zip animations before burst
    this.flightItems = []; // Smooth arc flights (tap-to-move / magnet / undo)

    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.flashColor = '#FFF8DC';
    this.feverBlend = 0; // smooth 0..1 glow
    this.freezeBlend = 0; // smooth 0..1 frost
    this.width = 430;
    this.height = 760;
    this.regionAmbientType = 'lanterns';
  }

  resize(w, h) {
    this.width = w;
    this.height = h;
    if (this.ambient.length === 0) {
      this._initAmbient();
    }
  }

  setAmbientType(type) {
    this.regionAmbientType = type;
    this.ambient = [];
    this._initAmbient();
  }

  _initAmbient() {
    const count = 22;
    for (let i = 0; i < count; i++) {
      this.ambient.push(this._spawnAmbientParticle(true));
    }
  }

  _spawnAmbientParticle(randomY = false) {
    const type = this.regionAmbientType;
    if (type === 'sakura') {
      return {
        x: Math.random() * this.width,
        y: randomY ? Math.random() * this.height : -16,
        vx: -12 - Math.random() * 18,
        vy: 18 + Math.random() * 24,
        size: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 2.4,
        swayPhase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.4,
      };
    }
    if (type === 'lanterns') {
      return {
        x: Math.random() * this.width,
        y: randomY ? Math.random() * this.height : this.height + 10,
        vx: (Math.random() - 0.5) * 14,
        vy: -(14 + Math.random() * 22),
        size: 2 + Math.random() * 3.5,
        rot: 0,
        vrot: 0,
        swayPhase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.5,
      };
    }
    // sunmotes (US golden bakery sparkles)
    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : Math.random() * this.height,
      vx: 6 + Math.random() * 10,
      vy: -(6 + Math.random() * 12),
      size: 2 + Math.random() * 3,
      rot: 0,
      vrot: 0,
      swayPhase: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.45,
    };
  }

  triggerShake(intensity = 6, duration = 0.22) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  triggerFlash(alpha = 0.28, color = '#FFF5CC') {
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
    this.flashColor = color;
  }

  spawnMatchBurst(x, y, baseColor, combo, calloutText, coinTarget, coinCount = 5, onCoinArrive = null) {
    // 1. Expanding dual shockwave rings
    this.rings.push({
      x,
      y,
      r: 12,
      maxR: 92 + Math.min(40, combo * 8),
      life: 0,
      dur: 0.42,
      color: '#FFF6CE',
      lineWidth: 6,
    });
    this.rings.push({
      x,
      y,
      r: 8,
      maxR: 70 + Math.min(35, combo * 6),
      life: 0,
      dur: 0.34,
      color: baseColor || '#FFB830',
      lineWidth: 4,
    });

    // 2. Sparkling stars + confetti ribbons
    const starCount = 16 + Math.min(14, combo * 3);
    const palette = [baseColor || '#FF9D3B', '#FFE46B', '#FFFFFF', '#FF6E7F', '#6CE5B1'];
    for (let i = 0; i < starCount; i++) {
      const ang = (Math.PI * 2 * i) / starCount + (Math.random() - 0.5) * 0.35;
      const spd = 95 + Math.random() * 195 + combo * 12;
      const kind = i % 3 === 0 ? 'star' : i % 3 === 1 ? 'ribbon' : 'glow';
      this.particles.push({
        kind,
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        gravity: kind === 'glow' ? 120 : 340,
        drag: 0.94,
        size: kind === 'star' ? 6 + Math.random() * 6 : kind === 'ribbon' ? 5 + Math.random() * 5 : 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
        color: palette[i % palette.length],
        life: 0,
        dur: 0.52 + Math.random() * 0.36,
      });
    }

    // 3. Callout floating badge
    if (calloutText) {
      this.floatTexts.push({
        x,
        y: y - 16,
        text: calloutText,
        subText: combo >= 2 ? `COMBO ×${combo}` : '',
        color: combo >= 4 ? '#FFD94A' : '#FFFFFF',
        stroke: combo >= 4 ? '#9A3800' : '#4D230B',
        scale: combo >= 4 ? 1.25 : 1.0,
        life: 0,
        dur: 0.95,
      });
    }

    // 4. Flying golden coins to HUD counter
    if (coinTarget) {
      for (let i = 0; i < coinCount; i++) {
        const delay = i * 0.055;
        const spreadX = (Math.random() - 0.5) * 70;
        const spreadY = (Math.random() - 0.5) * 40;
        this.flyingCoins.push({
          sx: x + spreadX * 0.4,
          sy: y + spreadY * 0.4,
          cx: x + spreadX * 1.4,
          cy: y - 70 + spreadY,
          tx: coinTarget.x,
          ty: coinTarget.y,
          delay,
          t: 0,
          dur: 0.58 + Math.random() * 0.14,
          spin: Math.random() * Math.PI * 2,
          onArrive: onCoinArrive,
          arrived: false,
        });
      }
    }

    // 5. Screen shake + flash scaled by combo
    if (combo >= 2) {
      this.triggerShake(Math.min(10, 3 + combo * 1.3), 0.22);
    } else {
      this.triggerShake(2.5, 0.12);
    }
    if (combo >= 4) {
      this.triggerFlash(0.24, '#FFE999');
    }
  }

  spawnDustPuff(x, y, color = 'rgba(255, 240, 212, 0.85)') {
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const spd = 28 + Math.random() * 52;
      this.particles.push({
        kind: 'puff',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        gravity: -15,
        drag: 0.92,
        size: 6 + Math.random() * 6,
        rot: 0,
        vrot: 0,
        color,
        life: 0,
        dur: 0.34 + Math.random() * 0.16,
      });
    }
  }

  spawnUnlockBurst(x, y) {
    this.rings.push({
      x,
      y,
      r: 14,
      maxR: 110,
      life: 0,
      dur: 0.48,
      color: '#FFD766',
      lineWidth: 5,
    });
    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 160;
      this.particles.push({
        kind: i % 2 === 0 ? 'star' : 'ribbon',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        gravity: 280,
        drag: 0.94,
        size: 6 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        color: i % 2 === 0 ? '#FFD766' : '#E84A5F',
        life: 0,
        dur: 0.65,
      });
    }
    this.triggerShake(5, 0.22);
  }

  spawnFloatingNotice(x, y, text, color = '#FFF5B8') {
    this.floatTexts.push({
      x,
      y,
      text,
      subText: '',
      color,
      stroke: '#3B1E0A',
      scale: 1.05,
      life: 0,
      dur: 1.05,
    });
  }

  addMergeAnimation(itemsWithPositions, targetX, targetY, onDone) {
    this.merges.push({
      items: itemsWithPositions, // [{ typeId, sx, sy }]
      tx: targetX,
      ty: targetY,
      t: 0,
      dur: 0.23,
      onDone,
      done: false,
    });
  }

  addFlightItem(typeId, sx, sy, tx, ty, dur = 0.22, onDone = null) {
    this.flightItems.push({
      typeId,
      sx,
      sy,
      tx,
      ty,
      t: 0,
      dur,
      onDone,
      done: false,
    });
  }

  update(dt, feverActive, freezeActive) {
    // Smooth environmental blends
    const fTarget = feverActive ? 1 : 0;
    this.feverBlend += (fTarget - this.feverBlend) * Math.min(1, dt * 5);
    const frTarget = freezeActive ? 1 : 0;
    this.freezeBlend += (frTarget - this.freezeBlend) * Math.min(1, dt * 5);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
    }

    // Ambient update
    const speedBoost = 1 + this.feverBlend * 1.3;
    for (let i = 0; i < this.ambient.length; i++) {
      const a = this.ambient[i];
      a.swayPhase += dt * 1.6;
      a.x += (a.vx + Math.sin(a.swayPhase) * 14) * dt * speedBoost;
      a.y += a.vy * dt * speedBoost;
      a.rot += a.vrot * dt;
      if (a.y < -25 || a.y > this.height + 25 || a.x < -35 || a.x > this.width + 35) {
        this.ambient[i] = this._spawnAmbientParticle(false);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.dur) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }

    // Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.dur) {
        this.rings.splice(i, 1);
      }
    }

    // Floating texts
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life += dt;
      if (ft.life >= ft.dur) {
        this.floatTexts.splice(i, 1);
      }
    }

    // Flying coins
    for (let i = this.flyingCoins.length - 1; i >= 0; i--) {
      const c = this.flyingCoins[i];
      if (c.delay > 0) {
        c.delay -= dt;
        continue;
      }
      c.t += dt / c.dur;
      c.spin += dt * 14;
      if (c.t >= 1) {
        if (!c.arrived && c.onArrive) {
          c.arrived = true;
          c.onArrive();
        }
        this.flyingCoins.splice(i, 1);
      }
    }

    // Triple merges
    for (let i = this.merges.length - 1; i >= 0; i--) {
      const m = this.merges[i];
      m.t += dt / m.dur;
      if (m.t >= 1) {
        if (!m.done && m.onDone) {
          m.done = true;
          m.onDone();
        }
        this.merges.splice(i, 1);
      }
    }

    // Flight items
    for (let i = this.flightItems.length - 1; i >= 0; i--) {
      const f = this.flightItems[i];
      f.t += dt / f.dur;
      if (f.t >= 1) {
        if (!f.done && f.onDone) {
          f.done = true;
          f.onDone();
        }
        this.flightItems.splice(i, 1);
      }
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const mag = this.shakeIntensity * Math.min(1, this.shakeTime / 0.12);
    return {
      x: (Math.random() - 0.5) * 2 * mag,
      y: (Math.random() - 0.5) * 2 * mag,
    };
  }

  drawAmbient(ctx) {
    ctx.save();
    for (const a of this.ambient) {
      ctx.globalAlpha = a.alpha * (0.75 + this.feverBlend * 0.25);
      if (this.regionAmbientType === 'sakura') {
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(a.rot);
        ctx.fillStyle = '#FFD0DE';
        ctx.beginPath();
        ctx.ellipse(0, 0, a.size, a.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (this.regionAmbientType === 'lanterns') {
        const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, a.size * 2.4);
        g.addColorStop(0, '#FFF1B8');
        g.addColorStop(0.5, 'rgba(255, 175, 64, 0.7)');
        g.addColorStop(1, 'rgba(255, 120, 40, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, a.size * 2.2);
        g.addColorStop(0, '#FFFDF0');
        g.addColorStop(0.55, 'rgba(255, 224, 130, 0.65)');
        g.addColorStop(1, 'rgba(255, 224, 130, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawForeground(ctx, drawItemIconFn, itemSize) {
    // 1. Fever warm golden vignette & Freeze icy edge vignette
    if (this.feverBlend > 0.01) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        this.width * 0.28,
        this.width / 2,
        this.height / 2,
        this.height * 0.62
      );
      grad.addColorStop(0, 'rgba(255, 210, 80, 0)');
      grad.addColorStop(1, `rgba(255, 178, 40, ${0.26 * this.feverBlend})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    if (this.freezeBlend > 0.01) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        this.width * 0.3,
        this.width / 2,
        this.height / 2,
        this.height * 0.62
      );
      grad.addColorStop(0, 'rgba(130, 225, 255, 0)');
      grad.addColorStop(1, `rgba(92, 206, 255, ${0.34 * this.freezeBlend})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    // 2. Active triple-merge zipping items
    for (const m of this.merges) {
      const ease = m.t < 0.7 ? (m.t / 0.7) ** 2 : 1;
      const pulse = m.t < 0.7 ? 1 + Math.sin(m.t * Math.PI) * 0.16 : 1.25 - (m.t - 0.7) * 2.5;
      for (const it of m.items) {
        const cx = it.sx + (m.tx - it.sx) * ease;
        const cy = it.sy + (m.ty - it.sy) * ease - Math.sin(ease * Math.PI) * 18;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(Math.max(0.1, pulse), Math.max(0.1, pulse));
        drawItemIconFn(ctx, it.typeId, 0, 0, itemSize, false, 1);
        if (m.t > 0.65) {
          // Bright flash before burst
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255, 250, 215, ${(m.t - 0.65) * 2.5})`;
          ctx.beginPath();
          ctx.arc(0, 0, itemSize * 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 3. Flying items (tap-to-move / magnet / undo)
    for (const f of this.flightItems) {
      const u = Math.min(1, f.t);
      const ease = 1 - Math.pow(1 - u, 3);
      const cx = f.sx + (f.tx - f.sx) * ease;
      const cy = f.sy + (f.ty - f.sy) * ease - Math.sin(u * Math.PI) * 42;
      const scale = 1 + Math.sin(u * Math.PI) * 0.22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      drawItemIconFn(ctx, f.typeId, 0, 0, itemSize, false, 1);
      ctx.restore();
    }

    // 4. Shockwave rings
    for (const r of this.rings) {
      const p = r.life / r.dur;
      const ease = 1 - Math.pow(1 - p, 3);
      const radius = r.r + (r.maxR - r.r) * ease;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.88;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (1 - p * 0.7);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Particles
    for (const p of this.particles) {
      const prog = p.life / p.dur;
      const alpha = 1 - Math.pow(prog, 1.8);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'star') {
        this._drawStar(ctx, p.size * (1 - prog * 0.35), p.color);
      } else if (p.kind === 'ribbon') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.65, -p.size * 0.3, p.size * 1.3, p.size * 0.6);
      } else if (p.kind === 'puff') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (0.7 + prog * 0.9), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size * 1.6);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.4, p.color);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Flying golden coins
    for (const c of this.flyingCoins) {
      if (c.delay > 0) continue;
      const u = Math.min(1, c.t);
      const inv = 1 - u;
      const x = inv * inv * c.sx + 2 * inv * u * c.cx + u * u * c.tx;
      const y = inv * inv * c.sy + 2 * inv * u * c.cy + u * u * c.ty;
      const sx = Math.max(0.25, Math.abs(Math.cos(c.spin)));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, 1);
      ctx.fillStyle = '#F7B728';
      ctx.strokeStyle = '#8C4E00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5B8';
      ctx.beginPath();
      ctx.arc(-2.5, -2.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Floating callouts
    for (const ft of this.floatTexts) {
      const p = ft.life / ft.dur;
      const pop = p < 0.16 ? 0.5 + (p / 0.16) * 0.72 : p < 0.28 ? 1.22 - ((p - 0.16) / 0.12) * 0.22 : 1.0;
      const alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
      const y = ft.y - p * 54;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(ft.x, y);
      ctx.scale(ft.scale * pop, ft.scale * pop);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 22px "PingFang SC", "Hiragino Sans", "Nunito", system-ui, sans-serif';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = ft.stroke;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);

      if (ft.subText) {
        ctx.font = '900 13px "Nunito", system-ui, sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#571E00';
        ctx.strokeText(ft.subText, 0, 20);
        ctx.fillStyle = '#FFE46B';
        ctx.fillText(ft.subText, 0, 20);
      }
      ctx.restore();
    }

    // 8. Full-screen additive impact flash
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  _drawStar(ctx, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : r * 0.42;
      const ang = (Math.PI * i) / 4;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
}
