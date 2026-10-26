import { createServer } from 'node:http';

/** This process is the public ingress, not a proxy-trusting application server. */
function sanitizeForwardingHeaders(req) {
  req.headers['x-forwarded-for'] = req.socket.remoteAddress || '';
  req.headers['x-forwarded-proto'] = req.socket.encrypted ? 'https' : 'http';
  req.headers['x-forwarded-host'] = req.headers.host || '';
  req.headers['x-forwarded-port'] = String(req.socket.localPort || '');
  delete req.headers.forwarded;
  delete req.headers['x-real-ip'];
}

export function createShutdown(server, closeApp) {
  const sockets = new Set();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  return async () => {
    const stopped = new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    // Start Next cleanup without waiting for HTTP close; upgrades otherwise
    // deadlock that callback. closeAllConnections alone excludes upgrades.
    const cleaned = Promise.resolve().then(closeApp);
    server.closeAllConnections();
    for (const socket of sockets) socket.destroy();
    const results = await Promise.allSettled([stopped, cleaned]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
  };
}

export function createIngressServer(handleRequest) {
  const server = createServer(async (req, res) => {
    sanitizeForwardingHeaders(req);
    try {
      // Leave URL, method, Origin, cookies and the unread body stream to Next.
      await handleRequest(req, res);
    } catch (error) {
      console.error('Next request failed', error);
      if (!res.headersSent) res.writeHead(500);
      res.end('Internal Server Error');
    }
  });
  // Next's custom server lazily attaches its own HMR upgrade handler after an
  // HTTP request. Run first without handling/consuming the socket or head bytes.
  server.prependListener('upgrade', (req, socket) => {
    sanitizeForwardingHeaders(req);
    if (server.listenerCount('upgrade') === 1) socket.destroy();
  });
  return server;
}
