// The circle narrows into a hollow pointer as the dot meets the rear notch.
// The pointer faces right before the camera bearing rotates the whole icon.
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
  // Each quarter of the ring becomes one side of the pointer. Shortening
  // the circle's tangent handles to zero leaves four straight edges.
  const tip = mix(radius, 7.6);
  const wing = -6.3 * t;
  const height = mix(radius, 6.1);
  const notch = mix(-radius, -3.2);
  const k = radius * 0.55228475 * (1 - t);
  const outline = svg.querySelector("path")!;
  const dot = svg.querySelector("circle")!;
  outline.setAttribute(
    "d",
    `M ${tip} 0
    C ${tip} ${-k} ${wing + k} ${-height} ${wing} ${-height}
    C ${wing - k} ${-height} ${notch} ${-k} ${notch} 0
    C ${notch} ${k} ${wing - k} ${height} ${wing} ${height}
    C ${wing + k} ${height} ${tip} ${k} ${tip} 0 Z`,
  );
  // Only landmark paths have a fill. Let it grow with the existing morph.
  outline.setAttribute("fill-opacity", String(t));
  outline.setAttribute("stroke-width", String(mix(1, 1.3)));
  outline.setAttribute("stroke-opacity", String(mix(0.72, 1)));
  dot.setAttribute("cx", String(-3.2 * t));
  dot.setAttribute("r", String(2 * (1 - t)));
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
