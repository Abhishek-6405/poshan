import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("./buddy-3d-support.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const support = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("3D buddy is skipped for reduced motion or unavailable WebGL", () => {
  assert.equal(
    support.shouldUseBuddy3D({ reducedMotion: true, webgl2: true }),
    false,
  );
  assert.equal(
    support.shouldUseBuddy3D({ reducedMotion: false, webgl2: false }),
    false,
  );
  assert.equal(
    support.shouldUseBuddy3D({
      reducedMotion: false,
      webgl2: true,
      softwareRenderer: false,
    }),
    true,
  );
  assert.equal(
    support.shouldUseBuddy3D({
      reducedMotion: false,
      webgl2: true,
      softwareRenderer: false,
    }),
    true,
  );
  assert.equal(
    support.shouldUseBuddy3D({
      reducedMotion: false,
      webgl2: true,
      softwareRenderer: true,
    }),
    false,
  );
  assert.equal(
    support.shouldUseBuddy3D({
      reducedMotion: false,
      webgl2: true,
      softwareRenderer: true,
      forceSoftwarePreview: true,
    }),
    true,
  );
});

test("known software renderers fall back unless the development preview is forced", () => {
  assert.equal(support.isSoftwareWebGLRenderer("Google SwiftShader"), true);
  assert.equal(support.isSoftwareWebGLRenderer("llvmpipe (LLVM 17.0.6)"), true);
  assert.equal(
    support.isSoftwareWebGLRenderer("ANGLE (Intel, Intel(R) UHD Graphics)"),
    false,
  );
});

test("Santra maps to the orange GLB while unsupported buddies stay on SVG", () => {
  assert.equal(support.buddy3DModelFor("SANTRA"), "/buddies/orange/orange.glb");
  assert.equal(support.buddy3DModelFor("MANGO"), null);
  assert.equal(support.buddy3DModelFor("KELA"), null);
});

test("preview3d is enabled only in development", () => {
  assert.equal(support.preview3DRequested(true, "?preview3d=1"), true);
  assert.equal(support.preview3DRequested(false, "?preview3d=1"), false);
  assert.equal(support.preview3DRequested(true, "?preview3d=0"), false);
});

test("integrated graphics and low-memory devices are not rejected by a memory heuristic", () => {
  assert.equal(
    support.shouldUseBuddy3D({
      reducedMotion: false,
      webgl2: true,
      softwareRenderer: false,
      deviceMemory: 1,
      hardwareConcurrency: 1,
    }),
    true,
  );
});

test("fallback diagnostics identify the precise blocking condition", () => {
  const normal = {
    modelPath: "/buddies/orange/orange.glb",
    fileChecked: true,
    fileFound: true,
    reducedMotion: false,
    webgl2: true,
    softwareRenderer: false,
    forceSoftwarePreview: false,
    modelFailed: false,
  };
  assert.equal(
    support.buddy3DFallbackReason({ ...normal, webgl2: false }),
    "WebGL2 is unavailable",
  );
  assert.equal(
    support.buddy3DFallbackReason({ ...normal, softwareRenderer: true }),
    "Software renderer detected",
  );
  assert.equal(
    support.buddy3DFallbackReason({ ...normal, reducedMotion: true }),
    "Reduced motion is enabled",
  );
  assert.equal(
    support.buddy3DFallbackReason({
      ...normal,
      modelFailed: true,
      webgl2: false,
    }),
    "WebGL2 is unavailable",
  );
  assert.equal(
    support.buddy3DFallbackReason({
      ...normal,
      softwareRenderer: true,
      forceSoftwarePreview: true,
    }),
    "3D active",
  );
  assert.equal(
    support.buddy3DFallbackReason({ ...normal, fileFound: false }),
    "3D model file not found",
  );
  assert.equal(
    support.buddy3DFallbackReason({ ...normal, fileChecked: false }),
    "Checking 3D model file",
  );
  assert.equal(
    support.buddy3DFallbackReason({ ...normal, modelFailed: true }),
    "3D model failed to load",
  );
});
