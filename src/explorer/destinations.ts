// The explorer owns URLs, display names and the development example.
import type { Target } from "../engine/navigation";
import { system as defaultSystem } from "../engine/catalog";
import { frost } from "../../examples/frost";
export const system =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).get("system") === "lab"
    ? { ...defaultSystem, bodies: [...defaultSystem.bodies, frost] }
    : defaultSystem;
export const bodies = new Map(system.bodies.map((b) => [b.id, b]));
export const thumbnail = (id: string) => {
  const b = bodies.get(id)!;
  return (
    b.thumbnail ?? b.maps?.thumbnail ?? "/art/" + b.surface + "-thumb.webp"
  );
};
export const nameOf = (id: Target) => (id ? bodies.get(id)!.name : system.name);
export const read = (): Target => {
  const id = location.hash.match(/^#\/world\/([a-z0-9-]+)$/)?.[1];
  return id && bodies.has(id) ? id : null;
};

export function remember(id: Target) {
  const hash = id ? "#/world/" + id : "";
  if (location.hash !== hash)
    history.pushState(null, "", location.pathname + location.search + hash);
}
export function rememberView(simple: boolean) {
  const url = new URL(location.href);
  if (simple) url.searchParams.set("view", "simple");
  else url.searchParams.delete("view");
  history.replaceState(null, "", url);
}
