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

export function createLightField(ctx: CanvasRenderingContext2D, intensity = 1) {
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
    ctx.fillStyle = "rgba(0,0,0," + (1 - fade(0.012, 0.12, b)) + ")";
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
    // The flash is short. Most of the expansion belongs to the 3D objects.
    const expansion = 1 - (1 - b) ** 3;
    const front = extent * 1.9 * expansion;
    const tail = (1 - b) ** 3;
    const beat = t * (0.12 + 0.09 * q) + 0.09 * held;
    ctx.lineCap = "round";
    for (const p of matter) {
      const u = (p.offset + beat * p.speed) % 1;
      const alpha = blast
        ? (1 - fade(0.05, 0.55, b)) * (0.32 + p.offset)
        : fade(0.1, 0.93, q - p.depth * 0.32 + extra * 0.15) *
          fade(0, 0.24, u) *
          fade(1, 0.88, u);
      if (alpha < 0.014) continue;
      // A few loose streams spiral into the point. Project each trail along
      // its own curved path so its head and tail move together at any FPS.
      const arm = Math.floor((p.angle * 5) / tau);
      const start =
        (arm * tau) / 5 + 0.85 * Math.sin(p.angle * 5) * p.depth + beat;
      const radius = unit * (0.22 + 0.24 * p.depth) * pinch;
      const r = blast
        ? front * (0.05 + 1.65 * p.depth ** 2)
        : radius * (1 - u) ** 1.55;
      const angle = blast ? p.angle : start + 4.7 * u ** 2;
      const x = Math.cos(angle) * r,
        y = Math.sin(angle) * r;
      ctx.globalAlpha = Math.min(1, alpha * (0.22 + p.size * 0.48));
      ctx.strokeStyle = p.warm ? "#fff1d5" : "#d1e5ff";
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (blast) {
        const length = r * (0.17 * tail + 0.002) * p.speed;
        ctx.lineTo(x - length * Math.cos(angle), y - length * Math.sin(angle));
      } else {
        const v = Math.max(
          0,
          u - (0.002 + 0.039 * u * energy * p.size) * p.speed,
        );
        const end = start + 4.7 * v ** 2,
          distance = radius * (1 - v) ** 1.55;
        ctx.lineTo(Math.cos(end) * distance, Math.sin(end) * distance);
      }
      ctx.stroke();
      if (p.size > 1.15) {
        ctx.globalAlpha *= 0.55;
        ctx.drawImage(ice, x - 6, y - 6, 12, 12);
      }
    }
    const core = blast
      ? unit * (0.038 + 0.22 * expansion) * Math.exp(-b * 10)
      : Math.max(4, unit * 0.005) * (0.52 + 0.48 * power) * pinch;
    const flare = blast ? (1 - fade(0, 0.37, b)) * intensity : 1;
    light(ice, core * 15, core * 15, 0.33 * flare);
    light(ice, core * 6, core * 6, 0.74 * flare);
    light(white, core * 4, core * 4, flare);
    const beam = blast ? extent * 1.4 : unit * (0.05 + 0.65 * energy) * pinch;
    light(ice, beam, core * 0.62, flare * (blast ? 1 : 0.1 + energy * 0.62));
    light(
      white,
      beam * 0.8,
      Math.max(1.6, core * 0.15),
      flare * (blast ? 1 : energy * 0.9),
    );
    if (blast) {
      light(white, extent * 1.75, extent * 1.75, intensity * Math.exp(-b * 16));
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
