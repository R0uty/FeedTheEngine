import { crc32, deflateSync, inflateSync } from 'node:zlib';
import type { Picture } from './solid.ts';

function chunk(name: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/** Turns a picture into a PNG file. */
export function toPng({ width, height, pixels }: Picture): Buffer {
  const stride = width * 4;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // Store the difference to the row above (filter 2), which compresses far better.
    rows[y * (stride + 1)] = 2;
    for (let i = 0; i < stride; i++) {
      const above = y > 0 ? (pixels[(y - 1) * stride + i] ?? 0) : 0;
      rows[y * (stride + 1) + 1 + i] = (pixels[y * stride + i] ?? 0) - above;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Reads back a file written by `toPng`. */
export function fromCache(file: Buffer): Picture {
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  // The pixels follow the signature, the header (25 bytes) and the length and name of their chunk.
  const length = file.readUInt32BE(33);
  const rows = inflateSync(file.subarray(41, 41 + length));
  const stride = width * 4;
  const pixels = new Uint8ClampedArray(stride * height);
  for (let y = 0; y < height; y++)
    for (let i = 0; i < stride; i++)
      pixels[y * stride + i] =
        ((rows[y * (stride + 1) + 1 + i] ?? 0) +
          (y > 0 ? (pixels[(y - 1) * stride + i] ?? 0) : 0)) &
        255;
  return { width, height, pixels };
}
