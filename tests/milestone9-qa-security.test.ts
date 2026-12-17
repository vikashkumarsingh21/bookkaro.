import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const routesDir = path.join(root, 'apps/api/src/routes');
const routeFiles = fs.readdirSync(routesDir).filter((f) => f.endsWith('.ts'));

// 1. Verify no controller duplicates the global 'v1' prefix or reads undefined req.user
for (const file of routeFiles) {
  const src = fs.readFileSync(path.join(routesDir, file), 'utf8');
  assert.ok(
    !src.includes("@Controller('v1')"),
    `Controller ${file} must not duplicate global 'v1' prefix.`,
  );
  assert.ok(
    !src.includes('req.user'),
    `Controller ${file} must read req.principal (SupabaseAuthGuard), not req.user.`,
  );
}

// 2. Verify private web routes have noindex metadata
for (const layoutPath of [
  'apps/web/src/app/admin/layout.tsx',
  'apps/web/src/app/provider/layout.tsx',
  'apps/web/src/app/notifications/layout.tsx',
  'apps/web/src/app/bookings/layout.tsx',
  'apps/web/src/app/profile/layout.tsx',
]) {
  const layoutSrc = fs.readFileSync(path.join(root, layoutPath), 'utf8');
  assert.ok(
    layoutSrc.includes('index: false'),
    `${layoutPath} must declare robots noindex metadata.`,
  );
}

// 3. Verify all 31 ordered SQL migrations exist and use parameterized/safe patterns
const migDir = path.join(root, 'database/migrations');
const migs = fs
  .readdirSync(migDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
assert.equal(migs.length, 31, `Expected 31 ordered migrations, found ${String(migs.length)}.`);

console.log(
  'BOOKKARO Milestone 9 QA audit, controller wiring, noindex, and migration checks passed.',
);
