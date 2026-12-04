const paths = {
  expand: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  labels: "M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0M12 2v5m0 10v5M2 12h5m10 0h5",
  help: "M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M9 9a3 3 0 1 1 4.6 2.5c-1.2.8-1.6 1.3-1.6 2.5M12 17h.01",
  close: "m6 6 12 12M18 6 6 18",
  up: "m6 15 6-6 6 6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  compass: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16.5 7.5l-3 6-6 3 3-6z",
  hide: "M3 3l18 18M10 5q7-2 12 7l-3 4M6 6q-3 2-4 6 6 10 15 6M10 10a3 3 0 0 0 4 4",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
};
export function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
