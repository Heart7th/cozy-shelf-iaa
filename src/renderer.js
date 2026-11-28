/**
 * High-DPI Miniature Diorama Shelf Renderer (Canvas 2D)
 *
 * Visual Craftsmanship Highlights:
 *  - Crisp 2x/DPR rendering with regional illustrated boutique background
 *  - Hand-crafted wooden display cabinet with bevel highlights, wood-grain sheen,
 *    recessed interior shadow & warm LED shelf strip lighting
 *  - Multi-layer depth: dimmed back-row silhouette preview peeking behind front items
 *  - Grounded contact shadows underneath every miniature item
 *  - Velvet ribbon + golden padlock overlay for locked shelves (with live countdown badge)
 *  - Wrapped mystery silhouette "?" glow for hidden items
 *  - Smooth drag lift shadow, velocity-driven tilt, and magnetic golden slot highlight
 *  - Animated pulsing tutorial hand on Level 1
 *  - Visible unlocked boutique decorations (lanterns, lucky cat, sakura/plum/herbs, gold trim)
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
    this.height = 640;

    // Preloaded regional image caches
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
    this.height = Math.max(360, cssHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  /**
   * Compute exact pixel geometry of cabinet, compartments, and 3 slots per compartment.
   */
  computeLayout(cols, rows) {
    const padX = Math.max(12, this.width * 0.038);
    const cabW = this.width - padX * 2;
    const availH = this.height - 22;

    const gapX = cols === 2 ? 12 : 8;
    const gapY = rows === 2 ? 16 : 12;
    const framePad = 12;

    const innerW = cabW - framePad * 2;
    const compW = (innerW - gapX * (cols - 1)) / cols;
    // Ideal compartment aspect ratio so 3 chunky items stand proudly with back-row peek!
    const idealCompH = Math.min(compW * 0.92, (availH - framePad * 2 - gapY * (rows - 1)) / rows);
    const compH = Math.max(88, Math.min(138, idealCompH));

    const cabH = framePad * 2 + rows * compH + (rows - 1) * gapY;
    const cabX = padX;
    const cabY = Math.max(8, (this.height - cabH) * 0.5);

    const compartments = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = cabX + framePad + c * (compW + gapX);
        const y = cabY + framePad + r * (compH + gapY);
        const slotW = (compW - 8) / 3;
        const slots = [0, 1, 2].map((s) => ({
          slotIndex: s,
          cx: x + 4 + slotW * (s + 0.5),
          cy: y + compH * 0.58,
          backCy: y + compH * 0.44,
          w: slotW,
          h: compH * 0.78,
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

    const itemSize = Math.min(compW / 2.75, compH * 0.72);
    this.layout = { cabX, cabY, cabW, cabH, framePad, compartments, itemSize };
    return this.layout;
  }

  /**
   * Generate a dark mystery silhouette cached canvas for any item image.
   */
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
    octx.fillStyle = '#2B1B2E';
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
    } = options;

    const img = this.itemImages[regionCfg.id]?.[typeId];
    const itemMeta = regionCfg.items[typeId] || regionCfg.items[0];

    ctx.save();
    ctx.translate(cx, cy);
    if (rotation) ctx.rotate(rotation);

    const floatY = isSelected ? -6 + Math.sin(time * 8) * 3 : 0;
    ctx.translate(0, floatY);
    ctx.scale(scaleX, scaleY);

    // Contact shadow on shelf (or floating drop shadow when lifted)
    if (!isBackRow) {
      ctx.save();
      ctx.fillStyle = isDragging ? 'rgba(20, 8, 2, 0.28)' : 'rgba(20, 8, 2, 0.42)';
      ctx.beginPath();
      const sy = isDragging ? size * 0.46 : size * 0.36;
      const rx = isDragging ? size * 0.36 : size * 0.33;
      const ry = isDragging ? size * 0.12 : size * 0.1;
      ctx.ellipse(0, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Selected golden halo behind item
    if (isSelected) {
      const glow = ctx.createRadialGradient(0, 0, size * 0.1, 0, 0, size * 0.62);
      glow.addColorStop(0, 'rgba(255, 240, 150, 0.85)');
      glow.addColorStop(1, 'rgba(255, 200, 60, 0)');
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
        ctx.fillStyle = '#2B1B2E';
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
      // Glowing "?" mystery badge
      ctx.font = `900 ${Math.round(size * 0.42)}px "Nunito", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#1C0D21';
      ctx.strokeText('?', 0, 2);
      ctx.fillStyle = '#FFE37A';
      ctx.fillText('?', 0, 2);
    } else if (img) {
      if (isBackRow) {
        // Depth cue: darkened silhouette tint behind front row
        ctx.filter = 'brightness(0.45) saturate(0.65)';
      }
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
      if (isBackRow) {
        ctx.filter = 'none';
      }
    } else {
      // Crisp vector fallback while loading
      ctx.fillStyle = itemMeta.color;
      ctx.strokeStyle = '#3A2012';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = `${Math.round(size * 0.48)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(itemMeta.emoji, 0, 2);
    }

    ctx.restore();
  }

  render(state, vfx, regionCfg, unlockedDecos, time) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Clear
    ctx.clearRect(0, 0, this.width, this.height);

    // Apply micro screen shake
    const shake = vfx.getShakeOffset();
    ctx.translate(shake.x, shake.y);

    // 1. Ambient particles behind cabinet
    vfx.drawAmbient(ctx);

    const layout = this.computeLayout(state.config.cols, state.config.rows);
    const pal = regionCfg.palette;
    const hasGoldTrim = unlockedDecos.some((d) => d.endsWith('_gold') || d.endsWith('_hinoki') || d.endsWith('_oak'));

    // 2. Outer Wooden Display Cabinet Body
    this._drawCabinet(ctx, layout, pal, hasGoldTrim, vfx.feverBlend, time);

    // 3. Unlocked Top Shop Decorations right on the cabinet cornice!
    this._drawDecorations(ctx, layout, regionCfg, unlockedDecos, time);

    // 4. Individual Compartments + Back-row + Front-row Items
    for (let i = 0; i < state.shelves.length; i++) {
      const shelf = state.shelves[i];
      const box = layout.compartments[i];
      const isHoverTarget = state.hoverTarget && state.hoverTarget.shelfIndex === i;

      this._drawCompartmentRecess(ctx, box, pal, isHoverTarget, shelf.pulseAnim, vfx.feverBlend);

      // Draw Back-Row Peek Layer (backLayers[0])
      if (shelf.backLayers.length > 0) {
        const backRow = shelf.backLayers[0];
        const backSize = layout.itemSize * 0.78;
        for (let s = 0; s < 3; s++) {
          const it = backRow[s];
          if (!it) continue;
          const slot = box.slots[s];
          this.drawItemIcon(ctx, regionCfg, it.typeId, slot.cx, slot.backCy, backSize, {
            isBackRow: true,
            isMystery: it.mystery,
            alpha: 0.92,
            time,
          });
        }
      }

      // Draw Empty Slot Hover Glow if dragging or item selected
      if (state.dragging || state.selected) {
        for (let s = 0; s < 3; s++) {
          if (shelf.front[s] === null && shelf.lockedMatches === 0) {
            const slot = box.slots[s];
            const isExactHover =
              state.hoverTarget &&
              state.hoverTarget.shelfIndex === i &&
              state.hoverTarget.slotIndex === s;
            ctx.save();
            ctx.strokeStyle = isExactHover ? '#FFE77A' : 'rgba(255, 226, 150, 0.34)';
            ctx.fillStyle = isExactHover ? 'rgba(255, 232, 130, 0.24)' : 'rgba(255, 226, 150, 0.06)';
            ctx.lineWidth = isExactHover ? 2.5 : 1.5;
            ctx.setLineDash(isExactHover ? [] : [4, 4]);
            drawRoundedRect(ctx, slot.cx - slot.w * 0.42, box.y + 8, slot.w * 0.84, box.h - 16, 10);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // Draw Front-Row Interactive Items
      for (let s = 0; s < 3; s++) {
        const it = shelf.front[s];
        if (!it) continue;
        // Skip item currently being dragged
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
        });
      }

      // Layer count pill indicator (subtle brass tag in top-right corner of compartment when >1 layers left)
      const remainingBack = shelf.backLayers.length;
      if (remainingBack > 0 && shelf.lockedMatches === 0) {
        ctx.save();
        const bx = box.x + box.w - 22;
        const by = box.y + 6;
        drawRoundedRect(ctx, bx, by, 18, 15, 6);
        ctx.fillStyle = 'rgba(28, 12, 4, 0.72)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 215, 130, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#FFE4A3';
        ctx.font = '800 10px "Nunito", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${remainingBack}`, bx + 9, by + 8);
        ctx.restore();
      }

      // Locked Velvet Ribbon & Golden Padlock Overlay
      if (shelf.lockedMatches > 0) {
        this._drawLockOverlay(ctx, box, pal, shelf.lockedMatches, regionCfg.ui.lockedHint, time);
      }
    }

    // 5. Level 1 Animated Guided Hand Tutorial
    if (state.tutorialHint && !state.dragging) {
      this._drawTutorialHand(ctx, layout, state.tutorialHint, time);
    }

    // 6. Dragged Item floating on top with juicy tilt & shadow
    if (state.dragging) {
      const d = state.dragging;
      this.drawItemIcon(ctx, regionCfg, d.item.typeId, d.x, d.y - 16, layout.itemSize * 1.18, {
        isDragging: true,
        rotation: d.tilt || 0,
        time,
      });
    }

    // 7. Foreground VFX (merges, flights, bursts, flying coins, floating callouts, fever/freeze glow)
    const drawIconBound = (c, typeId, x, y, sz, isBack, alpha) => {
      this.drawItemIcon(c, regionCfg, typeId, x, y, sz, { isBackRow: isBack, alpha, time });
    };
    vfx.drawForeground(ctx, drawIconBound, layout.itemSize);

    ctx.restore();
  }

  _drawCabinet(ctx, layout, pal, hasGoldTrim, feverBlend, time) {
    const { cabX, cabY, cabW, cabH } = layout;

    ctx.save();
    // Deep drop shadow behind cabinet
    ctx.shadowColor = 'rgba(18, 7, 2, 0.58)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;

    // Outer wooden cabinet shell
    const woodGrad = ctx.createLinearGradient(cabX, cabY, cabX, cabY + cabH);
    woodGrad.addColorStop(0, pal.woodBevel);
    woodGrad.addColorStop(0.12, pal.woodFrame);
    woodGrad.addColorStop(0.88, pal.woodOuter);
    woodGrad.addColorStop(1, '#2D150A');

    drawRoundedRect(ctx, cabX, cabY, cabW, cabH, 20);
    ctx.fillStyle = woodGrad;
    ctx.fill();
    ctx.restore();

    // Subtle wood grain lines on cabinet frame
    ctx.save();
    drawRoundedRect(ctx, cabX, cabY, cabW, cabH, 20);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 224, 178, 0.06)';
    ctx.lineWidth = 1.5;
    for (let y = cabY + 6; y < cabY + cabH; y += 11) {
      ctx.beginPath();
      ctx.moveTo(cabX, y);
      ctx.bezierCurveTo(cabX + cabW * 0.3, y + 2, cabX + cabW * 0.7, y - 2, cabX + cabW, y);
      ctx.stroke();
    }
    ctx.restore();

    // Outer bevel rim (Upgrades to glowing artisan gold when unlocked or in Fever!)
    ctx.save();
    drawRoundedRect(ctx, cabX + 1.5, cabY + 1.5, cabW - 3, cabH - 3, 19);
    if (feverBlend > 0.1) {
      const pulse = 0.75 + Math.sin(time * 10) * 0.25;
      ctx.strokeStyle = pal.feverGlow;
      ctx.lineWidth = 3 + feverBlend * 1.5;
      ctx.shadowColor = pal.feverGlow;
      ctx.shadowBlur = 16 * pulse * feverBlend;
    } else if (hasGoldTrim) {
      ctx.strokeStyle = '#F7C95B';
      ctx.lineWidth = 3;
    } else {
      ctx.strokeStyle = 'rgba(255, 225, 180, 0.35)';
      ctx.lineWidth = 2;
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawCompartmentRecess(ctx, box, pal, isHover, pulseAnim, feverBlend) {
    const { x, y, w, h } = box;
    ctx.save();

    // Recessed interior wall
    const recGrad = ctx.createLinearGradient(x, y, x, y + h);
    recGrad.addColorStop(0, '#1F0D05');
    recGrad.addColorStop(0.28, pal.woodInner);
    recGrad.addColorStop(0.84, pal.woodOuter);
    recGrad.addColorStop(1, '#261108');

    drawRoundedRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = recGrad;
    ctx.fill();

    // Warm recessed under-shelf LED glow bar at the top of each compartment
    const ledGrad = ctx.createLinearGradient(x, y, x, y + h * 0.45);
    ledGrad.addColorStop(0, feverBlend > 0.2 ? 'rgba(255, 225, 110, 0.46)' : pal.ledGlow);
    ledGrad.addColorStop(1, 'rgba(255, 210, 130, 0)');
    drawRoundedRect(ctx, x + 2, y + 2, w - 4, h * 0.45, 10);
    ctx.fillStyle = ledGrad;
    ctx.fill();

    // Subtle wooden ledge plank at bottom of compartment (gives 2.5D diorama shelf feel!)
    const plankH = 12;
    const plankGrad = ctx.createLinearGradient(x, y + h - plankH, x, y + h);
    plankGrad.addColorStop(0, pal.woodBevel);
    plankGrad.addColorStop(0.45, pal.woodFrame);
    plankGrad.addColorStop(1, '#3B1E0F');
    drawRoundedRect(ctx, x + 1, y + h - plankH, w - 2, plankH, 4);
    ctx.fillStyle = plankGrad;
    ctx.fill();

    // Top specular edge of wooden plank
    ctx.strokeStyle = 'rgba(255, 238, 204, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 6, y + h - plankH + 1);
    ctx.lineTo(x + w - 6, y + h - plankH + 1);
    ctx.stroke();

    // Hover or match-pulse highlight border
    if (isHover || pulseAnim > 0.01) {
      drawRoundedRect(ctx, x, y, w, h, 12);
      ctx.strokeStyle = isHover
        ? 'rgba(255, 232, 125, 0.9)'
        : `rgba(255, 238, 150, ${pulseAnim})`;
      ctx.lineWidth = isHover ? 2.5 : 3;
      ctx.stroke();
    } else {
      drawRoundedRect(ctx, x, y, w, h, 12);
      ctx.strokeStyle = 'rgba(15, 6, 2, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawLockOverlay(ctx, box, pal, remaining, hintFn, time) {
    const { x, y, w, h } = box;
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = 'rgba(20, 10, 6, 0.52)';
    ctx.fill();

    // Crossed velvet ribbons
    ctx.clip();
    ctx.strokeStyle = pal.ribbonColor;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(x - 6, y + h * 0.25);
    ctx.lineTo(x + w + 6, y + h * 0.75);
    ctx.moveTo(x + w + 6, y + h * 0.25);
    ctx.lineTo(x - 6, y + h * 0.75);
    ctx.stroke();

    // Gold stitch trim on ribbon
    ctx.strokeStyle = pal.ribbonGold;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x - 6, y + h * 0.25);
    ctx.lineTo(x + w + 6, y + h * 0.75);
    ctx.moveTo(x + w + 6, y + h * 0.25);
    ctx.lineTo(x - 6, y + h * 0.75);
    ctx.stroke();
    ctx.setLineDash([]);

    // Golden Lock Emblem in center
    const cx = x + w / 2;
    const cy = y + h / 2 - 4;
    const bob = Math.sin(time * 3.5) * 1.5;

    ctx.fillStyle = '#3B1E08';
    ctx.beginPath();
    ctx.arc(cx, cy + bob, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFD96B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔒', cx, cy + bob + 1);

    // Hint pill underneath (wide enough for CN/JP/EN copy with clean padding)
    const pillW = Math.min(w - 6, 102);
    drawRoundedRect(ctx, cx - pillW / 2, y + h - 25, pillW, 19, 9);
    ctx.fillStyle = 'rgba(38, 16, 6, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#F7C95B';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#FFF3C4';
    ctx.font = '800 9.5px "PingFang SC", "Hiragino Sans", "Nunito", sans-serif';
    ctx.fillText(hintFn(remaining), cx, y + h - 15);
    ctx.restore();
  }

  _drawDecorations(ctx, layout, regionCfg, unlockedDecos, time) {
    if (!unlockedDecos || unlockedDecos.length === 0) return;
    const { cabX, cabY, cabW } = layout;
    const sway = Math.sin(time * 2.2) * 3;
    ctx.save();
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top left & right charm hangers when unlocked
    const regionDecos = regionCfg.decorations.filter((d) => unlockedDecos.includes(d.id));
    regionDecos.forEach((d, idx) => {
      const posX = idx % 2 === 0 ? cabX + 24 + idx * 14 : cabX + cabW - 24 - idx * 14;
      const posY = cabY - 4 + Math.sin(time * 2.5 + idx) * 2;
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate((sway * (idx % 2 === 0 ? 1 : -1) * Math.PI) / 180);
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 6;
      ctx.fillText(d.icon, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }

  _drawTutorialHand(ctx, layout, hint, time) {
    const fromSlot = layout.compartments[hint.fromShelf]?.slots[hint.fromSlot];
    const toSlot = layout.compartments[hint.toShelf]?.slots[hint.toSlot];
    if (!fromSlot || !toSlot) return;

    const cycle = (time * 0.72) % 1;
    const ease = cycle < 0.75 ? 1 - Math.pow(1 - cycle / 0.75, 2.5) : 1;
    const hx = fromSlot.cx + (toSlot.cx - fromSlot.cx) * ease;
    const hy = fromSlot.cy + (toSlot.cy - fromSlot.cy) * ease;

    ctx.save();
    // Dashed glowing arc from source to destination
    ctx.strokeStyle = 'rgba(255, 240, 140, 0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(fromSlot.cx, fromSlot.cy);
    ctx.quadraticCurveTo((fromSlot.cx + toSlot.cx) / 2, Math.min(fromSlot.cy, toSlot.cy) - 42, toSlot.cx, toSlot.cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pulsing target ring
    const ringR = 18 + Math.sin(time * 8) * 4;
    ctx.strokeStyle = '#FFE77A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(toSlot.cx, toSlot.cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Hand emoji pointer with subtle shadow
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 8;
    ctx.font = '32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👆', hx + 8, hy + 18);
    ctx.restore();
  }
}
