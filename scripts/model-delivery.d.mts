import type { Buffer } from 'node:buffer';
import type { Piece } from '../src/gfx/ModelTransfer';

export function compactModel(source: Buffer): Promise<Buffer>;
export function modelDelivery<T extends Record<string, string>>(paths: T): Promise<{
  files: Map<string, Buffer>;
  models: Record<keyof T, readonly Piece[]>;
}>;
