import { createApplication } from './application.js';
import { loadApiConfig } from './config.js';
import { logStructured } from './observability/logger.js';

async function main() {
  const config = loadApiConfig();
  const app = await createApplication();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logStructured('info', 'api.shutdown.start', { signal });
    try {
      await app.close();
      logStructured('info', 'api.shutdown.complete', { signal });
      process.exit(0);
    } catch (error) {
      logStructured('error', 'api.shutdown.error', {
        signal,
        message: error instanceof Error ? error.message : 'Shutdown failed',
      });
      process.exit(1);
    }
  };

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });

  await app.listen(config.port);
  logStructured('info', 'api.started', {
    port: config.port,
    env: config.appEnv,
    nodeEnv: config.nodeEnv,
  });
}

main().catch((error: unknown) => {
  logStructured('error', 'api.boot.failed', {
    message: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
