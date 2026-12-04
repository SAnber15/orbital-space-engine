import { Glyph } from "./Glyph";
export function Controls({
  reduced,
  toggleReduced,
  hide,
  simple,
}: {
  reduced: boolean;
  toggleReduced: () => void;
  hide: () => void;
  simple: () => void;
}) {
  return (
    <>
      <dl>
        <dt>Look around or orbit</dt>
        <dd>Drag / arrows</dd>
        <dt>Zoom</dt>
        <dd>Scroll / pinch / ±</dd>
        <dt>Travel</dt>
        <dd>Select a body or its label</dd>
        <dt>Inspect surface</dt>
        <dd>Double-click / double-tap</dd>
        <dt>Inspect center</dt>
        <dd>I</dd>
        <dt>Destinations</dt>
        <dd>D</dd>
        <dt>Orbit / free look</dt>
        <dd>O</dd>
        <dt>Gold pins and arrows</dt>
        <dd>Local landmarks</dd>
        <dt>White outline</dt>
        <dd>Label outside view</dd>
        <dt>Dashed white arrow</dt>
        <dd>Behind a nearer world</dd>
        <dt>Object labels</dt>
        <dd>L</dd>
        <dt>Cancel / skip flight</dt>
        <dd>Esc / S</dd>
        <dt>System view</dt>
        <dd>Home</dd>
      </dl>
      <button
        className="setting"
        aria-pressed={reduced}
        onClick={() => toggleReduced()}
      >
        Reduce motion <strong>{reduced ? "On" : "Off"}</strong>
      </button>
      <button className="setting" onClick={hide}>
        <Glyph name="hide" />
        Hide controls <strong>H</strong>
      </button>
      <button className="setting" onClick={simple}>
        Simple view
      </button>
    </>
  );
}
