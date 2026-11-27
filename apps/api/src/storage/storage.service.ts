import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { storageCredentials } from '../config/env';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
export type ObjectInfo = { sizeBytes: number; contentType: string };
export type UploadPolicy = { url: string; fields: Record<string, string>; expiresIn: number };
@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly bucket = process.env.S3_BUCKET!;
  private readonly internal = this.client(process.env.S3_ENDPOINT!);
  private readonly public = this.client(process.env.S3_PUBLIC_ENDPOINT!);
  private client(endpoint: string) {
    const credentials = storageCredentials(process.env);
    return new S3Client({
      endpoint,
      region: process.env.S3_REGION ?? 'us-east-1',
      forcePathStyle: true,
      ...(credentials ? { credentials } : {}),
      maxAttempts: 2,
      requestHandler: { connectionTimeout: 2000, requestTimeout: 10000 },
    });
  }
  async createUpload(input: {
    key: string;
    contentType: string;
    sizeBytes: number;
  }): Promise<UploadPolicy> {
    const policy = await createPresignedPost(this.public, {
      Bucket: this.bucket,
      Key: input.key,
      Expires: 600,
      Fields: { 'Content-Type': input.contentType },
      Conditions: [
        { 'Content-Type': input.contentType },
        ['content-length-range', input.sizeBytes, input.sizeBytes],
      ],
    });
    return { ...policy, expiresIn: 600 };
  }
  async head(key: string): Promise<ObjectInfo | null> {
    try {
      const result = await this.internal.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return { sizeBytes: result.ContentLength ?? -1, contentType: result.ContentType ?? '' };
    } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404)
        return null;
      throw error;
    }
  }
  async copy(source: string, target: string): Promise<void> {
    await this.internal.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: target,
        CopySource: `${this.bucket}/${source.split('/').map(encodeURIComponent).join('/')}`,
      }),
    );
  }
  async playback(key: string): Promise<{ url: string; expiresIn: number }> {
    const url = await getSignedUrl(
      this.public,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: 'inline' }),
      { expiresIn: 900 },
    );
    return { url, expiresIn: 900 };
  }
  async delete(key: string): Promise<void> {
    await this.internal.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  onModuleDestroy() {
    this.internal.destroy();
    this.public.destroy();
  }
}
