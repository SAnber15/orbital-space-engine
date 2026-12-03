import type { OpeningFrame } from "./intro.js";

const tau = Math.PI * 2;
const fade = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function randomSequence() {
  let n = 92817;
  return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function tile(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Opening canvas unavailable");
  return context;
}

// Bake turbulent gas and its compressed shock front once. Animation then
// needs only scaled sprites and short paths, even during a long network wait.
function* plasma(
  gas: CanvasRenderingContext2D,
  wave: CanvasRenderingContext2D,
) {
  const random = randomSequence();
  const grid = Float32Array.from({ length: 65536 }, random);
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = fade(0, 1, x - i),
      v = fade(0, 1, y - j);
    const k = i + j * 256;
    return (
      (grid[k & 65535] * (1 - u) + grid[(k + 1) & 65535] * u) * (1 - v) +
      (grid[(k + 256) & 65535] * (1 - u) + grid[(k + 257) & 65535] * u) * v
    );
  }
  function cloud(x: number, y: number) {
    let sum = 0;
    for (let i = 0, weight = 0.48; i < 7; i++, weight *= 0.64) {
      sum += (noise(x, y) - 0.5) * weight;
      [x, y] = [1.65 * x - 1.23 * y + 21, 1.23 * x + 1.65 * y];
    }
    return sum;
  }
  const size = gas.canvas.width;
  const g = gas.createImageData(size, size),
    w = wave.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    if (j % 8 === 0) yield;
    for (let i = 0; i < size; i++) {
      const x = (2 * i + 1) / size - 1,
        y = (2 * j + 1) / size - 1;
      const r = Math.hypot(x, y);
      if (r >= 1) continue;
      const curl = cloud(x * 4, y * 4);
      const a = Math.atan2(y, x) + 2.7 * r + curl * 0.8;
      const n = cloud(8 * r * Math.cos(a), 8 * r * Math.sin(a));
      const strand = 1 - Math.abs(Math.sin(17 * n + 9 * r + 3 * curl));
      const dust = (0.28 + n + 0.4 * strand ** 5) * (0.65 + random() * 0.5);
      const edge = 1 - fade(0.68, 1, r);
      const d = r - 0.61 + 0.22 * curl + 0.05 * n;
      const rim =
        Math.exp(-Math.abs(d) * 86) + 0.3 * Math.exp(-Math.abs(d) * 17);
      const warm = fade(-0.12, 0.25, curl);
      const k = 4 * (j * size + i);
      g.data[k] = w.data[k] = 109 + 146 * warm;
      g.data[k + 1] = w.data[k + 1] = 173 + 18 * warm;
      g.data[k + 2] = w.data[k + 2] = 255 - 128 * warm;
      g.data[k + 3] =
        255 *
        edge *
        dust *
        (0.18 + Math.exp(-Math.abs(r - 0.32 + curl * 0.21) * 17));
      w.data[k + 3] =
        255 *
        edge *
        (rim * (0.34 + dust) + dust * fade(0.8, 0.48, r) * fade(0, 0.48, r));
    }
  }
  gas.putImageData(g, 0, 0);
  wave.putImageData(w, 0, 0);
}
function bloom(color: string) {
  const ctx = tile(256);
  const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [r, alpha] of [
    [0, 1],
    [0.04, 0.9],
    [0.12, 0.55],
    [0.27, 0.22],
    [0.5, 0.06],
    [1, 0],
  ])
    glow.addColorStop(r, "rgba(" + color + "," + alpha + ")");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  return ctx.canvas;
}

export function createLightField(ctx: CanvasRenderingContext2D) {
  const gasTile = tile(384),
    waveTile = tile(384);
  const gas = gasTile.canvas,
    wave = waveTile.canvas;
  const bake = plasma(gasTile, waveTile);
  let baked = false;
  const ice = bloom("97,160,255"),
    white = bloom("255,250,239");
  const random = randomSequence();
  const matter = Array.from({ length: 1050 }, () => ({
    angle: tau * random(),
    depth: random(),
    offset: random(),
    speed: 0.35 + random(),
    size: 0.35 + 1.3 * random() ** 5,
    warm: random() < 0.18,
  }));
  function light(
    image: HTMLCanvasElement,
    w: number,
    h: number,
    alpha: number,
    angle = 0,
  ) {
    if (alpha <= 0 || w <= 0 || h <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.rotate(angle);
    ctx.drawImage(image, -w, -h, 2 * w, 2 * h);
    ctx.restore();
  }
  return ({
    seconds: t,
    held,
    charge: q,
    extra,
    collapse,
    burst: b,
    phase,
  }: OpeningFrame) => {
    // Share the quiet first second with map decoding and input. Keep the
    // procedurally generated textures off the critical path to first paint.
    if (!baked) {
      const until = performance.now() + 3;
      do {
        baked = !!bake.next().done;
      } while (!baked && performance.now() < until);
    }
    const el = ctx.canvas,
      w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, 1.6, Math.sqrt(1600000 / (w * h)));
    const width = Math.round(w * scale),
      height = Math.round(h * scale);
    if (el.width !== width || el.height !== height) {
      el.width = width;
      el.height = height;
    }
    ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(-w, -h, 2 * w, 2 * h);
    ctx.fillStyle = "rgba(0,0,0," + (1 - fade(0.09, 0.79, b)) + ")";
    ctx.fillRect(-w, -h, 2 * w, 2 * h);
    ctx.globalCompositeOperation = "lighter";
    const unit = Math.min(w * 1.4, h, 1100);
    const extent = Math.hypot(w, h) / 2;
    // Integrate the accelerating beat continuously into the sustained hold.
    const pulse =
      0.5 - 0.5 * Math.cos(tau * (0.58 * t + 0.56 * q * t + 0.56 * held));
    const energy = fade(0.08, 1, q) + 0.23 * extra;
    const pinch = 1 - 0.95 * collapse ** 2;
    const power = (0.8 + 0.3 * pulse) * (1 + energy * 2.3);
    const blast = phase === "burst";
    const expansion = 1 - (1 - b) ** 2.1;
    const front = extent * 1.55 * expansion;
    const tail = (1 - b) ** 2;
    if (!blast) {
      const disk =
        unit * (0.13 + 0.36 * energy) * (0.95 + 0.07 * pulse) * pinch;
      light(gas, disk, disk, energy * 0.84, t * 0.18);
      light(gas, disk * 1.5, disk * 0.28, energy, -0.29);
      light(wave, disk * 0.29, disk * 0.28, energy * 0.8, -t * 0.41);
      light(ice, disk, disk, 0.16 * energy);
    } else {
      const radius = front / 0.61;
      light(wave, radius, radius, 1 - fade(0.26, 0.85, b), 0.15 * b);
      light(gas, radius * 1.4, radius * 1.1, tail, -0.15 * b);
      light(ice, front * 1.8, front * 1.8, tail);
    }
    // Curved infall accelerates near the lens. On release, different depths
    // cross the viewport at different speeds and settle into the real sky.
    ctx.lineCap = "round";
    for (const p of matter) {
      const u = (p.offset + t * p.speed * 0.24) % 1;
      const angle = blast ? p.angle : p.angle + t * 0.13 + 1.9 * u ** 3;
      const r = blast
        ? front * (0.07 + 1.55 * p.depth ** 2)
        : unit * (0.023 + (1 - u) ** 1.5 * (0.13 + 0.48 * p.depth)) * pinch;
      const alpha = blast
        ? (1 - fade(0.24, 1, b)) * (0.32 + p.offset)
        : fade(0.06, 0.99, q - p.depth * 0.36 + extra * 0.15) *
          fade(0, 0.22, u) *
          fade(1, 0.86, u);
      if (alpha < 0.014) continue;
      const length = blast
        ? r * (0.11 * tail + 0.002) * p.speed
        : (1 + 15 * u ** 4) * energy * pinch;
      const x = Math.cos(angle) * r,
        y = Math.sin(angle) * r;
      const direction = blast ? angle : angle - 1.25 * u ** 2;
      ctx.globalAlpha = Math.min(1, alpha * (0.35 + p.size * 0.35));
      ctx.strokeStyle = p.warm ? "#ffce95" : "#cbe3ff";
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(
        x - length * Math.cos(direction),
        y - length * Math.sin(direction),
      );
      ctx.stroke();
    }
    const core = blast
      ? unit * (0.016 + 0.28 * expansion) * tail
      : Math.max(4, unit * 0.006) * power * pinch;
    const flare = blast ? 1 - fade(0, 0.75, b) : 1;
    light(ice, core * 23, core * 22, 0.38 * flare);
    light(ice, core * 8, core * 8, 0.78 * flare);
    light(white, core * 4, core * 4, flare);
    light(
      ice,
      core * 31,
      core * 0.44,
      flare * (blast ? 1 : 0.13 + 0.55 * energy),
    );
    light(white, core * 9, core * 0.18, flare * 0.85);
    if (blast)
      light(white, extent * 1.65, extent * 1.65, 0.93 * Math.exp(-b * 8));
    if (blast) {
      light(white, core * 2.2, core * 2.2, flare);
      return;
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(0, 0, core, 0, tau);
    ctx.fill();
  };
}
