import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import pg from 'pg';
import { SignJWT } from 'jose';
import { claimAndProcessOutboxBatch } from '../apps/worker/dist/outbox-processor.js';
import { deliverBookingInbox } from '../apps/worker/dist/inbox.js';

// This suite creates published providers and processes their outbox in a disposable database.
if (!process.env.TEST_DATABASE_URL)
  throw Error('Set TEST_DATABASE_URL to a dedicated migrated test database.');
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const { port } = listener.address();
await new Promise((resolve) => listener.close(resolve));
const issuer = 'https://bookkaro-test.invalid/auth/v1';
const secret = randomBytes(32).toString('hex');
const api = spawn(
  process.execPath,
  ['../../node_modules/next/dist/bin/next', 'start', '-p', String(port)],
  {
    cwd: 'apps/web',
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      SUPABASE_URL: 'https://bookkaro-test.invalid',
      SUPABASE_JWT_ISSUER: issuer,
      SUPABASE_JWT_SECRET: secret,
    },
  },
);
const base = 'http://127.0.0.1:' + port + '/v1';
async function request(path, token, body, key) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (key) headers['idempotency-key'] = key;
  if (body) headers['content-type'] = 'application/json';
  const res = await fetch(base + path, {
    headers,
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}
async function token(
  user,
  aal = 'aal1',
  contact = { phone: '+919000000001', phone_confirmed_at: new Date().toISOString() },
) {
  return new SignJWT({
    aal,
    ...contact,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(secret));
}
const owner = randomUUID(),
  customer = randomUUID(),
  plan = randomUUID();
const [ownerToken, customerToken] = await Promise.all([token(owner), token(customer)]);
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (api.exitCode !== null) throw Error('API exited before readiness');
    try {
      ready = (await request('/health/ready')).status === 200;
    } catch {}
    if (ready) break;
    await delay(250);
  }
  assert.ok(ready, 'API readiness');
  assert.equal((await request('/bookings')).status, 401);
  const emailOnly = await token(randomUUID(), 'aal1', { email: 'test@example.invalid', phone: '' });
  assert.equal((await request('/me', emailOnly)).status, 200);
  const needsContact = await request('/bookings', emailOnly, {}, randomUUID());
  assert.equal(needsContact.data.code, 'PHONE_VERIFICATION_REQUIRED');
  await pool.query('INSERT INTO bookkaro.profiles(id) VALUES ($1),($2)', [owner, customer]);
  await pool.query(
    "INSERT INTO bookkaro.commercial_plan_versions(id,plan_code,version,mode,status) VALUES($1,$2,1,'SUBSCRIPTION','PUBLISHED')",
    [plan, plan],
  );
  for (const category of ['HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT']) {
    const provider = randomUUID(),
      branch = randomUUID(),
      policy = randomUUID(),
      offer = randomUUID(),
      unit = randomUUID();
    await pool.query(
      `INSERT INTO bookkaro.providers(id,provider_ref,legal_name,display_name,primary_category,status,created_by)
      VALUES($1,$2,'QA','QA',$3,'PUBLISHED',$4)`,
      [provider, provider, category, owner],
    );
    await pool.query(
      `INSERT INTO bookkaro.branches(id,provider_id,branch_name,locality,address,status)
      VALUES($1,$2,'Branch','Patna','{}','ACTIVE')`,
      [branch, provider],
    );
    await pool.query('UPDATE bookkaro.branches SET response_policy=$2 WHERE id=$1', [
      branch,
      JSON.stringify({
        staffedResponseMinutes: 30,
        cutoffMinutesBeforeStart: 15,
        weeklyResponseWindows: Object.fromEntries(
          Array.from({ length: 7 }, (_, i) => [i, [{ startMinute: 0, endMinute: 1440 }]]),
        ),
      }),
    ]);
    await pool.query(
      "INSERT INTO bookkaro.provider_memberships(user_id,provider_id,role,created_by) VALUES($1,$2,'PROVIDER_OWNER',$1)",
      [owner, provider],
    );
    await pool.query(
      `INSERT INTO bookkaro.policy_versions(id,provider_id,category_code,version,terms_json,status)
      VALUES($1,$2,$3,1,'{"cancellationSummary":"QA cancellation","noShowSummary":"QA no show"}','PUBLISHED')`,
      [policy, provider, category],
    );
    await pool.query(
      `INSERT INTO bookkaro.provider_agreements(provider_id,plan_version_id,effective_range,accepted_at,status)
      VALUES($1,$2,tstzrange(now()-interval '1 hour',NULL),now(),'ACTIVE')`,
      [provider, plan],
    );
    const selection = { category, businessSlug: branch, destination: 'Patna' };
    if (category === 'HOTEL_STAY') {
      await pool.query(
        `INSERT INTO bookkaro.hotel_room_types(id,provider_id,branch_id,name,max_adults,policy_version_id)
        VALUES($1,$2,$3,'Room',2,$4)`,
        [offer, provider, branch, policy],
      );
      await pool.query(
        `INSERT INTO bookkaro.hotel_rate_plan_versions(provider_id,branch_id,room_type_id,version,nightly_rate_minor,status,date_overrides)
        VALUES($1,$2,$3,1,1000,'PUBLISHED',$4)`,
        [provider, branch, offer, JSON.stringify({ [day(4)]: 2000 })],
      );
      await pool.query(
        `INSERT INTO bookkaro.hotel_nightly_inventory(provider_id,branch_id,room_type_id,stay_date,total_units)
        VALUES($1,$2,$3,$4,1),($1,$2,$3,$5,1)`,
        [provider, branch, offer, day(3), day(4)],
      );
      Object.assign(selection, {
        roomTypeId: offer,
        checkInDate: day(3),
        checkOutDate: day(5),
        roomCount: 1,
        adults: 1,
        children: 0,
      });
    } else if (category === 'RESTAURANT_TABLE') {
      await pool.query(
        `INSERT INTO bookkaro.restaurant_tables(id,provider_id,branch_id,table_code,label,seating_capacity)
        VALUES($1,$2,$3,'T1','Table',2)`,
        [unit, provider, branch],
      );
      await pool.query(
        `INSERT INTO bookkaro.restaurant_session_rules(id,provider_id,branch_id,label,window_start,window_end,duration_minutes,turnover_minutes,min_party_size,max_party_size,reservation_charge_minor,policy_version_id)
        VALUES($1,$2,$3,'Lunch','12:00','15:00',60,15,1,2,3000,$4)`,
        [offer, provider, branch, policy],
      );
      await pool.query(
        `INSERT INTO bookkaro.restaurant_session_table_eligibility(session_rule_id,table_id,provider_id,branch_id) VALUES($1,$2,$3,$4)`,
        [offer, unit, provider, branch],
      );
      Object.assign(selection, {
        sessionId: offer,
        reservationDate: day(3),
        partySize: 2,
        seatingPreference: '',
      });
    } else {
      await pool.query(
        `INSERT INTO bookkaro.services(id,provider_id,branch_id,category_code,name,duration_minutes,buffer_before_minutes,buffer_after_minutes,price_minor,price_kind,policy_version_id)
        VALUES($1,$2,$3,'SALON_APPOINTMENT','Haircut',30,5,10,3000,'FIXED',$4)`,
        [offer, provider, branch, policy],
      );
      await pool.query(
        `INSERT INTO bookkaro.capacity_units(id,provider_id,branch_id,kind,label) VALUES($1,$2,$3,'STAFF','Staff')`,
        [unit, provider, branch],
      );
      await pool.query(
        `INSERT INTO bookkaro.service_unit_eligibility(service_id,capacity_unit_id,provider_id,branch_id) VALUES($1,$2,$3,$4)`,
        [offer, unit, provider, branch],
      );
      await pool.query(
        `INSERT INTO bookkaro.calendar_rules(provider_id,branch_id,capacity_unit_id,rule_kind,local_start,local_end)
        VALUES($1,$2,$3,'WEEKLY_SHIFT','09:00','18:00')`,
        [provider, branch, unit],
      );
      Object.assign(selection, {
        serviceId: offer,
        appointmentDate: day(3),
        appointmentTime: '13:00',
        staffPreference: '',
      });
    }
    const detail = await request('/providers/' + provider + '/branches/' + branch);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.offers[0].id, offer);
    const versions = {
      policyVersionId: policy,
      categoryFormVersion: 1,
      expectedTotalMinor: 3000,
      ratePlanVersionId: detail.data.offers[0].rate_id ?? undefined,
    };
    const body = {
      providerId: provider,
      branchId: branch,
      selection,
      reviewedVersions: versions,
      acknowledgedPolicyVersionId: policy,
    };
    const key = randomUUID();
    const [first, replay] = await Promise.all([
      request('/bookings', customerToken, body, key),
      request('/bookings', customerToken, body, key),
    ]);
    assert.equal(first.status, 201, JSON.stringify(first.data));
    assert.equal(replay.data.id, first.data.id);
    assert.equal(first.data.capacityReserved, false);
    const requests = [first];
    for (let i = 0; i < 9; i++) {
      requests.push(
        ...(await Promise.all(
          Array.from({ length: 11 }, () => request('/bookings', customerToken, body, randomUUID())),
        )),
      );
    }
    assert.ok(
      requests.every((r) => r.status === 201),
      '100 independent valid tentative requests',
    );
    const decide = (id, actor) =>
      request('/bookings/' + id + '/accept', actor, { expectedVersion: 1 }, randomUUID());
    assert.equal((await decide(first.data.id, customerToken)).status, 403);
    const outcomes = await Promise.all(requests.map((r) => decide(r.data.id, ownerToken)));
    assert.equal(
      outcomes.filter((r) => r.status === 201).length,
      1,
      JSON.stringify(outcomes.filter((r) => r.status !== 409).slice(0, 3)),
    );
    assert.equal(
      outcomes.filter((r) => r.status === 409 && r.data.code === 'INVENTORY_CONFLICT').length,
      99,
    );
    const confirmed = outcomes.find((r) => r.status === 201).data;
    assert.equal(confirmed.state, 'CONFIRMED');
    const history = await request('/bookings/' + confirmed.id, customerToken);
    assert.ok(history.data.history.some((e) => e.event_type === 'ACCEPTED'));
    if (category !== 'HOTEL_STAY') {
      const { rows } = await pool.query(
        'SELECT extract(epoch from upper(occupied_range)-lower(occupied_range))/60 AS minutes FROM bookkaro.resource_reservations WHERE booking_id=$1',
        [confirmed.id],
      );
      assert.equal(Number(rows[0].minutes), category === 'RESTAURANT_TABLE' ? 75 : 45);
    }
    const outsider = await token(randomUUID());
    assert.equal(
      (await request('/bookings/' + confirmed.id + '/amendments', outsider)).status,
      403,
    );
    if (category === 'HOTEL_STAY') {
      const jobPath = '/ops/exports';
      const definition = {
        reportKind: 'BOOKING_OPERATIONS',
        providerId: provider,
        branchId: branch,
        filters: { categoryCode: category },
      };
      const create = (actor, dto = definition) => request(jobPath, actor, dto);
      const get = (id, actor) => request(jobPath + '/' + id + '/download', actor);
      assert.equal((await create(customerToken)).status, 403);
      const manager = randomUUID(),
        managerToken = await token(manager);
      await pool.query('INSERT INTO bookkaro.profiles(id) VALUES($1)', [manager]);
      await pool.query(
        "INSERT INTO bookkaro.provider_memberships(user_id,provider_id,branch_id,role,created_by) VALUES($1,$2,$3,'BRANCH_MANAGER',$1)",
        [manager, provider, branch],
      );
      assert.equal(
        (await create(managerToken, { ...definition, branchId: randomUUID() })).status,
        403,
      );
      assert.equal(
        (await create(managerToken, { reportKind: 'FINANCE_SUMMARY', providerId: provider }))
          .status,
        403,
      );
      const job = await create(managerToken);
      assert.equal(job.status, 201, JSON.stringify(job.data));
      const snapshot = await get(job.data.id, managerToken);
      assert.equal(snapshot.status, 200, JSON.stringify(snapshot.data));
      assert.match(snapshot.data.csv, /"HOTEL_STAY","CONFIRMED",1(?:\r?\n|$)/);
      assert.match(snapshot.data.csv, /"HOTEL_STAY","REQUESTED",99(?:\r?\n|$)/);
      assert.equal((await get(job.data.id, ownerToken)).status, 403);
      await request(
        '/bookings/' + requests.find((row) => row.data.id !== confirmed.id).data.id + '/decline',
        ownerToken,
        { expectedVersion: 1, reason: 'Report snapshot check' },
        randomUUID(),
      ).then((row) => assert.equal(row.status, 201, JSON.stringify(row.data)));
      assert.equal((await get(job.data.id, managerToken)).data.csv, snapshot.data.csv);
      await pool.query(
        "UPDATE bookkaro.provider_memberships SET status='REVOKED' WHERE user_id=$1",
        [manager],
      );
      assert.equal((await get(job.data.id, managerToken)).status, 403);
      const ops = randomUUID();
      await pool.query('INSERT INTO bookkaro.profiles(id) VALUES($1)', [ops]);
      await pool.query(
        "INSERT INTO bookkaro.platform_roles(user_id,role,granted_reason) VALUES($1,'SUPER_ADMIN','QA')",
        [ops],
      );
      assert.equal((await create(await token(ops))).status, 403);
      const privileged = await token(ops, 'aal2');
      const metrics = await request('/ops/analytics/metrics?providerId=' + provider, privileged);
      assert.equal(metrics.status, 200, JSON.stringify(metrics.data));
      assert.equal(metrics.data.totalRequests, 100);
      assert.equal(metrics.data.searchToRequestConversion.status, 'UNAVAILABLE');
      for (const reportKind of ['FINANCE_SUMMARY', 'CRM_LEADS', 'AUDIT_LOG']) {
        const report = await create(privileged, {
          reportKind,
          filters: { fromUtc: '2020-01-01T00:00:00Z' },
        });
        assert.equal(report.status, 201, JSON.stringify(report.data));
        assert.equal((await get(report.data.id, privileged)).status, 200);
      }
      await pool.query('UPDATE bookkaro.export_jobs SET expires_at=now() WHERE id=$1', [
        job.data.id,
      ]);
      assert.equal((await get(job.data.id, privileged)).status, 410);
      console.log(
        'Reports: scoped counts, immutable CSV, report kinds, MFA, revocation and expiry passed',
      );
    }
    const pending = requests.filter((row) => row.data.id !== confirmed.id)[1].data;
    const cancelPath = '/bookings/' + pending.id + '/cancel';
    const cancelKey = randomUUID(),
      cancellation = { expectedVersion: 1, reason: 'Customer withdrew the request' };
    assert.equal((await request(cancelPath, outsider, cancellation, randomUUID())).status, 403);
    const cancelled = await request(cancelPath, customerToken, cancellation, cancelKey);
    assert.equal(cancelled.status, 201, JSON.stringify(cancelled.data));
    assert.equal(cancelled.data.state, 'CANCELLED');
    assert.equal(
      (await request(cancelPath, customerToken, cancellation, cancelKey)).data.version,
      cancelled.data.version,
    );
    const rebook = { ...selection };
    if (category === 'HOTEL_STAY') {
      rebook.checkInDate = day(5);
      rebook.checkOutDate = day(7);
    } else if (category === 'RESTAURANT_TABLE') rebook.reservationDate = day(4);
    else rebook.appointmentTime = '15:00';
    const cmd = '/bookings/' + confirmed.id;
    const proposal = await request(
      cmd + '/amendments',
      customerToken,
      { baseBookingVersion: 2, proposedSelection: rebook, reason: 'QA date change' },
      randomUUID(),
    );
    assert.equal(proposal.status, 201, JSON.stringify(proposal.data));
    const approved = await request(
      cmd + '/amendments/' + proposal.data.amendmentId + '/approve',
      ownerToken,
      { expectedAmendmentVersion: 1, quoteHash: proposal.data.quoteHash },
      randomUUID(),
    );
    assert.equal(approved.status, 201, JSON.stringify(approved.data));
    if (category === 'SALON_APPOINTMENT') {
      const closure = await pool.query(
        `INSERT INTO bookkaro.calendar_rules(provider_id,branch_id,capacity_unit_id,rule_kind,exception_date,local_start,local_end)
        VALUES($1,$2,$3,'BREAK',$4,'15:20','15:45') RETURNING id`,
        [provider, branch, unit, day(3)],
      );
      const blocked = await request(
        cmd + '/reschedule',
        ownerToken,
        { expectedVersion: 2, amendmentId: proposal.data.amendmentId },
        randomUUID(),
      );
      assert.equal(blocked.status, 409);
      assert.equal((await request(cmd, customerToken)).data.booking.version, 2);
      await pool.query('DELETE FROM bookkaro.calendar_rules WHERE id=$1', [closure.rows[0].id]);
    }
    const applied = await request(
      cmd + '/reschedule',
      ownerToken,
      { expectedVersion: 2, amendmentId: proposal.data.amendmentId },
      randomUUID(),
    );
    const after = (await request(cmd, customerToken)).data.booking;
    if (category === 'HOTEL_STAY') {
      assert.equal(applied.status, 409);
      assert.equal(after.version, 2);
      assert.equal(after.startsAtUtc, history.data.booking.startsAtUtc);
      assert.equal(
        (
          await pool.query(
            'SELECT COUNT(*)::int n FROM bookkaro.hotel_nightly_allocations WHERE booking_id=$1 AND released_at IS NULL',
            [confirmed.id],
          )
        ).rows[0].n,
        2,
      );
    } else {
      assert.equal(applied.status, 201, JSON.stringify(applied.data));
      assert.equal(after.version, 3);
      assert.notEqual(after.startsAtUtc, history.data.booking.startsAtUtc);
    }
    console.log(category + ' request, replay, scoped decision and allocation passed');
  }
  while (
    (await claimAndProcessOutboxBatch(pool, 'qa-inbox', 'BOOKING_INBOX', deliverBookingInbox, 500))
      .claimed > 0
  ) {
    /* Drain committed batches. */
  }
  const inbox = await request('/notifications', customerToken);
  assert.equal(inbox.status, 200);
  assert.ok(inbox.data.notifications.length >= 9);
  const message = inbox.data.notifications[0].id;
  const mark = '/notifications/' + message + '/read';
  assert.equal((await request(mark, ownerToken, {})).status, 404);
  const read = await request(mark, customerToken, {});
  assert.equal(read.status, 201);
  assert.equal(
    (await request(mark, customerToken, {})).data.notification.read_at,
    read.data.notification.read_at,
  );
} finally {
  api.kill();
  await pool.end();
}
