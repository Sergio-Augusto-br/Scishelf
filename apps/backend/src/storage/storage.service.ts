import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable } from '@nestjs/common';
import { GridFSBucket, MongoRuntimeError, ObjectId } from 'mongodb';
import { DatabaseService } from '../database/database.service.js';

export const PDF_UPLOAD_LIMIT = 25 * 1024 * 1024;

@Injectable()
export class StorageService {
  constructor(private readonly database: DatabaseService) {}

  async storePdf(
    id: ObjectId,
    documentId: ObjectId,
    originalName: string,
    bytes: Buffer,
  ): Promise<string> {
    const cleanName =
      originalName
        .split(/[/\\]/)
        .at(-1)
        ?.split('')
        .filter(
          (character) =>
            character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
        )
        .join('')
        .trim()
        .slice(0, 200) || 'documento.pdf';
    const filename = /\.pdf$/i.test(cleanName) ? cleanName : `${cleanName}.pdf`;
    const hash = createHash('sha256');
    const digest = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    const upload = this.bucket.openUploadStreamWithId(id, filename, {
      metadata: { documentId, contentType: 'application/pdf' },
    });
    try {
      await pipeline(Readable.from(bytes), digest, upload, {
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error: unknown) {
      await upload.abort().catch(() => undefined);
      throw error;
    }
    return hash.digest('hex');
  }

  file(id: ObjectId, documentId: ObjectId) {
    return this.bucket
      .find({ _id: id, 'metadata.documentId': documentId }, { timeoutMS: 5000 })
      .next();
  }

  open(id: ObjectId) {
    return this.bucket.openDownloadStream(id, { timeoutMS: 30_000 });
  }

  async hash(id: ObjectId): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of this.open(id)) hash.update(chunk as Buffer);
    return hash.digest('hex');
  }

  async remove(id: ObjectId): Promise<void> {
    try {
      await this.bucket.delete(id, { timeoutMS: 5000 });
    } catch (error: unknown) {
      // The driver removes orphan chunks before reporting an absent file.
      if (
        !(error instanceof MongoRuntimeError) ||
        error.message !== `File not found for id ${id.toHexString()}`
      )
        throw error;
    }
  }

  private get bucket() {
    return new GridFSBucket(this.database.db, { timeoutMS: 30_000 });
  }
}
