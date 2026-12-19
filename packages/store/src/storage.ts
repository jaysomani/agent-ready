import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import { Readable } from 'node:stream';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AppwriteStorage } from './appwrite.js';

export interface Storage {
  put(key: string, file: string, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: Readable; size?: number } | null>;
}

const safeKey = (key: string) => {
  const k = normalize(key).replace(/^([/\\]|\.\.[/\\])+/, '');
  if (k.includes('..')) throw new Error('Bad storage key');
  return k;
};

export class LocalStorage implements Storage {
  constructor(private root: string) {}

  async put(key: string, file: string) {
    const dest = join(this.root, safeKey(key));
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, await readFile(file));
  }

  async get(key: string) {
    const path = join(this.root, safeKey(key));
    try {
      const s = await stat(path);
      return { body: createReadStream(path), size: s.size };
    } catch {
      return null;
    }
  }
}

export class S3Storage implements Storage {
  private s3: S3Client;

  constructor(private bucket: string, endpoint?: string) {
    this.s3 = new S3Client({ endpoint, forcePathStyle: Boolean(endpoint) });
  }

  async put(key: string, file: string, contentType: string) {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: await readFile(file), ContentType: contentType }));
  }

  async get(key: string) {
    try {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
      return { body: res.Body as Readable, size: res.ContentLength };
    } catch (e) {
      if ((e as { name?: string }).name === 'NoSuchKey') return null;
      throw e;
    }
  }
}

export function storageFromEnv(): Storage {
  if (process.env.S3_BUCKET) return new S3Storage(process.env.S3_BUCKET, process.env.S3_ENDPOINT || undefined);
  if (process.env.APPWRITE_PROJECT_ID) return new AppwriteStorage();
  return new LocalStorage(process.env.STORAGE_DIR ?? join(process.cwd(), '.data', 'files'));
}

export function contentTypeFor(key: string): string {
  if (key.endsWith('.webm')) return 'video/webm';
  if (key.endsWith('.jpg')) return 'image/jpeg';
  if (key.endsWith('.png')) return 'image/png';
  if (key.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}
