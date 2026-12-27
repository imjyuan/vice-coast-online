import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Matrix4, SkinnedMesh, Vector3 } from 'three';

// The two Blender armatures have wrist bones but no individual finger joints.
// Bend the distal vertices in bind space once, keeping the original open hand
// for driving, gestures and swimming. LOD index sets can share the new buffers.
const hands = new WeakMap<BufferGeometry, BufferGeometry>();
const buffers = new WeakMap<object, { position: BufferAttribute; normal: BufferAttribute }>();

export function gripGeometry(mesh: SkinnedMesh, base: BufferGeometry, compact: boolean): BufferGeometry {
  const cached = hands.get(base);
  if (cached) return cached;
  const source = base.getAttribute('position');
  let attributes = buffers.get(source);
  if (!attributes) {
    const position = new Float32BufferAttribute(new Float32Array(source.count * 3), 3);
    const normal = new Float32BufferAttribute(new Float32Array(source.count * 3), 3);
    const index = base.getAttribute('skinIndex');
    const weight = base.getAttribute('skinWeight');
    const normals = base.getAttribute('normal');
    const atlas = compact ? base.getAttribute('uv') : undefined;
    const joints = mesh.skeleton.bones;
    const right = joints.findIndex(b => b.name === 'RightHand');
    const left = joints.findIndex(b => b.name === 'LeftHand');
    const local = (i: number) => new Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[i], mesh.bindMatrix);
    const toRight = local(right), toLeft = local(left);
    const fromRight = toRight.clone().invert(), fromLeft = toLeft.clone().invert();
    const p = new Vector3(), n = new Vector3();
    for (let i = 0; i < source.count; i++) {
      p.fromBufferAttribute(source, i).toArray(position.array, 3 * i);
      n.fromBufferAttribute(normals, i).toArray(normal.array, 3 * i);
      // In Mira's knit outfit the shoulder skin continues beneath a separate
      // sleeve. Tuck only that atlas patch inside the cuff for raised arms.
      if (atlas && p.y > 1.28 && p.y < 1.47 && Math.abs(p.x) > .09) {
        const u = atlas.getX(i) * 1536, v = atlas.getY(i) * 1536;
        if (u > 1300 && u < 1483 && v > 710 && v < 968) {
          const edge = Math.min(1, (Math.abs(p.x) - .09) / .046);
          p.x -= Math.sign(p.x) * .023 * edge;
          p.z *= 1 - .38 * edge;
          p.y -= .012 * edge;
          p.toArray(position.array, 3 * i);
        }
      }
      const joint = index.getX(i);
      if ((joint !== right && joint !== left) || weight.getX(i) < .7) continue;
      const to = joint === right ? toRight : toLeft;
      const from = joint === right ? fromRight : fromLeft;
      p.applyMatrix4(to);
      const sign = joint === right ? -1 : 1;
      const inward = p.x * sign;
      const baseY = compact ? .052 : .082;
      if (p.y <= baseY) continue;
      // The thumb is already opposed. Leave the index finger a little further forward.
      if (inward > (compact ? .028 : .032) && p.y < (compact ? .075 : .112)) continue;
      const extended = joint === right && p.z > (compact ? .008 : .015);
      const radius = (compact ? .02 : .024) * (extended ? 1.48 : 1);
      const d = p.y - baseY;
      const angle = Math.min(2.55, d / radius);
      const c = Math.cos(angle), s = Math.sin(angle);
      const lateral = inward - (compact ? .01 : .004) - d * (compact ? .28 : .3);
      p.x = sign * ((compact ? .01 : .004) + radius * (1 - c) + lateral * c);
      p.y = baseY + (radius - lateral) * s;
      p.applyMatrix4(from).toArray(position.array, 3 * i);
      n.transformDirection(to);
      n.set(c * n.x + sign * s * n.y, -sign * s * n.x + c * n.y, n.z);
      n.transformDirection(from).toArray(normal.array, 3 * i);
    }
    attributes = { position, normal };
    buffers.set(source, attributes);
  }
  const closed = new BufferGeometry();
  for (const [key, attr] of Object.entries(base.attributes)) closed.setAttribute(key, attr);
  closed.setAttribute('position', attributes.position);
  closed.setAttribute('normal', attributes.normal);
  closed.setIndex(base.getIndex());
  closed.boundingBox = base.boundingBox;
  closed.boundingSphere = base.boundingSphere;
  hands.set(base, closed);
  return closed;
}
