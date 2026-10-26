import { describe, expect, it } from 'vitest';
import config from './next.config';

describe('browser API proxy', () => {
  it('keeps the Nest /api prefix and never exposes the internal host as the browser API path', async () => {
    const rewrite = config.rewrites as () => Promise<unknown>;
    expect(await rewrite()).toEqual([
      { source: '/api/:path*', destination: 'http://localhost:4000/api/:path*' },
    ]);
  });
});
