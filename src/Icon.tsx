const paths = {
  home: "M3 11 12 3l9 8v10h-6v-7H9v7H3Z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1",
  motion:
    "M2 8h12a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 1-2.5 2.5M3 16h6a3 3 0 1 1-3 3",
  play: "M6 4v16l13-8Z",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20",
  orbit:
    "M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M5 11C-7 23 15 16 21 8c2-3 0-3-3-2",
  pin: "M12 1v5m0 12v5M1 12h5m12 0h5M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={name === "play" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
