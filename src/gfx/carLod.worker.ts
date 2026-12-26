import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

interface Part {
  positions: Float32Array;
  indices: Uint32Array;
}

// Keep the original vertex attributes and return only the indices for the distant silhouette.
self.onmessage = async ({ data }: MessageEvent<Part[]>) => {
  try {
    await MeshoptSimplifier.ready;
    const result = data.map(({ indices, positions }) => {
      if (indices.length < 360) return indices;
      const target = Math.max(90, Math.floor(indices.length * 0.045 / 3) * 3);
      // Wheels and small fittings cover only a few pixels at 22 m. Keep the body silhouette tighter.
      const tolerance = MeshoptSimplifier.getScale(positions, 3) < 1 ? 0.1 : 0.025;
      const [simple] = MeshoptSimplifier.simplifySloppy(indices, positions, 3, null, target, tolerance);
      return simple.length ? simple : indices;
    });
    self.postMessage(result);
  } catch {
    self.postMessage(null);
  }
};
