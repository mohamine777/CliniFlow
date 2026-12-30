import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, createClock } from '@cliniflow/db';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hash = hashPassword('SyntheticTestPass!1');
  assert.equal(verifyPassword('SyntheticTestPass!1', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('clock adapter honors TEST_CLOCK_ISO in test mode and ignores it in production', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevClock = process.env.TEST_CLOCK_ISO;
  try {
    process.env.NODE_ENV = 'test';
    process.env.TEST_CLOCK_ISO = '2027-01-04T09:00:00+01:00';
    const testClock = createClock();
    assert.equal(testClock.now().toISOString(), '2027-01-04T08:00:00.000Z');

    process.env.NODE_ENV = 'production';
    const prodClock = createClock();
    assert.notEqual(
      prodClock.now().toISOString(),
      '2027-01-04T08:00:00.000Z',
    );
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.TEST_CLOCK_ISO = prevClock;
  }
});
