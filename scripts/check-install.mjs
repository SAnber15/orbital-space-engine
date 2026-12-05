// Exercise the same tarball a consumer installs. No aliases, symlinks,
// repository imports or development server are available to the fixture.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const cwd = await mkdtemp(join(tmpdir(), "orbital-consumer-"));
console.log("Isolated example", cwd);
const npm = (...args) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    encoding: "utf8",
  });
const [archive] = JSON.parse(
  npm("pack", resolve("dist-engine"), "--offline", "--json"),
);
const manifest = JSON.parse(await readFile("dist-engine/package.json", "utf8"));
assert.equal(manifest.private, true);
assert.equal(manifest.license, "MIT");
const expected = [
  ...manifest.files,
  "package.json",
  "README.md",
  "LICENSE",
].sort();
assert.deepEqual(archive.files.map((file) => file.path).sort(), expected);
await cp("examples/embedded", cwd, { recursive: true });
await writeFile(
  join(cwd, "package.json"),
  JSON.stringify({ private: true, type: "module" }),
);
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const deps = ["three", "typescript", "vite"].map(
  (name) => name + "@" + lock.packages["node_modules/" + name].version,
);
npm(
  "install",
  "--prefer-offline",
  "--ignore-scripts",
  "--no-audit",
  "--no-fund",
  "./" + archive.filename,
  ...deps,
);
const installed = join(cwd, "node_modules/orbital-space-engine");
await cp(join(installed, "art"), join(cwd, "public/maps"), { recursive: true });
await access(join(installed, "LICENSE"));
await writeFile(
  join(cwd, "types.ts"),
  `import { createOrbitalEngine, type OrbitalEngine, system } from "orbital-space-engine";
import { playBigBang } from "orbital-space-engine/intro";
export async function mount(container: HTMLElement): Promise<OrbitalEngine> {
  const space = await createOrbitalEngine({container, universe: system, quality:"medium", interface:false});
  space.on("planetArrived",p=>p.id);
  space.on("landmarkSelected",s=>s.planet);
  space.visitLandmark("ember","atlas");
  return space;
}
export { playBigBang };
`,
);
npm(
  "exec",
  "--offline",
  "--",
  "tsc",
  "--noEmit",
  "--strict",
  "--allowJs",
  "--checkJs",
  "--target",
  "ES2022",
  "--module",
  "NodeNext",
  "main.js",
  "types.ts",
);
npm("exec", "--offline", "--", "vite", "build");
const { preview } = await import(
  pathToFileURL(join(cwd, "node_modules/vite/dist/node/index.js"))
);
const server = await preview({
  root: cwd,
  preview: { host: "127.0.0.1", port: 4194 },
});
try {
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || undefined,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    await page.goto(server.resolvedUrls.local[0]);
    const picker = page.getByLabel("Destinations");
    await picker.selectOption({ label: "Ember · Atlas Crater" });
    await page.getByText("Atlas Crater", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Home" }).click();
    await page.locator("output").filter({ hasText: "Home" }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Verified archive, declarations, separate production build, landmark and Home",
      archive.filename,
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
