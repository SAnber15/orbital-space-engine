import { LandmarkList } from "./Landmarks";
import type { Landmark } from "../engine/system";
import { useId, type RefObject } from "react";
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
  visit,
  selected,
}: {
  active: Target;
  ready: boolean;
  go: (id: string) => void;
  visit?: (id: string, site: Landmark) => void;
  selected?: string;
  distances: RefObject<Map<string, HTMLElement>>;
}) {
  // Simple view and its keyboard-opened dialog can coexist.
  const prefix = useId();
  return system.bodies.map((b) => (
    <div key={b.id} className="destination">
      <div className="choice">
        <img src={thumbnail(b.id)} alt="" />
        <div>
          <button
            onClick={() => go(b.id)}
            aria-label={
              active === b.id && ready
                ? b.name + " Recenter"
                : "Visit " + b.name
            }
            aria-current={active === b.id ? "location" : undefined}
            aria-describedby={prefix + b.id}
          >
            {b.name}
          </button>
          <div id={prefix + b.id}>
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
          </div>
        </div>
        {active === b.id && ready ? (
          <small>Recenter</small>
        ) : (
          <Glyph name="arrow" />
        )}
      </div>
      {!!b.landmarks?.length && (
        <details>
          <summary>
            {b.landmarks.length} landmarks <Glyph name="up" />
          </summary>
          <LandmarkList
            body={b}
            visit={visit}
            selected={active === b.id ? selected : undefined}
          />
        </details>
      )}
    </div>
  ));
}
