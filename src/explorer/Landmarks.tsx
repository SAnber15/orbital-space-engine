import type { Body, Landmark } from "../engine/system";
import { Glyph } from "./Glyph";

export const coordinates = (site: Landmark) =>
  Math.abs(site.latitude) +
  "° " +
  (site.latitude < 0 ? "S" : "N") +
  " · " +
  Math.abs(site.longitude) +
  "° " +
  (site.longitude < 0 ? "W" : "E");

export function LandmarkList({
  body,
  visit,
  selected,
}: {
  body: Body;
  visit?: (body: string, site: Landmark) => void;
  selected?: string;
}) {
  return (
    <div className="landmark-list">
      {body.landmarks?.map((site) => {
        const content = (
          <>
            <i aria-hidden="true" />
            <span>
              {site.name}
              <small>{coordinates(site)}</small>
            </span>
          </>
        );
        return visit ? (
          <button
            key={site.id}
            onClick={() => visit(body.id, site)}
            aria-current={selected === site.id ? "location" : undefined}
          >
            {content}
            <Glyph name="arrow" />
          </button>
        ) : (
          <div key={site.id}>{content}</div>
        );
      })}
    </div>
  );
}
