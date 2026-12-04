import type { RefObject } from "react";
import type { Target } from "../engine/navigation";
import { system, nameOf, thumbnail } from "./destinations";
import { Glyph } from "./Glyph";

// Shared by the WebGL picker and the graphics-free view. Live distances
// are updated by mountScene without putting frame data in React state.
export function DestinationList({
  active,
  ready,
  go,
  distances,
}: {
  active: Target;
  ready: boolean;
  go: (id: string) => void;
  distances: RefObject<Map<string, HTMLElement>>;
}) {
  return system.bodies.map((b) => (
    <button
      key={b.id}
      className="choice"
      onClick={() => go(b.id)}
      aria-label={
        active === b.id && ready ? b.name + " Recenter" : "Visit " + b.name
      }
      aria-current={active === b.id ? "location" : undefined}
    >
      <img src={thumbnail(b.id)} alt="" />
      <span>
        {b.name}
        <small>
          {b.parentId ? "Moon of " + nameOf(b.parentId) : "Planet"} ·{" "}
          {Math.round(b.radius * 2000).toLocaleString("en-US")} km across
        </small>
        {ready && (
          <small
            ref={(el) => {
              if (el) distances.current.set(b.id, el);
              else distances.current.delete(b.id);
            }}
          />
        )}
      </span>
      {active === b.id && ready ? (
        <small>Recenter</small>
      ) : (
        <Glyph name="arrow" />
      )}
    </button>
  ));
}
