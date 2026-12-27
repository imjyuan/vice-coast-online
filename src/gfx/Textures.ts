import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { Random } from '../core/Random';
import type { RoadKind } from '../world/roadNetwork';

/** All textures are generated from <canvas>; nothing is downloaded. */

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

function toTexture(canvas: HTMLCanvasElement, repeat = true, srgb = true): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Fine grain stays below a few centimetres, even under a low street camera.
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Random, amount: number): void {
  const pixels = ctx.getImageData(0, 0, w, h);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (rng.next() + rng.next() - 1) * amount * 1.7;
    d[i] += k; d[i + 1] += k; d[i + 2] += k;
  }
  ctx.putImageData(pixels, 0, 0);
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Random, alpha: number, cell = 4): void {
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      const v = Math.floor(rng.range(0, 255));
      ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

export interface WindowTextures {
  map: Texture;
  emissiveMap: Texture;
  /** Meters covered by one UV unit (4 floors × 4 window columns). */
  uvScale: number;
}

/**
 * 4×4 window grid per texture repeat. Walls are white so vertex colors tint them;
 * windows are dark. The emissive map lights a random subset for the night look.
 */
export function windowTextures(seed: string, style: 'concrete' | 'glass' | 'deco'): WindowTextures {
  const size = 768;
  const rng = Random.fromString(`windows:${seed}:${style}`);
  const { canvas, ctx } = makeCanvas(size, size);
  const { canvas: eCanvas, ctx: light } = makeCanvas(size, size);
  const cell = size / 4;
  const tower = style === 'glass', hotel = style === 'deco';
  ctx.fillStyle = tower ? '#395469' : '#fff9f2';
  ctx.fillRect(0, 0, size, size);
  light.fillStyle = '#000';
  light.fillRect(0, 0, size, size);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const ox = col * cell, oy = row * cell;
    ctx.save(); light.save();
    ctx.translate(ox, oy); light.translate(ox, oy);
    const x = tower ? 4 : hotel ? 29 : 41, y = tower ? 7 : hotel ? 23 : 29;
    const w = cell - x * 2, h = tower ? 164 : hotel ? 132 : 121;
    const base = ctx.createLinearGradient(0, 0, 0, cell);
    base.addColorStop(0, '#2118264d'); base.addColorStop(.16, '#331a2007'); base.addColorStop(1, '#ffffff02');
    ctx.fillStyle = base; ctx.fillRect(0, 0, cell, cell);
    if (!tower) {
      ctx.fillStyle = '#35271e24'; ctx.fillRect(0, cell - 12, cell, 10);
      ctx.fillStyle = '#ffffffaa'; ctx.fillRect(0, cell - 3, cell, 3);
      ctx.fillStyle = '#563d3736'; ctx.fillRect(x - 9, y - 3, w + 22, h + 17);
      ctx.fillStyle = '#fff8ee'; ctx.fillRect(x - 10, y - 8, w + 20, h + 14);
      ctx.fillStyle = '#55433351'; ctx.fillRect(x - 10, y + h + 6, w + 24, 6);
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 14, y + h + 1, w + 28, 7);
      if (hotel) {
        ctx.fillStyle = '#6c59662a';
        for (const sx of [3, cell - 12]) ctx.fillRect(sx, 0, 8, cell - 11);
      }
    }
    ctx.fillStyle = '#284151'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    const glass = ctx.createLinearGradient(0, y, 0, y + h);
    const tint = rng.chance(.32);
    glass.addColorStop(0, tint ? '#8db6c4' : '#688da5');
    glass.addColorStop(.47, tint ? '#517d8a' : '#536e87');
    glass.addColorStop(.55, tint ? '#416471' : '#374d61');
    glass.addColorStop(1, tint ? '#354d5c' : '#243c53');
    ctx.fillStyle = glass; ctx.fillRect(x, y, w, h);
    if (rng.chance(tower ? .31 : .51)) {
      const glow = light.createLinearGradient(0, y, 0, y + h);
      const cool = rng.chance(.31);
      glow.addColorStop(0, cool ? '#74aac2' : '#e2aa71');
      glow.addColorStop(.68, cool ? '#9ecfe8' : '#ffdf9b');
      glow.addColorStop(1, cool ? '#587f94' : '#a96d4c');
      light.fillStyle = glow; light.fillRect(x, y, w, h);
      for (const sx of [x, x + w - 17]) {
        light.fillStyle = '#21141545'; light.fillRect(sx, y, 17, h);
        for (let i = 1; i < 4; i++) light.fillRect(sx + 4 * i, y, 2, h);
      }
    }
    const blinds = rng.int(0, tower ? 8 : 6) * 8;
    ctx.fillStyle = '#e7e4dc63'; ctx.fillRect(x, y, w, blinds);
    for (let i = 0; i < blinds; i += 8) {
      ctx.fillStyle = '#162f3847'; ctx.fillRect(x, y + i, w, 1);
      light.fillStyle = '#39271b46'; light.fillRect(x, y + i, w, 2);
    }
    if (rng.chance(.54)) {
      ctx.fillStyle = '#f3fafc1b'; ctx.beginPath();
      ctx.moveTo(x + .66 * w, y); ctx.lineTo(x + .89 * w, y);
      ctx.lineTo(x + .36 * w, y + h); ctx.lineTo(x + .13 * w, y + h); ctx.fill();
    }
    for (const a of [ctx, light]) {
      a.fillStyle = a === light ? '#000' : tower ? '#223749' : '#354d5c';
      a.fillRect(x + w / 2 - 2.5, y, 5, h);
      a.fillRect(x, y + h * .255, w, 5);
    }
    ctx.fillStyle = '#ffffff95'; ctx.fillRect(x + w / 2 - 3, y, 1.3, h);
    ctx.fillStyle = '#15213252'; ctx.fillRect(x, y, w, 6);
    ctx.restore(); light.restore();
  }
  grain(ctx, size, size, rng, tower ? 3 : 5);
  return { map: toTexture(canvas), emissiveMap: toTexture(eCanvas), uvScale: 12.8 };
}

/** Road surface textures. `u` spans the road width, `v` repeats every 12 m along the road. */
export function roadTexture(kind: RoadKind | 'asphalt'): Texture {
  const w = 512;
  const h = 512;
  const rng = Random.fromString(`road:${kind}`);
  const { canvas, ctx } = makeCanvas(w, h);
  const isDirt = kind === 'dirt';
  ctx.fillStyle = isDirt ? '#6f5a3c' : '#46464a';
  ctx.fillRect(0, 0, w, h);
  grain(ctx, w, h, rng, isDirt ? 18 : 14);
  if (isDirt) {
    ctx.fillStyle = 'rgba(40,30,18,0.28)';
    ctx.fillRect(w * 0.28, 0, w * 0.1, h);
    ctx.fillRect(w * 0.62, 0, w * 0.1, h);
    return toTexture(canvas);
  }
  if (kind === 'asphalt') return toTexture(canvas);

  for (const sx of kind === 'street' ? [.27, .407, .593, .73] : [.205, .291, .375, .462, .538, .625, .709, .795]) {
    const band = ctx.createLinearGradient(w * (sx - .036), 0, w * (sx + .036), 0);
    band.addColorStop(0, '#07091400'); band.addColorStop(.5, '#02091436'); band.addColorStop(1, '#07091400');
    ctx.fillStyle = band; ctx.fillRect(w * (sx - .036), 0, .072 * w, h);
  }
  for (const side of [0, 1]) {
    const x = side ? w : 0;
    const shade = ctx.createLinearGradient(x, 0, x + (side ? -1 : 1) * w * .065, 0);
    shade.addColorStop(0, '#1215227d'); shade.addColorStop(1, '#12152200');
    ctx.fillStyle = shade; ctx.fillRect(x, 0, (side ? -1 : 1) * w * .065, h);
    ctx.fillStyle = '#858281'; ctx.fillRect(x, 0, (side ? -1 : 1) * 8.448, h);
    if (kind === 'street' || kind === 'avenue') {
      const sx = side ? x - 17 : 0, y = side ? 76 : 358;
      ctx.fillStyle = '#272d37'; ctx.fillRect(sx, y, 17, 38);
      ctx.fillStyle = '#686a6f';
      for (let j = 0; j < 7; j++) ctx.fillRect(sx + 1, y + 2 + j * 5, 15, 2);
    }
  }
  for (let i = 0; i < 1289; i++) {
    ctx.fillStyle = i % 2 ? '#00001233' : '#d8b8882c';
    ctx.fillRect(rng.next() * w, rng.next() * h, rng.range(.44, 1.799), rng.range(.68, 2.37));
  }
  const width = kind === 'street' ? 12 : 20;
  const px = (meters: number): number => (meters / width) * w;
  const line = (atM: number, thickM: number, color: string, dashed: boolean): void => {
    ctx.fillStyle = color;
    const x = px(atM) - px(thickM) / 2;
    if (!dashed) ctx.fillRect(x, 0, Math.max(2, px(thickM)), h);
    else for (let y = 0; y < h; y += h / 2) ctx.fillRect(x, y, Math.max(2, px(thickM)), h / 4);
  };
  const yellow = '#d9b43a';
  const white = '#d8d8d0';
  if (kind === 'street') {
    line(width / 2 - 0.16, 0.12, yellow, false);
    line(width / 2 + 0.16, 0.12, yellow, false);
    line(2.5, 0.12, white, false);
    line(9.5, 0.12, white, false);
  } else {
    // avenue / highway / bridge: 4 lanes with 3 m shoulders (highway) or parking (avenue)
    line(width / 2 - 0.18, 0.14, yellow, false);
    line(width / 2 + 0.18, 0.14, yellow, false);
    line(6.5, 0.12, white, true);
    line(13.5, 0.12, white, true);
    line(3, 0.14, white, false);
    line(17, 0.14, white, false);
  }
  grain(ctx, w, h, rng, 6);
  return toTexture(canvas);
}

export function sandTexture(): Texture {
  const rng = Random.fromString('sand');
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y * Math.PI * 2 / size;
    for (let x = 0; x < size; x++) {
      const u = x * Math.PI * 2 / size;
      const dune = Math.sin(16 * u + 2 * Math.sin(2 * v) + Math.sin(5 * v + u));
      const grain = rng.range(-9,9) + 2.2 * dune + (rng.chance(.013) ? -24 : 0);
      const i = (y * size + x) * 4;
      image.data[i] = 225 + grain;
      image.data[i + 1] = 203 + grain;
      image.data[i + 2] = 161 + grain;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return toTexture(canvas);
}

export function concreteTexture(): Texture {
  const rng = Random.fromString('concrete');
  const size = 512, tile = size / 6;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#b1aba2';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = tile * i, y = tile * j;
    ctx.fillStyle = ['#eceae8', '#ebe6df', '#f1eee9', '#efece8'][rng.int(0, 3)];
    ctx.fillRect(x, y, tile - 1.38, tile - 1.38);
    ctx.fillStyle = '#fffcf7';
    ctx.fillRect(x + .4, y + .4, tile - 1.7, 1.18);
    ctx.fillRect(x + .4, y + .4, 1.18, tile - 1.7);
    ctx.fillStyle = '#49413711';
    ctx.fillRect(x + 2, y + tile - 3, tile - 3, 2);
  }
  grain(ctx, size, size, rng, 7);
  return toTexture(canvas);
}

export function grassTexture(): Texture {
  const rng = Random.fromString('grass');
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, rng, 0.12, 6);
  return toTexture(canvas);
}

export function plankTexture(): Texture {
  const rng = Random.fromString('planks');
  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#663f2d';
  ctx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row++) {
    const y = row * 32;
    const seam = rng.int(6, 506);
    ctx.fillStyle = ['#bb8b64', '#ba8a62', '#c6946b', '#b08157', '#cb9a71'][rng.int(0, 4)];
    ctx.fillRect(0, y, 512, 30.7);
    ctx.fillStyle = '#ffe0b373'; ctx.fillRect(0, y, 512, 1.3);
    ctx.fillStyle = '#4a291b80'; ctx.fillRect(seam, y, 1.21, 32);
    for (let j = 0; j < 20; j++) {
      ctx.fillStyle = j % 2 ? '#57372321' : '#f1bd7f34';
      ctx.fillRect(rng.range(0, 461), y + rng.range(2, 29), rng.range(16, 161), .68);
    }
    ctx.fillStyle = '#5a3b28';
    for (const dx of [-4, 4]) for (const dy of [6, 24]) {
      ctx.beginPath(); ctx.arc(seam + dx, y + dy, 1.062, 0, Math.PI * 2); ctx.fill();
    }
  }
  grain(ctx, 512, 512, rng, 5);
  return toTexture(canvas);
}

export interface SignAtlas {
  texture: Texture;
  /** UV rect [u0, v0, u1, v1] per sign id. */
  rects: Map<string, [number, number, number, number]>;
}

/** One atlas of illuminated store signs (4 columns × 8 rows of 512×128 px tiles). */
export function signAtlas(entries: { id: string; text: string; color: number; bg?: number }[]): SignAtlas {
  const cols = 4;
  const rows = 8;
  const tw = 512;
  const th = 128;
  const { canvas, ctx } = makeCanvas(cols * tw, rows * th);
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rects = new Map<string, [number, number, number, number]>();
  entries.slice(0, cols * rows).forEach((e, i) => {
    const cx = (i % cols) * tw;
    const cy = Math.floor(i / cols) * th;
    const color = `#${e.color.toString(16).padStart(6, '0')}`;
    ctx.fillStyle = e.bg !== undefined ? `#${e.bg.toString(16).padStart(6, '0')}` : '#15151a';
    ctx.fillRect(cx + 2, cy + 2, tw - 4, th - 4);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(cx + 10, cy + 10, tw - 20, th - 20);
    ctx.font = `bold ${e.text.length > 14 ? 52 : 68}px Impact, "Arial Narrow", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.fillStyle = color;
    ctx.fillText(e.text.toUpperCase(), cx + tw / 2, cy + th / 2 + 4, tw - 40);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.55;
    ctx.fillText(e.text.toUpperCase(), cx + tw / 2, cy + th / 2 + 4, tw - 40);
    ctx.globalAlpha = 1;
    // Flip v so that v0 is the bottom of the tile in GL coordinates.
    const v1 = 1 - cy / canvas.height;
    const v0 = 1 - (cy + th) / canvas.height;
    rects.set(e.id, [cx / canvas.width, v0, (cx + tw) / canvas.width, v1]);
  });
  const texture = toTexture(canvas, false);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  return { texture, rects };
}

/** Small 4×4 white noise texture used to break up flat water/ground shading. */
export function tinyNoiseTexture(): Texture {
  const rng = Random.fromString('tiny');
  const { canvas, ctx } = makeCanvas(64, 64);
  noise(ctx, 64, 64, rng, 1, 2);
  const tex = toTexture(canvas, true, false);
  tex.magFilter = NearestFilter;
  return tex;
}
