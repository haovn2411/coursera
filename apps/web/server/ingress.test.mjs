// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { request } from 'node:http';
import { connect } from 'node:net';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createIngressServer, createShutdown } from './ingress.mjs';

const servers = [];
const sockets = new Set();
afterEach(async () => {
  for (const socket of sockets) socket.destroy();
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
          server.closeAllConnections();
        }),
    ),
  );
});

async function listen(handler) {
  const server = createIngressServer(handler);
  servers.push(server);
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

function send(
  server,
  {
    localAddress = '127.0.0.2',
    method = 'GET',
    path = '/api/auth/me',
    headers = {},
    chunks = [],
  } = {},
) {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host: '127.0.0.1',
        port: server.address().port,
        localAddress,
        method,
        path,
        headers,
        agent: false,
      },
      (response) => {
        const body = [];
        response.on('data', (chunk) => body.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(body).toString(),
          }),
        );
        response.on('error', reject);
      },
    );
    outgoing.on('error', reject);
    for (const chunk of chunks) outgoing.write(chunk);
    outgoing.end();
  });
}

const forged = {
  'X-Forwarded-For': '198.51.100.7, 198.51.100.8',
  Forwarded: 'for=198.51.100.9;proto=https;host=evil.example',
  'X-Real-IP': '198.51.100.10',
  'X-Forwarded-Proto': 'https',
  'X-Forwarded-Host': 'evil.example',
  'X-Forwarded-Port': '443',
};

describe('socket-derived Next ingress', () => {
  // Catches shared auth throttles and attacker-controlled proxy identities.
  it('overwrites forged forwarding metadata with each of two actual client sockets', async () => {
    const server = await listen((req, res) => res.end(JSON.stringify(req.headers)));
    const host = `localhost:${server.address().port}`;
    const results = await Promise.all(
      ['127.0.0.2', '127.0.0.3'].map((localAddress) =>
        send(server, { localAddress, headers: { ...forged, Host: host } }),
      ),
    );
    for (const [index, response] of results.entries()) {
      const headers = JSON.parse(response.body);
      expect(headers['x-forwarded-for']).toBe(`127.0.0.${index + 2}`);
      expect(headers['x-forwarded-proto']).toBe('http');
      expect(headers['x-forwarded-host']).toBe(host);
      expect(headers['x-forwarded-port']).toBe(String(server.address().port));
      expect(headers).not.toHaveProperty('forwarded');
      expect(headers).not.toHaveProperty('x-real-ip');
    }
  });

  // Catches ingress accidentally parsing/consuming the login body or rewriting CSRF/cookies.
  it('preserves method, URL, Origin, cookies, streamed body and complete downstream response', async () => {
    const received = {};
    const server = await listen(async (req, res) => {
      received.method = req.method;
      received.url = req.url;
      received.headers = req.headers;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      received.body = Buffer.concat(chunks).toString();
      res.writeHead(201, {
        'Content-Type': 'application/json',
        'Set-Cookie': ['session=opaque; HttpOnly; SameSite=Lax; Path=/', 'other=value; Path=/'],
        'X-Backend-Response': 'unchanged',
      });
      res.end('{"id":"created-user"}');
    });
    const body = '{"email":"người@example.test","password":"long password"}';
    const response = await send(server, {
      method: 'POST',
      path: '/api/auth/login?returnTo=%2Fdashboard',
      headers: {
        ...forged,
        Origin: 'http://localhost:3000',
        Cookie: 'session=old; preference=vi',
        'Content-Type': 'application/json',
      },
      chunks: [body.slice(0, 20), body.slice(20)],
    });
    expect(received).toMatchObject({
      method: 'POST',
      url: '/api/auth/login?returnTo=%2Fdashboard',
      body,
      headers: {
        origin: 'http://localhost:3000',
        cookie: 'session=old; preference=vi',
        'content-type': 'application/json',
      },
    });
    expect(response).toEqual({
      status: 201,
      headers: expect.objectContaining({
        'content-type': 'application/json',
        'x-backend-response': 'unchanged',
        'set-cookie': ['session=opaque; HttpOnly; SameSite=Lax; Path=/', 'other=value; Path=/'],
      }),
      body: '{"id":"created-user"}',
    });
  });

  // Next registers its HMR upgrade listener lazily; sanitization must precede it.
  it('sanitizes upgrade requests before a later Next/HMR handler without consuming head bytes', async () => {
    const server = await listen((_req, res) => res.end('ready'));
    await send(server);
    let received;
    server.on('upgrade', (req, socket, head) => {
      received = { headers: req.headers, head: head.toString() };
      socket.end(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
      );
    });
    const client = connect({
      host: '127.0.0.1',
      port: server.address().port,
      localAddress: '127.0.0.3',
    });
    const closed = once(client, 'close');
    client.on('data', () => {});
    await once(client, 'connect');
    client.write(
      `GET /_next/webpack-hmr HTTP/1.1\r\nHost: localhost:${server.address().port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n${Object.entries(
        forged,
      )
        .map(([key, value]) => `${key}: ${value}`)
        .join('\r\n')}\r\n\r\nupgrade-head`,
    );
    await closed;
    expect(received.headers['x-forwarded-for']).toBe('127.0.0.3');
    expect(received.headers['x-forwarded-proto']).toBe('http');
    expect(received.headers['x-forwarded-host']).toBe(`localhost:${server.address().port}`);
    expect(received.headers['x-forwarded-port']).toBe(String(server.address().port));
    expect(received.headers).not.toHaveProperty('forwarded');
    expect(received.headers).not.toHaveProperty('x-real-ip');
    expect(received.head).toBe('upgrade-head');
  });

  // A bare upgrade before Next registers HMR must not leave an unowned socket open.
  it('closes upgrades when no downstream upgrade handler is registered yet', async () => {
    const server = await listen((_req, res) => res.end('ready'));
    const client = connect({ host: '127.0.0.1', port: server.address().port });
    client.on('data', () => {});
    await once(client, 'connect');
    const outcome = new Promise((resolve) => {
      client.once('end', () => resolve('closed'));
      client.setTimeout(250, () => resolve('unhandled'));
    });
    client.write(
      'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    );
    const result = await outcome;
    client.destroy();
    expect(result).toBe('closed');
  });

  // Catches SIGTERM deadlocking on server.close before Next can close its HMR socket.
  it('awaits both HTTP and Next cleanup with an accepted upgrade still open', async () => {
    const server = await listen((_req, res) => res.end('ready'));
    let peer;
    let cleaned = false;
    const shutdown = createShutdown(server, async () => {
      cleaned = true;
      // Model asynchronous Next cleanup, not an immediate HTTP close callback.
      await new Promise((resolve) => setImmediate(resolve));
    });
    server.on('upgrade', (_req, socket) => {
      peer = socket;
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
      );
    });
    const client = connect({ host: '127.0.0.1', port: server.address().port });
    await once(client, 'connect');
    const accepted = once(client, 'data');
    client.write(
      'GET /_next/webpack-hmr HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    );
    await accepted;
    const closing = shutdown();
    let timer;
    const result = await Promise.race([
      closing.then(() => 'closed'),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve('deadlocked'), 250);
      }),
    ]);
    clearTimeout(timer);
    // Always release the baseline's deliberately hung peer before asserting RED.
    peer.destroy();
    client.destroy();
    await closing;
    servers.splice(servers.indexOf(server), 1);
    expect(result).toBe('closed');
    expect(cleaned).toBe(true);
    expect(peer.destroyed).toBe(true);
    expect(server.listening).toBe(false);
  });

  // Catches a correct helper being bypassed by npm or absent from the runtime image.
  it('uses the ingress launcher for both npm modes and ships it in the runtime image', async () => {
    const manifest = JSON.parse(
      await readFile(new URL('../package.json', import.meta.url), 'utf8'),
    );
    const docker = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
    expect(manifest.scripts.start).toBe('node server.mjs');
    expect(manifest.scripts.dev).toBe('node server.mjs --dev');
    expect(docker).toContain('/app/apps/web/server.mjs ./apps/web/server.mjs');
    expect(docker).toContain('/app/apps/web/server ./apps/web/server');
  });
});
