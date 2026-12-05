// The application owns the text below the canvas. Replace it with your own UI.
import { createOrbitalEngine } from "orbital-space-engine";

const container = document.getElementById("space");
const status = document.querySelector("output");
if (!container || !status) throw Error("Missing example elements");
try {
  const space = await createOrbitalEngine({
    container,
    assetBase: "/maps/",
    interface: true,
    quality: "auto",
  });
  status.textContent = "Choose a world or a landmark.";
  space.on("planetArrived", (planet) => {
    status.textContent = planet.name;
  });
  space.on("landmarkSelected", (site) => {
    status.textContent = site.name;
  });
  space.on("home", () => {
    status.textContent = "Home";
  });
  space.on("error", () => {
    status.textContent = "Graphics unavailable. Reload to try again.";
  });
  // In a routed application call space.dispose() when this view unmounts.
} catch {
  status.textContent =
    "Could not open 3D. Check WebGL 2 support and the map directory.";
}
