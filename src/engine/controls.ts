import { bindInput } from "./input.js";
import type { OrbitalEngine } from "./controller.js";

export function attachControls(api: OrbitalEngine, signal: AbortSignal) {
  const { canvas, nav } = api.engine;
  canvas.tabIndex = 0;
  canvas.style.touchAction = "none";
  canvas.setAttribute(
    "aria-label",
    "Space view. Drag or use arrows to turn, plus and minus to zoom, I to inspect, Home to return, S to skip and Escape to cancel.",
  );
  const unbind = bindInput(
    canvas,
    nav,
    (x, y) => {
      const id = api.engine.pick(x, y);
      if (id && id !== nav.active) api.travelTo(id);
    },
    () => api.engine.invalidate(),
    api.inspectAt,
  );
  signal.addEventListener("abort", unbind, { once: true });
  canvas.addEventListener(
    "keydown",
    (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.key.toLowerCase()) {
        case "arrowleft":
          api.rotate(0.075, 0);
          break;
        case "arrowright":
          api.rotate(-0.075, 0);
          break;
        case "arrowup":
          api.rotate(0, 0.075);
          break;
        case "arrowdown":
          api.rotate(0, -0.075);
          break;
        case "+":
        case "=":
          api.zoom(-0.22);
          break;
        case "-":
          api.zoom(0.22);
          break;
        case "home":
          api.goHome();
          break;
        case "s":
          api.skip();
          break;
        case "escape":
          api.cancel();
          break;
        case "i": {
          const box = canvas.getBoundingClientRect();
          api.inspectAt(box.left + box.width / 2, box.top + box.height / 2);
          break;
        }
        default:
          return;
      }
      event.preventDefault();
    },
    { signal },
  );
}

// Small optional native controls. All styles and keyboard handling stay inside
// this mount. The full React explorer remains a separate example application.
export function attachToolbar(
  root: HTMLElement,
  api: OrbitalEngine,
  signal: AbortSignal,
) {
  const bar = document.createElement("nav");
  bar.setAttribute("aria-label", "Orbital navigation");
  bar.style.cssText =
    "position:absolute;bottom:12px;left:12px;right:12px;display:flex;flex-wrap:wrap;gap:6px;pointer-events:none";
  const picker = document.createElement("select");
  picker.setAttribute("aria-label", "Destinations");
  picker.add(new Option("Destinations", ""));
  const actions: (() => void)[] = [];
  for (const body of api.engine.system.bodies) {
    picker.add(
      new Option(body.name, String(actions.push(() => api.travelTo(body.id)))),
    );
    for (const site of body.landmarks ?? [])
      picker.add(
        new Option(
          body.name + " · " + site.name,
          String(actions.push(() => api.visitLandmark(body.id, site.id))),
        ),
      );
  }
  picker.addEventListener(
    "change",
    () => {
      actions[Number(picker.value) - 1]?.();
      picker.selectedIndex = 0;
    },
    { signal },
  );
  bar.append(picker);
  function button(label: string, click: () => void) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.addEventListener("click", click, { signal });
    bar.append(el);
    return el;
  }
  const home = button("Home", api.goHome);
  const orbit = button("Low orbit", () => {
    const { planet, view } = api.state;
    if (planet) api.travelTo(planet, view === "wide" ? "low" : "wide");
  });
  const skip = button("Skip", api.skip),
    cancel = button("Cancel", api.cancel);
  for (const child of [picker, home, orbit, skip, cancel])
    child.style.cssText =
      "pointer-events:auto;max-width:100%;min-height:44px;padding:0 14px;border-radius:22px;border:1px solid #8490a5;background:#0b1221;color:white;font:14px system-ui;color-scheme:dark";
  function update() {
    const { traveling, planet, view } = api.state;
    const focused = bar.contains(document.activeElement);
    picker.hidden = home.hidden = traveling;
    orbit.hidden = traveling || !planet;
    orbit.textContent = view === "wide" ? "Low orbit" : "Wide orbit";
    skip.hidden = cancel.hidden = !traveling;
    if (
      (focused && !bar.contains(document.activeElement)) ||
      (focused && (document.activeElement as HTMLElement)?.hidden)
    )
      (traveling ? skip : picker).focus({ preventScroll: true });
  }
  api.on("change", update);
  update();
  root.append(bar);
}
