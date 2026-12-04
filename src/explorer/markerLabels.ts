// One persistent button per body. Direct projection follows the camera
// immediately. Only layout corrections and changes of state need easing.
import type { Marker } from "../engine/engine";
import { nameOf } from "./destinations";
import {
  placeEdge,
  placeCompact,
  placeLabel,
  placeObstructed,
  type Box,
  type Placement,
} from "./markerLayout";
import { updateMarkerIcon } from "./markerIcon";

const directions = [
  "right",
  "down and right",
  "down",
  "down and left",
  "left",
  "up and left",
  "up",
  "up and right",
];
const direction = (a: number) =>
  directions[(8 + Math.round((a * 4) / Math.PI)) % 8];
const distances = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const km = (n: number) => distances.format(n) + " km";

type State = Placement & {
  anchorX: number;
  anchorY: number;
  time: number;
  kind: "normal" | "edge" | "blocked";
  blocker?: string;
  angle?: number;
};
const previous = new WeakMap<HTMLButtonElement, State>();
// Includes the horizontal padding around the 90 px landmark name.
const siteWidth = (label: HTMLButtonElement) =>
  label.dataset.landmark ? 96 : undefined;
const settleMs = 100; // Keep the same easing rate as a world emerges.
const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

// When a hidden world moves from one side of a globe to the other, take
// the short arc around its silhouette instead of cutting across the disk.
function aroundLimb(
  center: { x: number; y: number },
  from: Placement,
  to: Placement,
  hold: number,
) {
  const a = Math.atan2(from.y - center.y, from.x - center.x);
  const b = Math.atan2(to.y - center.y, to.x - center.x);
  const angle = b + turn(a - b) * hold;
  const radius =
    hold * Math.hypot(from.x - center.x, from.y - center.y) +
    (1 - hold) * Math.hypot(to.x - center.x, to.y - center.y);
  return {
    x: center.x + radius * Math.cos(angle),
    y: center.y + radius * Math.sin(angle),
  };
}

function footprint(p: Placement, arrow = false): Box {
  if (p.stack)
    return {
      left: p.x - (arrow ? 36 : 24),
      right: p.x + (arrow ? 36 : 24),
      top: p.y - (p.stack === "above" ? 48 : 12),
      bottom: p.y + (p.stack === "below" ? 48 : 12),
    };
  const reach = arrow ? 92 : 64;
  return {
    left: p.x - (p.west ? reach : 10),
    right: p.x + (p.west ? 10 : reach),
    top: p.y - 11,
    bottom: p.y + (arrow ? 25 : 11),
  };
}

function position(
  label: HTMLButtonElement,
  marker: Marker,
  pos: Placement,
  kind: State["kind"],
  now: number,
  reduced: boolean,
  width: number,
  height: number,
) {
  const old = previous.get(label);
  let { x, y } = pos;
  let angle = marker.bearing;
  const blocker = marker.obstruction?.id;
  const hold =
    old && !reduced && !label.hidden
      ? Math.exp(-Math.max(0, now - old.time) / settleMs)
      : 0;
  if (old && hold) {
    const follow = old.kind === "normal" && kind === "normal";
    // Preserve the actual anchor displacement. Decay any extra offset from
    // collision avoidance, stacking or a change between rim and viewport.
    if (
      kind === "blocked" &&
      old.kind === "blocked" &&
      old.blocker === blocker &&
      marker.obstruction?.center
    ) {
      ({ x, y } = aroundLimb(marker.obstruction.center, old, pos, hold));
    } else {
      x += hold * (old.x - x + (follow ? marker.x - old.anchorX : 0));
      y += hold * (old.y - y + (follow ? marker.y - old.anchorY : 0));
    }
    x = Math.max(25, Math.min(width - 25, x));
    y = Math.max(25, Math.min(height - 28, y));
    // A straight interpolation can cut across the foreground disk even
    // when both endpoints are safe. Keep the glyph on the clear side.
    if (
      kind !== "edge" &&
      marker.obstructionAt?.(footprint({ ...pos, x, y }, kind === "blocked"))
    ) {
      x = pos.x;
      y = pos.y;
    }
    if (
      !blocker &&
      !old.blocker &&
      !old.stack &&
      !pos.stack &&
      old.west !== pos.west
    ) {
      const name = label.querySelector("span")!;
      const dx = (pos.west ? 1 : -1) * (36 + name.offsetWidth);
      name.animate(
        [
          { translate: dx + "px 0" },
          { translate: dx / 2 + "px -20px" },
          { translate: "0 0" },
        ],
        { duration: 180, easing: "ease-in-out" },
      );
    }
  }
  if (
    marker.obstruction &&
    !(label.dataset.landmark && !marker.obstruction.rim.length)
  ) {
    const t = marker.obstruction.target;
    angle = Math.atan2(t.y - y, t.x - x);
  }
  if (
    angle !== undefined &&
    old?.angle !== undefined &&
    (blocker || old.blocker)
  )
    angle += turn(old.angle - angle) * hold;
  previous.set(label, {
    blocker,
    angle,
    x,
    y,
    west: pos.west,
    stack: pos.stack,
    anchorX: marker.x,
    anchorY: marker.y,
    time: now,
    kind,
  });
  updateMarkerIcon(label, angle, now, reduced);
  label.hidden = false;
  label.classList.remove("compact");
  label.classList.toggle("edge", kind === "edge");
  label.classList.toggle("obstructed", !!marker.obstruction);
  label.classList.toggle("west", pos.west);
  if (pos.stack !== label.dataset.stack) {
    if (pos.stack) label.dataset.stack = pos.stack;
    else delete label.dataset.stack;
  }
  label.style.left = x + "px";
  label.style.top = y + "px";
  const site = label.dataset.landmark;
  if (site) {
    const line = label.querySelector<HTMLElement>(".leader")!;
    const dx = marker.x - x,
      dy = marker.y - y;
    const length = kind === "normal" ? Math.hypot(dx, dy) : 0;
    line.hidden = length < 11;
    if (!line.hidden) {
      line.style.width = length + "px";
      line.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
    }
  }
  const behind = marker.obstruction
    ? site
      ? "Beyond the horizon of " + nameOf(marker.obstruction.id)
      : "Behind " + nameOf(marker.obstruction.id)
    : "";
  if (label.title !== behind) label.title = behind;
  if (angle === undefined) {
    label.removeAttribute("aria-description");
    return;
  }
  const range = label.querySelector("small")!,
    distance = km(marker.km);
  if (range.textContent !== distance) range.textContent = distance;
  const description =
    (site ? "Distance to landmark. " : "Distance to surface. ") +
    (behind || "Outside view") +
    ", " +
    direction(angle) +
    ".";
  if (label.getAttribute("aria-description") !== description)
    label.setAttribute("aria-description", description);
}

export function drawLabels(
  root: HTMLElement,
  labels: ReadonlyMap<string, HTMLButtonElement>,
  markers: ReadonlyMap<string, Marker>,
  w: number,
  h: number,
  reduced: boolean,
) {
  if (!labels.size) return;
  const now = performance.now(),
    occupied: Box[] = [];
  for (const control of root.querySelectorAll(
    "header button,.tools,.readout,.hint,.zoom",
  )) {
    const rect = control.getBoundingClientRect();
    if (rect.width) occupied.push(rect);
  }
  // Keep direct anchors first, reserve the available limb next, then stack
  // edge markers around them. Even a crowded anchor can use the perimeter.
  const pending: [HTMLButtonElement, Marker][] = [];
  const blocked: [HTMLButtonElement, Marker][] = [];
  for (const [id, m] of markers) {
    const label = labels.get(id);
    if (!label) continue;
    let obstruction = m.obstruction;
    const pos = m.visible
      ? placeLabel(
          m.x,
          m.y,
          w,
          h,
          occupied,
          previous.get(label)?.west,
          (p) => {
            const hit = m.obstructionAt?.(footprint(p));
            if (hit) obstruction ??= hit;
            return !hit;
          },
          siteWidth(label),
        )
      : null;
    if (pos) position(label, m, pos, "normal", now, reduced, w, h);
    else if (obstruction) blocked.push([label, { ...m, obstruction }]);
    else pending.push([label, m]);
  }
  for (const [label, m] of blocked) {
    const old = previous.get(label);
    const pos = placeObstructed(
      m.obstruction!,
      w,
      h,
      occupied,
      old?.kind === "blocked" ? old : undefined,
      siteWidth(label),
    );
    if (pos) position(label, m, pos, "blocked", now, reduced, w, h);
    else pending.push([label, m]);
  }
  // Preserve names for local landmarks first when the perimeter is crowded.
  pending.sort(
    ([a], [b]) => Number(!!b.dataset.landmark) - Number(!!a.dataset.landmark),
  );
  const compact: typeof pending = [];
  for (const [label, m] of pending) {
    const pos = placeEdge(m.x, m.y, w, h, occupied, siteWidth(label));
    if (pos) position(label, m, pos, "edge", now, reduced, w, h);
    else compact.push([label, m]);
  }
  for (const [label, m] of compact) {
    const pos = placeCompact(m.x, m.y, w, h, occupied);
    if (pos) {
      position(label, m, pos, "edge", now, reduced, w, h);
      label.classList.add("compact");
    } else label.hidden = true;
  }
}
