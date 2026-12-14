import { createApplication } from './application.js';
import { loadApiConfig } from './config.js';

async function main() {
  const app = await createApplication();
  await app.listen(loadApiConfig().port);
}
main().catch((error: unknown) => {
  console.error('Failed to start @bookkaro/api:', error);
  process.exitCode = 1;
});
