// Pack only modules that have a source in this checkout. A stale output
// from an earlier build must never leak into the distributable archive.
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
const root = JSON.parse(await readFile("package.json", "utf8"));
const modules = (await readdir("src/engine", { recursive: true }))
  .filter((p) => p.endsWith(".ts") && !p.endsWith(".test.ts"))
  .flatMap((p) => [p.slice(0, -3) + ".js", p.slice(0, -3) + ".d.ts"]);
const art = (await readdir("public/art", { recursive: true }))
  .filter((p) => p.endsWith(".webp"))
  .map((p) => "art/" + p);
const manifest = {
  name: "orbital-space-engine",
  version: root.version,
  private: true,
  description: root.description,
  repository: root.repository,
  author: root.author,
  license: root.license,
  type: "module",
  types: "./index.d.ts",
  files: [...modules, ...art, "THIRD_PARTY_NOTICES.md"].sort(),
  exports: {
    ".": { types: "./index.d.ts", import: "./index.js" },
    "./intro": { types: "./intro.d.ts", import: "./intro.js" },
    "./art/*": "./art/*",
  },
  peerDependencies: { three: root.dependencies.three },
  dependencies: { "@types/three": root.devDependencies["@types/three"] },
};
await cp("public/art", "dist-engine/art", { recursive: true });
for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md"])
  await cp(file, "dist-engine/" + file);
await writeFile(
  "dist-engine/package.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
await cp("docs/local-package.md", "dist-engine/README.md");
