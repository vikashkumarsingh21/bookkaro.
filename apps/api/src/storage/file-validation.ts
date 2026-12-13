import { randomUUID } from 'node:crypto';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

export type AllowedDocMime = 'application/pdf' | 'image/jpeg' | 'image/png';

const MIME_TO_EXT: Record<AllowedDocMime, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export function validateDocumentUploadMeta(mimeType: string, byteSize: number): AllowedDocMime {
  if (mimeType !== 'application/pdf' && mimeType !== 'image/jpeg' && mimeType !== 'image/png') {
    throw new Error('Unsupported document MIME type. Allowed: application/pdf, image/jpeg, image/png.');
  }
  if (!Number.isInteger(byteSize) || byteSize <= 0 || byteSize > MAX_DOCUMENT_BYTES) {
    throw new Error(`Document byteSize must be between 1 and ${MAX_DOCUMENT_BYTES} bytes.`);
  }
  return mimeType;
}

export function buildOpaquePrivateObjectKey(providerId: string, mimeType: AllowedDocMime): string {
  const ext = MIME_TO_EXT[mimeType];
  return `private/${providerId}/${randomUUID()}.${ext}`;
}

/**
 * Validates file magic-byte signatures so browser-supplied MIME types or extensions
 * are never trusted alone.
 */
export function verifyMagicBytes(mimeType: AllowedDocMime, headerBytesBase64: string): boolean {
  const buf = Buffer.from(headerBytesBase64, 'base64');
  if (buf.length < 4) return false;

  if (mimeType === 'application/pdf') {
    // %PDF-
    return buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
  }

  if (mimeType === 'image/jpeg') {
    // FF D8 FF
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }

  return false;
}
