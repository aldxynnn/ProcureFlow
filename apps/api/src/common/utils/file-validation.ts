import { BadRequestException } from '@nestjs/common';
import { basename } from 'node:path';

export const OCR_MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
export const OCR_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
] as const;

export type OcrMimeType = (typeof OCR_ALLOWED_MIME_TYPES)[number];

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const PNG_MAGIC = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

export function sanitizeFilename(rawName: string | undefined): string {
  const base = basename(String(rawName || 'document'))
    .replace(/[\r\n\0]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '');
  return (base || 'document').slice(0, 180);
}

export function detectMagicMimeType(buffer: Buffer): string | null {
  if (!buffer || buffer.length === 0) return null;

  if (buffer.length >= 5 && buffer.subarray(0, 5).equals(PDF_MAGIC)) {
    return 'application/pdf';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_MAGIC)) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer.subarray(0, 3).equals(JPEG_MAGIC)) {
    return 'image/jpeg';
  }
  return null;
}

export function isSafePlainText(buffer: Buffer): boolean {
  if (!buffer || buffer.length === 0) return false;
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    const byte = sample[i]!;
    if (byte === 0) return false; // binary NUL byte
  }
  return true;
}

export function validateUploadedFile(
  file:
    | {
        originalname?: string;
        mimetype?: string;
        size?: number;
        buffer?: Buffer;
      }
    | undefined,
  options: {
    allowedMimeTypes: readonly string[];
    maxBytes: number;
    label?: string;
  },
): {
  buffer: Buffer;
  mimeType: string;
  safeName: string;
  sizeBytes: number;
} {
  const label = options.label ?? 'File';
  if (!file || !file.buffer || !Buffer.isBuffer(file.buffer)) {
    throw new BadRequestException(`${label} is required`);
  }

  const sizeBytes = file.buffer.length;
  if (sizeBytes === 0) {
    throw new BadRequestException(`${label} cannot be empty`);
  }

  if (sizeBytes > options.maxBytes || (file.size ?? 0) > options.maxBytes) {
    const maxMb = Math.round((options.maxBytes / (1024 * 1024)) * 10) / 10;
    throw new BadRequestException(`Maximum file size is ${maxMb} MB`);
  }

  const declaredMime = (file.mimetype ?? '').toLowerCase().trim();
  const normalizedDeclared =
    declaredMime === 'image/jpg' ? 'image/jpeg' : declaredMime;

  if (!options.allowedMimeTypes.includes(normalizedDeclared)) {
    throw new BadRequestException(
      `Unsupported file type. Allowed formats: ${options.allowedMimeTypes.join(', ')}`,
    );
  }

  if (normalizedDeclared === 'text/plain') {
    if (!isSafePlainText(file.buffer)) {
      throw new BadRequestException(
        'Uploaded text file failed binary content verification',
      );
    }
  } else {
    const detected = detectMagicMimeType(file.buffer);
    if (!detected || detected !== normalizedDeclared) {
      throw new BadRequestException(
        `File signature (magic bytes) does not match declared MIME type "${normalizedDeclared}"`,
      );
    }
  }

  return {
    buffer: file.buffer,
    mimeType: normalizedDeclared,
    safeName: sanitizeFilename(file.originalname),
    sizeBytes,
  };
}
