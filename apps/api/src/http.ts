import type { RequestListener } from 'node:http';
import inject from 'light-my-request';
import { createApplication } from './application.js';

let handler: Promise<RequestListener> | undefined;
export function domainHandler() {
  return (handler ??= createApplication()
    .then(async (app) => {
      await app.init();
      return app.getHttpAdapter().getInstance() as RequestListener;
    })
    .catch((error) => {
      handler = undefined;
      throw error;
    }));
}

export async function dispatchDomain(options: inject.InjectOptions) {
  return inject(await domainHandler(), options);
}

export async function readDomain(path: string, token?: string) {
  return dispatchDomain({
    method: 'GET',
    url: '/v1' + path,
    headers: token ? { authorization: 'Bearer ' + token } : {},
  });
}
