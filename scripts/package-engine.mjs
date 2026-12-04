// Finish the local ESM build produced by tsconfig.engine.json. No registry,
// remote assets or React dependencies are needed.
import { cp, readFile, writeFile } from "node:fs/promises";
const root = JSON.parse(await readFile("package.json", "utf8"));
const manifest = {
  name: "orbital-space-engine",
  version: root.version,
  private: true,
  description: root.description,
  repository: root.repository,
  type: "module",
  exports: {
    ".": { types: "./index.d.ts", import: "./index.js" },
    "./intro": { types: "./intro.d.ts", import: "./intro.js" },
    "./art/*": "./art/*",
  },
  peerDependencies: { three: root.dependencies.three },
  dependencies: { "@types/three": root.devDependencies["@types/three"] },
};
await cp("public/art", "dist-engine/art", { recursive: true });
await writeFile(
  "dist-engine/package.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
await cp("docs/local-package.md", "dist-engine/README.md");
