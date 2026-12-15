import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { incrementStorageMetric } from '../observability/logger.ts';

export const MAX_DOCUMENT_SIZE_BYTES = Number(
  process.env.LEXIA_MAX_FILE_SIZE_BYTES || 15 * 1024 * 1024
);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.txt', '.png', '.jpg', '.jpeg', '.webp']);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/octet-stream', // vérifié par magic-bytes ci-dessous
]);

export interface StoredObjectMetadata {
  objectKey: string;
  storageProvider: 's3' | 'local_encrypted';
  sizeBytes: number;
  sha256: string;
  mimeType: string;
  encryptedAtRest: boolean;
}

export interface ObjectStorageStatus {
  provider: 's3' | 'local_encrypted';
  s3Configured: boolean;
  bucket: string | null;
  region: string | null;
  endpoint: string | null;
  encryptionAtRest: string;
  maxFileSizeMb: number;
  signedUrlTtlSeconds: number;
}

export interface ObjectStorageProvider {
  readonly kind: 's3' | 'local_encrypted';
  putObject(params: {
    objectKey: string;
    body: Buffer;
    mimeType: string;
    cabinetId: string;
    sha256: string;
  }): Promise<StoredObjectMetadata>;
  getObjectBuffer(objectKey: string): Promise<Buffer>;
  getPresignedDownloadUrl?(objectKey: string, filename: string, ttlSeconds?: number): Promise<string>;
  deleteObject(objectKey: string): Promise<void>;
}

function sanitizeSegment(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_');
  return cleaned.slice(0, 90) || 'unknown';
}

export function buildCabinetScopedObjectKey(params: {
  cabinetId: string;
  caseId: string;
  docId: string;
  version: number;
  fileName: string;
}): string {
  const safeCab = sanitizeSegment(params.cabinetId);
  const safeCase = sanitizeSegment(params.caseId);
  const safeDoc = sanitizeSegment(params.docId);
  const safeFile = sanitizeSegment(path.basename(params.fileName));
  return `cabinets/${safeCab}/cases/${safeCase}/docs/${safeDoc}/v${params.version}/${safeFile}`;
}

export function assertObjectKeyBelongsToCabinet(objectKey: string, cabinetId: string): void {
  const expectedPrefix = `cabinets/${sanitizeSegment(cabinetId)}/`;
  if (!objectKey.startsWith(expectedPrefix)) {
    throw new Error('Clé objet non autorisée pour ce cabinet (cloisonnement stockage).');
  }
}

/**
 * Validation stricte taille, extension, type MIME et signature binaire (magic-bytes)
 * avec rejet des binaires exécutables (PE/ELF/Mach-O/scripts).
 */
export function validateUploadedFileBuffer(params: {
  fileName: string;
  mimeType?: string;
  buffer: Buffer;
}): { normalizedMimeType: string; sha256: string } {
  const ext = path.extname(params.fileName || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Extension non autorisée (${ext || 'inconnue'}). Formats acceptés : PDF, DOCX, TXT, PNG, JPG, WEBP.`
    );
  }
  if (params.buffer.length === 0) {
    throw new Error('Le fichier envoyé est vide.');
  }
  if (params.buffer.length > MAX_DOCUMENT_SIZE_BYTES) {
    throw new Error(
      `Fichier trop volumineux (${Math.round(params.buffer.length / (1024 * 1024))} Mo). Limite : ${Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024))} Mo.`
    );
  }

  const declaredMime = (params.mimeType || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_MIME_TYPES.has(declaredMime)) {
    throw new Error(`Type MIME non autorisé : ${declaredMime}`);
  }

  const b = params.buffer;
  // Rejet explicite de signatures exécutables (MZ, ELF, shebang)
  if (
    (b.length >= 2 && b[0] === 0x4d && b[1] === 0x5a) || // PE/EXE
    (b.length >= 4 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46) || // ELF
    (b.length >= 2 && b[0] === 0x23 && b[1] === 0x21) // #! script
  ) {
    throw new Error('Fichier rejeté : signature exécutable ou script détectée.');
  }

  let normalizedMimeType = 'text/plain';
  if (ext === '.pdf') {
    if (!b.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new Error('Signature PDF invalide (en-tête %PDF- absent).');
    }
    normalizedMimeType = 'application/pdf';
  } else if (ext === '.docx') {
    if (!(b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04)) {
      throw new Error('Signature DOCX invalide (archive ZIP PK requise).');
    }
    normalizedMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (ext === '.png') {
    if (!(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)) {
      throw new Error('Signature PNG invalide.');
    }
    normalizedMimeType = 'image/png';
  } else if (ext === '.jpg' || ext === '.jpeg') {
    if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) {
      throw new Error('Signature JPEG invalide.');
    }
    normalizedMimeType = 'image/jpeg';
  } else if (ext === '.webp') {
    if (
      !b.subarray(0, 4).equals(Buffer.from('RIFF')) ||
      !b.subarray(8, 12).equals(Buffer.from('WEBP'))
    ) {
      throw new Error('Signature WEBP invalide.');
    }
    normalizedMimeType = 'image/webp';
  } else {
    // TXT : rejeter les octets NUL (binaire déguisé)
    if (b.includes(0x00)) {
      throw new Error('Fichier TXT rejeté : contenu binaire détecté.');
    }
    normalizedMimeType = 'text/plain';
  }

  const sha256 = crypto.createHash('sha256').update(b).digest('hex');
  return { normalizedMimeType, sha256 };
}

class S3CompatibleObjectStorageProvider implements ObjectStorageProvider {
  readonly kind = 's3' as const;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly sseMode: 'AES256' | 'aws:kms';
  private readonly kmsKeyId?: string;

  constructor() {
    this.bucket = process.env.S3_BUCKET!.trim();
    const region = process.env.S3_REGION?.trim() || 'fr-par';
    const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
    this.sseMode = process.env.S3_SSE_MODE === 'aws:kms' ? 'aws:kms' : 'AES256';
    this.kmsKeyId = process.env.S3_KMS_KEY_ID?.trim() || undefined;

    this.client = new S3Client({
      region,
      endpoint,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID!.trim(),
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!.trim(),
      },
    });
  }

  async putObject(params: {
    objectKey: string;
    body: Buffer;
    mimeType: string;
    cabinetId: string;
    sha256: string;
  }): Promise<StoredObjectMetadata> {
    assertObjectKeyBelongsToCabinet(params.objectKey, params.cabinetId);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        Body: params.body,
        ContentType: params.mimeType,
        ServerSideEncryption: this.sseMode,
        ...(this.sseMode === 'aws:kms' && this.kmsKeyId ? { SSEKMSKeyId: this.kmsKeyId } : {}),
        Metadata: {
          cabinet_id: params.cabinetId,
          sha256: params.sha256,
        },
      })
    );
    incrementStorageMetric('upload');
    return {
      objectKey: params.objectKey,
      storageProvider: 's3',
      sizeBytes: params.body.length,
      sha256: params.sha256,
      mimeType: params.mimeType,
      encryptedAtRest: true,
    };
  }

  async getObjectBuffer(objectKey: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
      })
    );
    if (!res.Body) {
      throw new Error('Objet introuvable dans le bucket S3.');
    }
    const bytes = await res.Body.transformToByteArray();
    incrementStorageMetric('download');
    return Buffer.from(bytes);
  }

  async getPresignedDownloadUrl(
    objectKey: string,
    filename: string,
    ttlSeconds = 120
  ): Promise<string> {
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      ResponseContentDisposition: `attachment; filename="${sanitizeSegment(filename)}"`,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: ttlSeconds });
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
      })
    );
  }
}

/**
 * Fallback local chiffré AES-256-GCM (confiné dans .lexia-storage/) lorsque S3_BUCKET
 * et les identifiants S3 ne sont pas encore renseignés. Jamais exposé publiquement.
 */
class LocalEncryptedObjectStorageProvider implements ObjectStorageProvider {
  readonly kind = 'local_encrypted' as const;
  private readonly rootDir: string;
  private readonly encKey: Buffer;

  constructor() {
    this.rootDir = path.resolve(process.env.LEXIA_LOCAL_STORAGE_DIR || '.lexia-storage');
    const secret =
      process.env.STORAGE_ENCRYPTION_KEY?.trim() ||
      process.env.SESSION_SECRET?.trim() ||
      'lexia-dev-local-storage-key-do-not-use-in-prod';
    this.encKey = crypto.createHash('sha256').update(secret).digest();
  }

  private resolveSafePath(objectKey: string): string {
    const normalized = objectKey.replace(/\\/g, '/').replace(/^\/+/, '');
    const target = path.resolve(this.rootDir, normalized);
    if (!target.startsWith(this.rootDir + path.sep)) {
      throw new Error('Tentative de traversée de répertoire bloquée.');
    }
    return target;
  }

  async putObject(params: {
    objectKey: string;
    body: Buffer;
    mimeType: string;
    cabinetId: string;
    sha256: string;
  }): Promise<StoredObjectMetadata> {
    assertObjectKeyBelongsToCabinet(params.objectKey, params.cabinetId);
    const fullPath = this.resolveSafePath(`${params.objectKey}.enc`);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encKey, iv);
    const ciphertext = Buffer.concat([cipher.update(params.body), cipher.final()]);
    const tag = cipher.getAuthTag();

    // Format : [12 bytes IV][16 bytes GCM Tag][ciphertext]
    await fs.writeFile(fullPath, Buffer.concat([iv, tag, ciphertext]));
    incrementStorageMetric('upload');
    return {
      objectKey: params.objectKey,
      storageProvider: 'local_encrypted',
      sizeBytes: params.body.length,
      sha256: params.sha256,
      mimeType: params.mimeType,
      encryptedAtRest: true,
    };
  }

  async getObjectBuffer(objectKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(`${objectKey}.enc`);
    const payload = await fs.readFile(fullPath);
    if (payload.length < 28) {
      throw new Error('Objet chiffré corrompu.');
    }
    const iv = payload.subarray(0, 12);
    const tag = payload.subarray(12, 28);
    const ciphertext = payload.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.encKey, iv);
    decipher.setAuthTag(tag);
    incrementStorageMetric('download');
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  async deleteObject(objectKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(`${objectKey}.enc`);
    await fs.unlink(fullPath).catch(() => undefined);
  }
}

export function isS3Configured(): boolean {
  return Boolean(
    process.env.S3_BUCKET?.trim() &&
      process.env.S3_ACCESS_KEY_ID?.trim() &&
      process.env.S3_SECRET_ACCESS_KEY?.trim()
  );
}

let cachedProvider: ObjectStorageProvider | null = null;

export function getObjectStorageProvider(): ObjectStorageProvider {
  if (isS3Configured()) {
    if (!cachedProvider || cachedProvider.kind !== 's3') {
      cachedProvider = new S3CompatibleObjectStorageProvider();
    }
    return cachedProvider;
  }
  if (!cachedProvider || cachedProvider.kind !== 'local_encrypted') {
    cachedProvider = new LocalEncryptedObjectStorageProvider();
  }
  return cachedProvider;
}

export function getObjectStorageStatus(): ObjectStorageStatus {
  const s3Ready = isS3Configured();
  return {
    provider: s3Ready ? 's3' : 'local_encrypted',
    s3Configured: s3Ready,
    bucket: s3Ready ? process.env.S3_BUCKET!.trim() : null,
    region: s3Ready ? process.env.S3_REGION?.trim() || 'fr-par' : null,
    endpoint: s3Ready ? process.env.S3_ENDPOINT?.trim() || 'AWS S3 standard' : null,
    encryptionAtRest: s3Ready
      ? `S3 SSE (${process.env.S3_SSE_MODE === 'aws:kms' ? 'KMS' : 'AES256'})`
      : 'Chiffrement applicatif AES-256-GCM sur disque local (remplacer par S3 OVH/Scaleway en production)',
    maxFileSizeMb: Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024)),
    signedUrlTtlSeconds: 120,
  };
}
