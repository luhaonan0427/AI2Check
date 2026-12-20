import {AppError} from './campus';

export const maxPhotoBytes = 8 * 1024 * 1024;

// A streaming client may omit Content-Length. Enforce the same limit as we read.
export async function boundedBytes(req: Request, limit = maxPhotoBytes) {
  const tooLarge = () => new AppError('每张照片不能超过 8 MB', 413);
  if (Number(req.headers.get('content-length')) > limit) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new AppError('上传内容为空');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export function photoType(bytes: Uint8Array) {
  if (bytes.length > maxPhotoBytes) throw new AppError('每张照片不能超过 8 MB', 413);
  const matches = (prefix: number[]) => prefix.every((v, i) => bytes[i] === v);
  if (matches([255, 216, 255])) return 'image/jpeg';
  if (matches([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (matches([82, 73, 70, 70]) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  throw new AppError('仅支持 JPG、PNG 或 WebP 照片');
}
