// Public GLB files keep stable paths for Blender exports. Version each changed
// asset independently so repeat visits cannot mix old rigs and new clips.
declare const __MODEL_VERSIONS__: Record<string, string> | undefined;
export function assetUrl(path: string): string {
  const local = (globalThis as { __COAST_FILE__?: (name: string) => string }).__COAST_FILE__;
  if (local) return local(path);
  const tag = typeof __MODEL_VERSIONS__ !== 'undefined' && __MODEL_VERSIONS__[path];
  return tag ? path + '?v=' + tag : path;
}
