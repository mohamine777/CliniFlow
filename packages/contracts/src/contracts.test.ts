import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBookingSchema,
  loginSchema,
  TRANSLATIONS,
  SUPPORTED_LOCALES,
  t,
  formatDzd,
} from './index.js';

test('createBookingSchema rejects unrecognized fields (e.g., userId)', () => {
  const result = createBookingSchema.safeParse({
    slotId: 'slot-1',
    serviceId: 'svc-1',
    userId: 'attacker-id',
  });
  assert.equal(result.success, false);
});

test('loginSchema accepts valid credentials and rejects extra keys', () => {
  assert.equal(
    loginSchema.safeParse({ identifier: 'patientOne', password: 'secret-value' })
      .success,
    true,
  );
  assert.equal(
    loginSchema.safeParse({
      identifier: 'patientOne',
      password: 'secret-value',
      role: 'admin',
    }).success,
    false,
  );
});

test('all locales share identical translation keys and interpolate properly', () => {
  const baseKeys = Object.keys(TRANSLATIONS.en).sort();
  for (const loc of SUPPORTED_LOCALES) {
    assert.deepEqual(Object.keys(TRANSLATIONS[loc]).sort(), baseKeys);
  }
  assert.equal(
    t('ar', 'call', { number: 'C-024', room: '04' }),
    'التذكرة C-024، الغرفة 04',
  );
  assert.equal(
    t('fr', 'call', { number: 'C-024', room: '04' }),
    'Ticket C-024, salle 04',
  );
  assert.equal(
    t('en', 'call', { number: 'C-024', room: '04' }),
    'Ticket C-024, room 04',
  );
});

test('formatDzd formats centimes cleanly', () => {
  assert.match(formatDzd(250000, 'en'), /2,500 DZD/);
  assert.match(formatDzd(250000, 'ar'), /دج/);
});
