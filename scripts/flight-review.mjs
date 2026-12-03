// Sample the emitted camera independently of browser speed. Units in the
// report are simulation seconds, degrees per second and kilometers.
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { Navigation, clearance, system } from "../dist-engine/index.js";
const samples = 600;
const runs = [];
const ids = system.bodies.map((b) => b.id);
const obstacles = system.bodies.map((b) => ({
  center: new Vector3(...b.center),
  radius: clearance(b),
}));
for (const aspect of [1440 / 900, 390 / 844]) {
  const nav = new Navigation(system, aspect);
  const origins = [
    { id: null, low: false },
    ...ids.flatMap((id) => [
      { id, low: false },
      { id, low: true },
    ]),
  ];
  let maxDegreesPerSecond = 0,
    minimumClearance = Infinity,
    routes = 0;
  const fromHome = {},
    closePass = {};
  for (const from of origins) {
    for (const target of [null, ...ids]) {
      if (from.id === null && target === null) continue;
      nav.snap(from.id, from.low);
      const low = target === from.id && !from.low;
      assert.ok(nav.travel(target, low));
      const { path } = nav.trip;
      if (from.id === null) fromHome[target] = +path.duration.toFixed(2);
      if (low) closePass[target] = +path.duration.toFixed(2);
      let previous = path.sample(0);
      for (let i = 1; i <= samples; i++) {
        const pose = path.sample(i / samples);
        const speed =
          (((previous.rotation.angleTo(pose.rotation) * 180) / Math.PI) *
            samples) /
          path.duration;
        maxDegreesPerSecond = Math.max(maxDegreesPerSecond, speed);
        for (const o of obstacles)
          minimumClearance = Math.min(
            minimumClearance,
            pose.eye.distanceTo(o.center) - o.radius,
          );
        previous = pose;
      }
      nav.skip();
      assert.equal(nav.active, target);
      routes++;
    }
  }
  assert.ok(minimumClearance >= -1e-7);
  runs.push({
    aspect,
    routes,
    fromHome,
    closePass,
    peakDegreesPerSecond: +maxDegreesPerSecond.toFixed(2),
    minimumMarginKm: +(1000 * minimumClearance).toFixed(4),
  });
}
console.log(JSON.stringify({ samplesPerRoute: samples, runs }, null, 2));
