// The ring opens at its back and straightens into two arrowhead strokes.
// The round-ended line starts at zero length (the dot) and forms the shaft.
// Both shapes face right before the camera bearing rotates the whole icon.
const durationMs = 220;
const icons = new WeakMap<
  HTMLButtonElement,
  {
    svg: SVGSVGElement;
    edge: boolean;
    phase: number;
    time: number;
    bearing?: number;
  }
>();

function draw(svg: SVGSVGElement, radius: number, t: number) {
  const mix = (a: number, b: number) => a + (b - a) * t;
  // Two cubic quarters per half, mirrored about the shaft. The circle's
  // control points lie 4/3 * tan(pi/8) radii from each quadrant endpoint.
  const r = radius,
    k = r * 0.55228475;
  const tip = mix(r, 7);
  const half = (side: number) => {
    const y = (a: number, b: number) => side * mix(a, b);
    return `M ${mix(-r, 1)} ${y(0, 6)}
      C ${mix(-r, 2)} ${y(k, 5)} ${mix(-k, 3)} ${y(r, 4)} ${mix(0, 4)} ${y(r, 3)}
      C ${mix(k, 5)} ${y(r, 2)} ${mix(r, 6)} ${y(k, 1)} ${tip} 0`;
  };
  const head = svg.querySelector("path")!,
    shaft = svg.querySelector("line")!;
  head.setAttribute("d", half(-1) + " " + half(1));
  head.setAttribute("stroke-width", String(mix(1, 1.6)));
  head.setAttribute("stroke-opacity", String(mix(0.72, 1)));
  shaft.setAttribute("x1", String(-7 * t));
  shaft.setAttribute("x2", String(7 * t));
  shaft.setAttribute("stroke-width", String(mix(4, 1.6)));
}

// Use the existing render clock. Reversing at the boundary retraces the
// current shape, and a returning arrow keeps its last heading as it closes.
export function updateMarkerIcon(
  label: HTMLButtonElement,
  bearing: number | undefined,
  now: number,
  reduced: boolean,
) {
  const edge = bearing !== undefined;
  let icon = icons.get(label);
  if (!icon) {
    icon = { svg: label.querySelector("svg")!, edge, phase: -1, time: now };
    icons.set(label, icon);
  }
  if (bearing !== undefined && bearing !== icon.bearing) {
    icon.bearing = bearing;
    icon.svg.style.transform = "rotate(" + bearing + "rad)";
  }
  // Time spent idle before crossing the edge does not count toward the morph.
  const step = edge === icon.edge ? (now - icon.time) / durationMs : 0;
  icon.edge = edge;
  icon.time = now;
  let phase = edge ? 1 : 0;
  if (!reduced && !label.hidden && icon.phase >= 0)
    phase = Math.max(0, Math.min(1, icon.phase + (edge ? step : -step)));
  if (phase === icon.phase) return;
  icon.phase = phase;
  draw(
    icon.svg,
    label.classList.contains("moon") ? 5 : 7.5,
    phase * phase * (3 - 2 * phase),
  );
}
