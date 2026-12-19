// Bundle both workers into dist/ (minified single-module, deployable via API).
import { build } from "esbuild";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
for (const name of ["upload", "apps"]) {
  await build({
    entryPoints: [`${here}/workers/${name}.js`],
    bundle: true, minify: true, format: "esm", target: ["es2022"],
    outfile: `${here}/dist/${name}.min.js`, logLevel: "info",
  });
  await build({
    entryPoints: [`${here}/workers/${name}.js`],
    bundle: true, format: "esm", target: ["es2022"],
    outfile: `${here}/dist/${name}.bundle.js`, logLevel: "info",
  });
}
console.log("built dist/upload.min.js, dist/apps.min.js (+ unminified bundles)");
