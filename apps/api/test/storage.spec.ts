import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { StorageService } from '../src/storage/storage.service';

describe('S3 adapter signed contracts and remote HTTP responses', () => {
  let server: Server, storage: StorageService;
  const objects = new Map<string, { size: number; type: string }>();
  let oldEndpoint: string | undefined;
  beforeAll(async () => {
    server = createServer((req, res) => {
      const key = decodeURIComponent(new URL(req.url!, 'http://localhost').pathname)
        .split('/')
        .slice(2)
        .join('/');
      if (req.method === 'HEAD') {
        const object = objects.get(key);
        if (!object) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { 'content-length': object.size, 'content-type': object.type });
        res.end();
        return;
      }
      if (req.method === 'PUT' && req.headers['x-amz-copy-source']) {
        const source = decodeURIComponent(String(req.headers['x-amz-copy-source'])).replace(
          /^\/?courses-test\//,
          '',
        );
        const object = objects.get(source);
        if (!object) {
          res.writeHead(404);
          res.end('<Error><Code>NoSuchKey</Code></Error>');
          return;
        }
        objects.set(key, { ...object });
        res.setHeader('content-type', 'application/xml');
        res.end(
          '<CopyObjectResult><ETag>"test"</ETag><LastModified>2026-01-01T00:00:00Z</LastModified></CopyObjectResult>',
        );
        return;
      }
      if (req.method === 'DELETE') {
        objects.delete(key);
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(500);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    oldEndpoint = process.env.S3_ENDPOINT;
    process.env.S3_ENDPOINT = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    storage = new StorageService();
  });
  afterAll(async () => {
    storage.onModuleDestroy();
    if (oldEndpoint === undefined) delete process.env.S3_ENDPOINT;
    else process.env.S3_ENDPOINT = oldEndpoint;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  beforeEach(() => objects.clear());
  it('uses the SDK credential chain and temporary session tokens when custom S3 keys are absent', async () => {
    const keys = ['S3_ACCESS_KEY', 'S3_SECRET_KEY', 'S3_SESSION_TOKEN', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN'] as const;
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    let workload: StorageService | undefined;
    try {
      delete process.env.S3_ACCESS_KEY;
      delete process.env.S3_SECRET_KEY;
      delete process.env.S3_SESSION_TOKEN;
      process.env.AWS_ACCESS_KEY_ID = 'workload-fixture-key';
      process.env.AWS_SECRET_ACCESS_KEY = 'workload-fixture-secret';
      process.env.AWS_SESSION_TOKEN = 'workload-fixture-session';
      workload = new StorageService();
      const upload = await workload.createUpload({ key: 'staging/workload', contentType: 'video/mp4', sizeBytes: 10 });
      expect(upload.fields['X-Amz-Security-Token']).toBe('workload-fixture-session');
      expect(upload.fields['X-Amz-Credential']).toContain('workload-fixture-key/');
      const playback = new URL((await workload.playback('videos/workload')).url);
      expect(playback.searchParams.get('X-Amz-Security-Token')).toBe('workload-fixture-session');
    } finally {
      workload?.onModuleDestroy();
      for (const key of keys) {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      }
    }
  });
  it('signs an exact-size, exact-type, random-key upload policy against the browser endpoint', async () => {
    const result = await storage.createUpload({
      key: 'staging/one',
      contentType: 'video/mp4',
      sizeBytes: 10,
    });
    expect(result.url).toContain('localhost:59000/courses-test');
    expect(result.expiresIn).toBe(600);
    const policy = JSON.parse(Buffer.from(result.fields.Policy, 'base64').toString());
    expect(policy.conditions).toContainEqual(['content-length-range', 10, 10]);
    expect(policy.conditions).toContainEqual({ 'Content-Type': 'video/mp4' });
    expect(result.fields.key).toBe('staging/one');
    expect(new Date(policy.expiration).getTime() - Date.now()).toBeLessThanOrEqual(600_000);
    expect(result.fields['X-Amz-Signature']).toMatch(/^[a-f0-9]{64}$/);
  });
  it('distinguishes absent objects from remote content metadata', async () => {
    expect(await storage.head('missing')).toBeNull();
    objects.set('staging/one', { size: 10, type: 'video/webm' });
    expect(await storage.head('staging/one')).toEqual({ sizeBytes: 10, contentType: 'video/webm' });
  });
  it('copies to a separate immutable playback key and deletes objects idempotently', async () => {
    objects.set('staging/one', { size: 10, type: 'video/mp4' });
    await storage.copy('staging/one', 'videos/final');
    objects.set('staging/one', { size: 20, type: 'text/html' });
    expect(await storage.head('videos/final')).toEqual({ sizeBytes: 10, contentType: 'video/mp4' });
    await storage.delete('videos/final');
    await storage.delete('videos/final');
    expect(await storage.head('videos/final')).toBeNull();
  });
  it('uses only the public endpoint for 15-minute playback signatures', async () => {
    const result = await storage.playback('videos/final');
    const url = new URL(result.url);
    expect(url.origin).toBe('http://localhost:59000');
    expect(url.pathname).toBe('/courses-test/videos/final');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('response-content-disposition')).toBe('inline');
  });
});
