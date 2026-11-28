/**
 * High-CTR Candy-Gloss 3D Boutique Showcase Renderer (Canvas 2D)
 *
 * Major Visual Upgrade (v2):
 *  - Bright, sunny Pop-Mart / Luxury Patisserie display showcase (cream-ivory interior,
 *    candy-colored sculpted frame, striped boutique awning canopy along top!)
 *  - Bright frosted acrylic shelf ledges & crisp glass reflection streaks
 *  - Clean, airy tiered 2.5D back-row preview (cool-pastel frosted lift, zero murky darkness)
 *  - Periodic gleaming 4-point star sparkle glints dancing across 3D items
 *  - Vibrant glossy satin lock ribbons + golden padlock
 *  - Radiant rotating Fever sunburst glow behind the showcase!
 */

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class ShelfRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 430;
    this.height = 600;

    this.bgImages = {};
    this.itemImages = { cn: [], jp: [], us: [] };
    this.silhouetteCache = new Map();
    this.layout = null;
  }

  async loadRegionAssets(regionId, regionCfg) {
    const loadImg = (src) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    if (!this.bgImages[regionId]) {
      this.bgImages[regionId] = await loadImg(regionCfg.background);
    }
    if (this.itemImages[regionId].length === 0) {
      const promises = [];
      for (let i = 0; i < 12; i++) {
        promises.push(loadImg(`assets/items/${regionId}/${i}.png`));
      }
      this.itemImages[regionId] = await Promise.all(promises);
    }
  }

  resize(cssWidth, cssHeight) {
    this.width = Math.max(300, cssWidth);
    this.height = Math.max(320, cssHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  computeLayout(cols, rows) {
    const padX = Math.max(8, this.width * 0.022);
    const cabW = this.width - padX * 2;
    const awningH = 16;
    const availH = this.height - awningH - 10;

    const gapX = cols === 2 ? 10 : 8;
    const gapY = rows <= 2 ? 14 : rows === 3 ? 11 : 8;
    const framePad = 9;

    const innerW = cabW - framePad * 2;
    const compW = (innerW - gapX * (cols - 1)) / cols;
    const maxCompH = (availH - framePad * 2 - gapY * (rows - 1)) / rows;
    // Fill vertical stage generously so 2-column showcase compartments & 3D toys look HUGE and chunky!
    const idealCompH = Math.min(compW * 0.74, maxCompH);
    const compH = Math.max(84, Math.min(144, idealCompH));

    const cabH = framePad * 2 + rows * compH + (rows - 1) * gapY;
    const cabX = padX;
    const cabY = Math.max(awningH + 3, (this.height - cabH + awningH * 0.35) * 0.5);

    const compartments = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = cabX + framePad + c * (compW + gapX);
        const y = cabY + framePad + r * (compH + gapY);
        const slotW = (compW - 4) / 3;
        const slots = [0, 1, 2].map((s) => ({
          slotIndex: s,
          cx: x + 2 + slotW * (s + 0.5),
          cy: y + compH * 0.57,
          backCy: y + compH * 0.38,
          w: slotW,
          h: compH * 0.84,
        }));
        compartments.push({
          index: r * cols + c,
          x,
          y,
          w: compW,
          h: compH,
          slots,
        });
      }
    }

    // Maximized chunky 3D item scale (~64-72px on 2-col wide shelves -> 2.7x visual area vs 3-col!)
    const itemSize = Math.min(compW / 2.78, compH * 0.82);
    this.layout = { cabX, cabY, cabW, cabH, awningH, framePad, compartments, itemSize };
    return this.layout;
  }

  _getSilhouette(regionId, typeId, img) {
    const key = `${regionId}_${typeId}`;
    if (this.silhouetteCache.has(key)) return this.silhouetteCache.get(key);
    if (!img) return null;
    const off = document.createElement('canvas');
    off.width = 128;
    off.height = 128;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0, 128, 128);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = '#5C4478';
    octx.fillRect(0, 0, 128, 128);
    this.silhouetteCache.set(key, off);
    return off;
  }

  drawItemIcon(ctx, regionCfg, typeId, cx, cy, size, options = {}) {
    const {
      isBackRow = false,
      isMystery = false,
      alpha = 1,
      scaleX = 1,
      scaleY = 1,
      rotation = 0,
      isSelected = false,
      isDragging = false,
      time = 0,
      uid = 0,
    } = options;

    const img = this.itemImages[regionCfg.id]?.[typeId];
    const itemMeta = regionCfg.items[typeId] || regionCfg.items[0];

    ctx.save();
    ctx.translate(cx, cy);
    if (rotation) ctx.rotate(rotation);

    const floatY = isSelected ? -7 + Math.sin(time * 9) * 3.5 : 0;
    ctx.translate(0, floatY);
    ctx.scale(scaleX, scaleY);

    // Soft studio contact shadow on bright shelf
    if (!isBackRow) {
      ctx.save();
      ctx.fillStyle = isDragging ? 'rgba(90, 48, 25, 0.22)' : 'rgba(110, 62, 32, 0.26)';
      ctx.beginPath();
      const sy = isDragging ? size * 0.46 : size * 0.35;
      const rx = isDragging ? size * 0.34 : size * 0.32;
      const ry = isDragging ? size * 0.11 : size * 0.095;
      ctx.ellipse(0, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Selected bright sunlit halo
    if (isSelected) {
      const glow = ctx.createRadialGradient(0, 0, size * 0.08, 0, 0, size * 0.62);
      glow.addColorStop(0, 'rgba(255, 240, 115, 0.95)');
      glow.addColorStop(0.65, 'rgba(255, 195, 65, 0.45)');
      glow.addColorStop(1, 'rgba(255, 195, 65, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = alpha;

    if (isMystery) {
      const sil = this._getSilhouette(regionCfg.id, typeId, img);
      if (sil) {
        ctx.drawImage(sil, -size / 2, -size / 2, size, size);
      } else {
        ctx.fillStyle = '#5C4478';
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = `900 ${Math.round(size * 0.44)}px "Nunito", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#361B54';
      ctx.strokeText('?', 0, 2);
      ctx.fillStyle = '#FFE866';
      ctx.fillText('?', 0, 2);
    } else if (img) {
      if (isBackRow) {
        // Clean airy frosted depth cue (bright & legible, NOT murky black!)
        ctx.filter = 'brightness(0.76) saturate(0.55) opacity(0.62)';
      }
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      if (isBackRow) {
        ctx.filter = 'none';
      } else if (!isDragging && uid > 0) {
        // Periodic studio 4-point sparkle glint on glossy 3D items!
        const phase = (time * 0.85 + uid * 0.73) % 4.5;
        if (phase < 0.55) {
          const glintScale = Math.sin((phase / 0.55) * Math.PI);
          this._drawSparkleGlint(ctx, -size * 0.18, -size * 0.22, 8.5 * glintScale);
        }
      }
    } else {
      ctx.fillStyle = itemMeta.color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawSparkleGlint(ctx, x, y, r) {
    if (r < 0.8) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : r * 0.24;
      const a = (Math.PI * i) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  render(state, vfx, regionCfg, unlockedDecos, time) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const shake = vfx.getShakeOffset();
    ctx.translate(shake.x, shake.y);

    // 1. Rotating Golden Sunburst behind cabinet during Fever Mode!
    if (vfx.feverBlend > 0.02) {
      this._drawSunburst(ctx, this.width / 2, this.height * 0.5, this.width * 0.85, time, vfx.feverBlend * 0.28);
    }

    // 2. Ambient bright particles behind cabinet
    vfx.drawAmbient(ctx);

    const layout = this.computeLayout(state.config.cols, state.config.rows);
    const pal = regionCfg.palette;
    const hasGoldTrim = unlockedDecos.some((d) => d.endsWith('_gold') || d.endsWith('_hinoki') || d.endsWith('_oak'));

    // 3. Luxury Glossy Boutique Display Cabinet + Scalloped Awning!
    this._drawCabinet(ctx, layout, pal, hasGoldTrim, vfx.feverBlend, time);

    // 4. Unlocked Top Shop Decorations
    this._drawDecorations(ctx, layout, regionCfg, unlockedDecos, time);

    // 5. Bright Compartments + Tiered Back Row + Glossy Front Row
    for (let i = 0; i < state.shelves.length; i++) {
      const shelf = state.shelves[i];
      const box = layout.compartments[i];
      const isHoverTarget = state.hoverTarget && state.hoverTarget.shelfIndex === i;

      this._drawCompartmentRecess(ctx, box, pal, isHoverTarget, shelf.pulseAnim, vfx.feverBlend);

      // Tiered Back-Row Preview
      if (shelf.backLayers.length > 0) {
        const backRow = shelf.backLayers[0];
        const backSize = layout.itemSize * 0.74;
        for (let s = 0; s < 3; s++) {
          const it = backRow[s];
          if (!it) continue;
          const slot = box.slots[s];
          this.drawItemIcon(ctx, regionCfg, it.typeId, slot.cx, slot.backCy, backSize, {
            isBackRow: true,
            isMystery: it.mystery,
            alpha: 1,
            time,
          });
        }
      }

      // Magnetic empty slot guide highlight
      if (state.dragging || state.selected) {
        for (let s = 0; s < 3; s++) {
          if (shelf.front[s] === null && shelf.lockedMatches === 0) {
            const slot = box.slots[s];
            const isExactHover =
              state.hoverTarget &&
              state.hoverTarget.shelfIndex === i &&
              state.hoverTarget.slotIndex === s;
            ctx.save();
            ctx.strokeStyle = isExactHover ? '#FF8F1F' : 'rgba(255, 145, 56, 0.42)';
            ctx.fillStyle = isExactHover ? 'rgba(255, 224, 96, 0.36)' : 'rgba(255, 212, 120, 0.12)';
            ctx.lineWidth = isExactHover ? 2.8 : 1.6;
            ctx.setLineDash(isExactHover ? [] : [5, 4]);
            drawRoundedRect(ctx, slot.cx - slot.w * 0.43, box.y + 8, slot.w * 0.86, box.h - 18, 11);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // Front-Row Glossy 3D Items
      for (let s = 0; s < 3; s++) {
        const it = shelf.front[s];
        if (!it) continue;
        if (state.dragging && state.dragging.item.uid === it.uid) continue;

        const slot = box.slots[s];
        const isSelected = state.selected && state.selected.item.uid === it.uid;
        const sc = it.scale || 1;
        this.drawItemIcon(ctx, regionCfg, it.typeId, slot.cx, slot.cy + (it.offsetY || 0), layout.itemSize, {
          isBackRow: false,
          isMystery: it.mystery,
          scaleX: sc,
          scaleY: sc,
          isSelected,
          time,
          uid: it.uid,
        });
      }

      // Bright Candy Layer Badge (+1 / +2)
      const remainingBack = shelf.backLayers.length;
      if (remainingBack > 0 && shelf.lockedMatches === 0) {
        ctx.save();
        const bx = box.x + box.w - 24;
        const by = box.y + 5;
        drawRoundedRect(ctx, bx, by, 20, 16, 8);
        ctx.fillStyle = pal.accent;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 10px "Nunito", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${remainingBack}`, bx + 10, by + 8.5);
        ctx.restore();
      }

      // Glossy Satin Lock Overlay
      if (shelf.lockedMatches > 0) {
        this._drawLockOverlay(ctx, box, pal, shelf.lockedMatches, regionCfg.ui.lockedHint, time);
      }
    }

    // 6. Level 1 Animated Guided Hand
    if (state.tutorialHint && !state.dragging) {
      this._drawTutorialHand(ctx, layout, state.tutorialHint, time);
    }

    // 7. Dragged Item floating on top
    if (state.dragging) {
      const d = state.dragging;
      this.drawItemIcon(ctx, regionCfg, d.item.typeId, d.x, d.y - 18, layout.itemSize * 1.2, {
        isDragging: true,
        rotation: d.tilt || 0,
        time,
      });
    }

    // 8. Foreground VFX
    const drawIconBound = (c, typeId, x, y, sz, isBack, alpha) => {
      this.drawItemIcon(c, regionCfg, typeId, x, y, sz, { isBackRow: isBack, alpha, time });
    };
    vfx.drawForeground(ctx, drawIconBound, layout.itemSize);

    ctx.restore();
  }

  _drawSunburst(ctx, cx, cy, radius, time, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 0.35);
    ctx.globalAlpha = alpha;
    const rays = 14;
    const step = (Math.PI * 2) / rays;
    const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, radius);
    grad.addColorStop(0, '#FFF8B8');
    grad.addColorStop(0.55, '#FFD34D');
    grad.addColorStop(1, 'rgba(255, 211, 77, 0)');
    ctx.fillStyle = grad;
    for (let i = 0; i < rays; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, i * step, i * step + step * 0.48);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCabinet(ctx, layout, pal, hasGoldTrim, feverBlend, time) {
    const { cabX, cabY, cabW, cabH, awningH } = layout;

    // 1. Cute Striped Boutique Scalloped Awning Canopy along top of showcase!
    ctx.save();
    const stripeCount = 10;
    const sw = (cabW - 18) / stripeCount;
    const ax = cabX + 9;
    const ay = cabY - awningH + 5;
    ctx.shadowColor = 'rgba(60, 22, 10, 0.25)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    for (let i = 0; i < stripeCount; i++) {
      const sx = ax + i * sw;
      ctx.fillStyle = i % 2 === 0 ? pal.awningA : pal.awningB;
      ctx.beginPath();
      ctx.moveTo(sx, ay);
      ctx.lineTo(sx + sw + 0.5, ay);
      ctx.lineTo(sx + sw + 0.5, ay + awningH - 6);
      ctx.arc(sx + sw / 2, ay + awningH - 6, sw / 2 + 0.3, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 2. Sculpted Candy-Gloss Outer Showcase Body
    ctx.save();
    ctx.shadowColor = 'rgba(72, 28, 12, 0.34)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;

    const frameGrad = ctx.createLinearGradient(cabX, cabY, cabX, cabY + cabH);
    frameGrad.addColorStop(0, pal.cabTop);
    frameGrad.addColorStop(0.55, pal.cabMid);
    frameGrad.addColorStop(1, pal.cabBot);

    drawRoundedRect(ctx, cabX, cabY, cabW, cabH, 22);
    ctx.fillStyle = frameGrad;
    ctx.fill();
    ctx.restore();

    // Glossy top specular edge highlight on outer cabinet
    ctx.save();
    drawRoundedRect(ctx, cabX + 3, cabY + 3, cabW - 6, cabH - 6, 20);
    if (feverBlend > 0.1) {
      const pulse = 0.75 + Math.sin(time * 10) * 0.25;
      ctx.strokeStyle = '#FFE866';
      ctx.lineWidth = 3.5;
      ctx.shadowColor = '#FFD43B';
      ctx.shadowBlur = 18 * pulse * feverBlend;
    } else if (hasGoldTrim) {
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 3.5;
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 2.4;
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawCompartmentRecess(ctx, box, pal, isHover, pulseAnim, feverBlend) {
    const { x, y, w, h } = box;
    ctx.save();

    // Bright sunlit cream-ivory display interior!
    const recGrad = ctx.createLinearGradient(x, y, x, y + h);
    recGrad.addColorStop(0, pal.recessTop);
    recGrad.addColorStop(0.32, pal.recessMid);
    recGrad.addColorStop(1, pal.recessBot);

    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = recGrad;
    ctx.fill();

    // Subtle soft inner top shadow for crisp 3D depth (light warm tone, never muddy!)
    const topAO = ctx.createLinearGradient(x, y, x, y + 16);
    topAO.addColorStop(0, 'rgba(130, 72, 42, 0.16)');
    topAO.addColorStop(1, 'rgba(130, 72, 42, 0)');
    drawRoundedRect(ctx, x, y, w, 16, 14);
    ctx.fillStyle = topAO;
    ctx.fill();

    // Frosted diagonal glass highlight reflection across compartment
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.08, y);
    ctx.lineTo(x + w * 0.34, y);
    ctx.lineTo(x + w * 0.14, y + h * 0.55);
    ctx.lineTo(x - w * 0.04, y + h * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Tiered glossy shelf plank along bottom of compartment
    const plankH = 13;
    const plankGrad = ctx.createLinearGradient(x, y + h - plankH, x, y + h);
    plankGrad.addColorStop(0, pal.plankTop);
    plankGrad.addColorStop(0.45, pal.plankMid);
    plankGrad.addColorStop(1, pal.plankBot);
    drawRoundedRect(ctx, x + 1, y + h - plankH, w - 2, plankH, 5);
    ctx.fillStyle = plankGrad;
    ctx.fill();

    // Bright specular rim on shelf ledge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 6, y + h - plankH + 1.2);
    ctx.lineTo(x + w - 6, y + h - plankH + 1.2);
    ctx.stroke();

    // Border highlight
    drawRoundedRect(ctx, x, y, w, h, 14);
    if (isHover || pulseAnim > 0.01) {
      ctx.strokeStyle = isHover ? '#FF9829' : `rgba(255, 200, 40, ${pulseAnim})`;
      ctx.lineWidth = 3;
    } else if (feverBlend > 0.25) {
      ctx.strokeStyle = 'rgba(255, 206, 68, 0.85)';
      ctx.lineWidth = 2;
    } else {
      ctx.strokeStyle = 'rgba(180, 118, 72, 0.28)';
      ctx.lineWidth = 1.5;
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawLockOverlay(ctx, box, pal, remaining, hintFn, time) {
    const { x, y, w, h } = box;
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = 'rgba(255, 244, 232, 0.52)';
    ctx.fill();

    ctx.clip();
    // Bright glossy candy-satin ribbons
    ctx.strokeStyle = pal.ribbonColor;
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(x - 6, y + h * 0.22);
    ctx.lineTo(x + w + 6, y + h * 0.78);
    ctx.moveTo(x + w + 6, y + h * 0.22);
    ctx.lineTo(x - 6, y + h * 0.78);
    ctx.stroke();

    ctx.strokeStyle = pal.ribbonGold;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x - 6, y + h * 0.22);
    ctx.lineTo(x + w + 6, y + h * 0.78);
    ctx.moveTo(x + w + 6, y + h * 0.22);
    ctx.lineTo(x - 6, y + h * 0.78);
    ctx.stroke();
    ctx.setLineDash([]);

    // Golden Glossy Lock Medallion
    const cx = x + w / 2;
    const cy = y + h / 2 - 6;
    const bob = Math.sin(time * 3.8) * 1.8;

    const lg = ctx.createLinearGradient(cx, cy - 18, cx, cy + 18);
    lg.addColorStop(0, '#FFF08A');
    lg.addColorStop(1, '#F59F00');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(cx, cy + bob, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Drawn crisp padlock icon (never dull emoji!)
    ctx.strokeStyle = '#7A3E00';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy + bob - 4, 5, Math.PI, 0);
    ctx.stroke();
    drawRoundedRect(ctx, cx - 7, cy + bob - 3, 14, 11, 3);
    ctx.fillStyle = '#7A3E00';
    ctx.fill();
    ctx.fillStyle = '#FFF4B8';
    ctx.beginPath();
    ctx.arc(cx, cy + bob + 2.5, 2, 0, Math.PI * 2);
    ctx.fill();

    // Crisp bright hint badge
    const pillW = Math.min(w - 6, 102);
    drawRoundedRect(ctx, cx - pillW / 2, y + h - 25, pillW, 19, 9.5);
    ctx.fillStyle = pal.accentDark;
    ctx.fill();
    ctx.strokeStyle = '#FFE885';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 9.5px "PingFang SC", "Hiragino Sans", "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hintFn(remaining), cx, y + h - 15);
    ctx.restore();
  }

  _drawDecorations(ctx, layout, regionCfg, unlockedDecos, time) {
    if (!unlockedDecos || unlockedDecos.length === 0) return;
    const { cabX, cabY, cabW, awningH } = layout;
    const sway = Math.sin(time * 2.4) * 4;
    ctx.save();
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const regionDecos = regionCfg.decorations.filter((d) => unlockedDecos.includes(d.id));
    regionDecos.forEach((d, idx) => {
      const posX = idx % 2 === 0 ? cabX + 26 + idx * 14 : cabX + cabW - 26 - idx * 14;
      const posY = cabY - awningH + 8 + Math.sin(time * 2.5 + idx) * 2;
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate((sway * (idx % 2 === 0 ? 1 : -1) * Math.PI) / 180);
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 5;
      ctx.fillText(d.icon, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }

  _drawTutorialHand(ctx, layout, hint, time) {
    const fromSlot = layout.compartments[hint.fromShelf]?.slots[hint.fromSlot];
    const toSlot = layout.compartments[hint.toShelf]?.slots[hint.toSlot];
    if (!fromSlot || !toSlot) return;

    const cycle = (time * 0.78) % 1;
    const ease = cycle < 0.72 ? 1 - Math.pow(1 - cycle / 0.72, 2.5) : 1;
    const hx = fromSlot.cx + (toSlot.cx - fromSlot.cx) * ease;
    const hy = fromSlot.cy + (toSlot.cy - fromSlot.cy) * ease;

    ctx.save();
    ctx.strokeStyle = '#FF7A00';
    ctx.lineWidth = 4;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(fromSlot.cx, fromSlot.cy);
    ctx.quadraticCurveTo((fromSlot.cx + toSlot.cx) / 2, Math.min(fromSlot.cy, toSlot.cy) - 44, toSlot.cx, toSlot.cy);
    ctx.stroke();
    ctx.setLineDash([]);

    const ringR = 19 + Math.sin(time * 9) * 4;
    ctx.strokeStyle = '#FF5A36';
    ctx.fillStyle = 'rgba(255, 224, 92, 0.32)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(toSlot.cx, toSlot.cy, ringR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 8;
    ctx.font = '34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👆', hx + 8, hy + 18);
    ctx.restore();
  }
}
