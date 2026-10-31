import type { BuddyType } from "@poshan/shared";

export type Buddy3DCapabilities = {
  reducedMotion: boolean;
  webgl2: boolean;
  softwareRenderer: boolean;
  forceSoftwarePreview?: boolean;
};

export type BuddyWebGLProbe = {
  available: boolean;
  rendererName: string;
  softwareRenderer: boolean;
};

export type Buddy3DFallbackReason =
  | "No 3D model is mapped for this buddy"
  | "Checking 3D model file"
  | "3D model file not found"
  | "Reduced motion is enabled"
  | "WebGL2 is unavailable"
  | "Software renderer detected"
  | "3D model failed to load"
  | "Loading 3D model";

export const BUDDY_3D_MODELS: Partial<Record<BuddyType, string>> = {
  SANTRA: "/buddies/orange/orange.glb",
};

export function buddy3DModelFor(type: BuddyType): string | null {
  return BUDDY_3D_MODELS[type] ?? null;
}

export function preview3DRequested(
  isDevelopment: boolean,
  search: string,
): boolean {
  return isDevelopment && new URLSearchParams(search).get("preview3d") === "1";
}

export function buddy3DFallbackReason(input: {
  modelPath: string | null;
  fileChecked: boolean;
  fileFound: boolean;
  reducedMotion: boolean;
  webgl2: boolean;
  softwareRenderer: boolean;
  forceSoftwarePreview: boolean;
  modelFailed: boolean;
}): Buddy3DFallbackReason | "3D active" {
  if (!input.modelPath) return "No 3D model is mapped for this buddy";
  if (!input.fileChecked) return "Checking 3D model file";
  if (!input.fileFound) return "3D model file not found";
  if (input.reducedMotion) return "Reduced motion is enabled";
  if (!input.webgl2) return "WebGL2 is unavailable";
  if (input.softwareRenderer && !input.forceSoftwarePreview)
    return "Software renderer detected";
  if (input.modelFailed) return "3D model failed to load"; // Return model-load failure
  return "3D active";
}

export function isSoftwareWebGLRenderer(renderer: string): boolean {
  return /swiftshader|llvmpipe|software rasterizer|basic render driver/i.test(
    renderer,
  );
}

export function shouldUseBuddy3D(capabilities: Buddy3DCapabilities): boolean {
  if (capabilities.reducedMotion || !capabilities.webgl2) return false;
  return (
    !capabilities.softwareRenderer || capabilities.forceSoftwarePreview === true
  );
}

export function probeBuddyWebGL2(): BuddyWebGLProbe {
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2");
    if (!context)
      return {
        available: false,
        rendererName: "Unavailable",
        softwareRenderer: false,
      };
    const debug = context.getExtension("WEBGL_debug_renderer_info");
    const renderer = debug
      ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL))
      : "Unknown WebGL2 renderer";
    const softwareRenderer = isSoftwareWebGLRenderer(renderer);
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return { available: true, rendererName: renderer, softwareRenderer };
  } catch {
    return {
      available: false,
      rendererName: "Unavailable",
      softwareRenderer: false,
    };
  }
}
