import { fileURLToPath } from 'node:url';
import { createIngressServer, createShutdown } from './server/ingress.mjs';

const dev = process.argv.includes('--dev');
// Set before preparing Next: npm start is production even without NODE_ENV.
process.env.NODE_ENV = dev ? 'development' : 'production';
const port = Number(process.env.PORT || 3000);
const hostname = process.env.WEB_HOST || '0.0.0.0';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer from 1 to 65535');
}

const { default: next } = await import('next');
let handleRequest;
const server = createIngressServer((req, res) => handleRequest(req, res));
const app = next({
  dev,
  hostname,
  port,
  httpServer: server,
  dir: fileURLToPath(new URL('.', import.meta.url)),
});
const stop = createShutdown(server, () => app.close());
await app.prepare();
handleRequest = app.getRequestHandler();
server.listen(port, hostname, () => {
  console.log(
    `Open Courses ${dev ? 'development' : 'production'} listening on ${hostname}:${port}`,
  );
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  try {
    await stop();
  } catch (error) {
    console.error('Open Courses shutdown failed', error);
    process.exitCode = 1;
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
