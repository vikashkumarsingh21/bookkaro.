import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_PLANNING_CITY,
  DEFAULT_TIMEZONE,
  calculateHotelNights,
  formatInrFromPaise,
} from '../packages/contracts/dist/index.js';
import { loadApiConfig } from '../apps/api/dist/config.js';
import { getWorkerStatus, loadWorkerConfig } from '../apps/worker/dist/config.js';

// 1. Contract & money/date helpers
assert.equal(DEFAULT_PLANNING_CITY, 'Patna, Bihar');
assert.equal(DEFAULT_TIMEZONE, 'Asia/Kolkata');
assert.equal(formatInrFromPaise(240000), 'INR 2,400');
assert.equal(formatInrFromPaise(49950), 'INR 499.50');
assert.throws(() => formatInrFromPaise(-100), RangeError);
assert.throws(() => formatInrFromPaise(12.5), RangeError);
assert.equal(calculateHotelNights('2026-12-18', '2026-12-20'), 2);
assert.equal(calculateHotelNights('2026-12-20', '2026-12-18'), 0);

// 2. API config validation
const apiConfig = loadApiConfig({ API_PORT: '4000', APP_ENV: 'test' });
assert.equal(apiConfig.port, 4000);
assert.equal(apiConfig.databaseConfigured, false);
assert.throws(() => loadApiConfig({ API_PORT: '99999' }), /Invalid API_PORT/);

// 3. Worker config & honest status check
const workerConfig = loadWorkerConfig({ WORKER_POLL_INTERVAL_MS: '5000', APP_ENV: 'test' });
const workerStatus = getWorkerStatus(workerConfig);
assert.equal(workerStatus.capabilities.bookingEngineOperational, false);
assert.equal(workerStatus.capabilities.outboxWorkerOperational, false);

// 4. Local image assets exist for all 3 launch categories
const requiredImages = [
  'apps/web/public/images/hero-patna-craft.jpg',
  'apps/web/public/images/hotel-room.jpg',
  'apps/web/public/images/hotel-lobby.jpg',
  'apps/web/public/images/restaurant-dining.jpg',
  'apps/web/public/images/restaurant-lounge.jpg',
  'apps/web/public/images/salon-haircut.jpg',
  'apps/web/public/images/spa-wellness.jpg',
];
for (const relPath of requiredImages) {
  assert.ok(existsSync(resolve(process.cwd(), relPath)), `Missing local image asset: ${relPath}`);
}

console.log('BOOKKARO Milestone 1 smoke checks passed.');
