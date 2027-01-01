import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALGERIA_WILAYAS,
  NEW_WILAYAS,
  OPERATIONAL_WILAYAS,
  createBookingSchema,
  findWilaya,
  getWilayaLabel,
  loginSchema,
  normalizeContact, otpRequestSchema, passwordResetSchema,
  registerPatientSchema,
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
    loginSchema.safeParse({
      identifier: 'patientOne',
      password: 'secret-value',
    }).success,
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

test('ALGERIA_WILAYAS includes all 69 official wilayas with trilingual labels', () => {
  assert.equal(ALGERIA_WILAYAS.length, 69);
  const codes = new Set(ALGERIA_WILAYAS.map((w) => w.code));
  const values = new Set(ALGERIA_WILAYAS.map((w) => w.value));
  assert.equal(codes.size, 69);
  assert.equal(values.size, 69);
  for (let i = 1; i <= 69; i++) {
    const code = String(i).padStart(2, '0');
    const found = ALGERIA_WILAYAS.find((w) => w.code === code);
    assert.ok(found, `Missing wilaya code ${code}`);
    assert.ok(
      found.ar.length > 0 && found.fr.length > 0 && found.en.length > 0,
    );
  }
  assert.equal(findWilaya('38')?.value, 'Tissemsilt');
  assert.equal(findWilaya('تيسمسيلت')?.value, 'Tissemsilt');
  assert.equal(findWilaya('Algiers')?.value, 'Alger');
  assert.equal(findWilaya('69')?.value, 'El Abiodh Sidi Cheikh');
  assert.equal(getWilayaLabel('Tissemsilt', 'ar'), '38 · تيسمسيلت');
  assert.equal(getWilayaLabel('Oran', 'fr'), '31 · Oran');
  assert.equal(OPERATIONAL_WILAYAS.length, 58);
  assert.equal(NEW_WILAYAS.length, 11);
  assert.equal(findWilaya('59')?.status, 'new');
  assert.equal(findWilaya('59')?.parentCode, '03');
  assert.equal(findWilaya('38')?.status, 'operational');
  assert.equal(
    registerPatientSchema.safeParse({
      displayName: 'Demo Patient',
      contact: 'patient@example.test',
      code: '012345', phone: '0612345678',
      password: 'SafePassword123',
      preferredWilaya: '38',
    }).success,
    true,
  );
  assert.equal(
    registerPatientSchema.safeParse({
      displayName: 'Demo Patient',
      contact: 'patient@example.test',
      code: '012345', phone: '0612345678',
      password: 'SafePassword123',
      preferredWilaya: 'Atlantis',
    }).success,
    false,
  );
});

test('OTP contacts use canonical email and Algerian mobile formats', () => {
  assert.equal(normalizeContact(' User@Example.org '), 'user@example.org');
  for (const mobile of ['٠٦١٢٣٤٥٦٧٨', '06 12 34 56 78', '00213612345678', '+213612345678']) {
    assert.equal(normalizeContact(mobile), '+213612345678');
  }
  assert.equal(normalizeContact('username'), null);
  assert.equal(normalizeContact('0231234567'), null);
  assert.equal(registerPatientSchema.safeParse({
    displayName: 'Test Patient', contact: 'user@example.org', password: 'SafePassword123', locale: 'fr',
  }).success, false);
});

test('OTP and password reset are email-only in every locale', () => {
  for (const locale of SUPPORTED_LOCALES) {
    for (const purpose of ['register', 'reset']) {
      assert.equal(otpRequestSchema.safeParse({contact:'0612345678',locale,purpose}).success,false);
      assert.equal(otpRequestSchema.safeParse({contact:'user@example.test',locale,purpose}).success,true);
    }
  }
  assert.equal(passwordResetSchema.safeParse({contact:'0612345678',code:'123456',password:'example123'}).success,false);
});
