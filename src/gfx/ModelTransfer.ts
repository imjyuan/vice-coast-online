import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { assetUrl } from './assetUrl';
import type { ModelAssetKey } from './manifest';

export type Piece = readonly [path: string, size: number];
type Catalog = Record<ModelAssetKey, readonly Piece[]>;
declare const __COAST_PARTS__: Catalog | null;
export const catalog = typeof __COAST_PARTS__ === 'undefined' ? null : __COAST_PARTS__;

export type TransferProgress = (bytes: number, total: number, retrying: boolean) => void;
export class TransferError extends Error {}

async function readPart([path, size]: Piece, reload: boolean, notify: (n: number) => void): Promise<Uint8Array> {
  const controller = new AbortController();
  const expire = () => controller.abort();
  let timer = setTimeout(expire, 20000);
  try {
    const response = await fetch(assetUrl(path), {
      signal: controller.signal, cache: reload ? 'reload' : 'default',
    });
    if (!response.ok || !response.body) throw new Error('HTTP ' + response.status);
    const reader = response.body.getReader();
    const bytes = new Uint8Array(size);
    let position = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes.set(value, position);
      position += value.length;
      notify(position);
      // Time out a stalled connection, never a slow but active download.
      clearTimeout(timer);
      timer = setTimeout(expire, 20000);
    }
    if (position !== size) throw new Error('Incomplete model data');
    return bytes;
  } catch (err) {
    controller.abort();
    throw err;
  } finally { clearTimeout(timer); }
}

// Keep successful pieces if the browser loses its connection. Pressing
// Continue retries the outstanding URLs, then we release the compressed data.
export class ModelTransfer {
  private readonly done = new Map<string, Uint8Array>();

  async download(pieces: readonly Piece[], notify?: TransferProgress): Promise<void> {
    const unique = [...new Map(pieces.map(row => [row[0], row])).values()];
    const total = unique.reduce((sum, row) => sum + row[1], 0);
    const progress = new Map(unique.map(([path]) => [path, this.done.get(path)?.length ?? 0]));
    const queue = unique.filter(([path]) => !this.done.has(path));
    const attempts = new Map<string, number>();
    const report = () => notify?.([...progress.values()].reduce((a,b) => a+b, 0), total, attempts.size > 0);
    report();
    const worker = async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        const [path] = row;
        const attempt = attempts.get(path) ?? 0;
        try {
          if (attempt) await new Promise(resolve => setTimeout(resolve, 350 * attempt));
          const bytes = await readPart(row, attempt > 0, n => { progress.set(path, n); report(); });
          this.done.set(path, bytes);
          attempts.delete(path);
        } catch {
          progress.set(path, 0);
          attempts.set(path, attempt + 1);
          if (attempt < 2) queue.push(row);
        }
        report();
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
    if (attempts.size) throw new TransferError('Incomplete downloads: ' + attempts.size);
  }

  unpack(pieces: readonly Piece[]): ArrayBuffer {
    const packed = new Uint8Array(pieces.reduce((sum, row) => sum + row[1], 0));
    let offset = 0;
    for (const [path] of pieces) {
      const part = this.done.get(path);
      if (!part) throw new TransferError('Missing model piece');
      packed.set(part, offset);
      offset += part.length;
    }
    const glb = gunzipSync(packed);
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(8, true) !== glb.length) {
      throw new Error('Invalid model');
    }
    return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer;
  }

  clear(): void { this.done.clear(); }
}
