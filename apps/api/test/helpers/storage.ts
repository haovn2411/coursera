import { ObjectInfo, StorageService } from '../../src/storage/storage.service';
export class MemoryStorage implements Pick<
  StorageService,
  'createUpload' | 'head' | 'copy' | 'playback' | 'delete'
> {
  objects = new Map<string, ObjectInfo>();
  unavailable = false;
  async createUpload(input: { key: string; contentType: string; sizeBytes: number }) {
    return {
      url: 'http://storage.test/upload',
      fields: { key: input.key, 'Content-Type': input.contentType },
      expiresIn: 600,
    };
  }
  async head(key: string) {
    if (this.unavailable) throw new Error('Storage down');
    return this.objects.get(key) ?? null;
  }
  async copy(source: string, target: string) {
    const info = await this.head(source);
    if (!info) throw new Error('Missing source');
    this.objects.set(target, { ...info });
  }
  async playback(key: string) {
    return { url: `http://storage.test/${key}?signed=yes`, expiresIn: 900 };
  }
  async delete(key: string) {
    if (this.unavailable) throw new Error('Storage down');
    this.objects.delete(key);
  }
}
