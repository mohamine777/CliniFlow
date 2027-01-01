import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const sql=readFileSync(new URL('../../packages/db/migrations/0002_rls.sql',import.meta.url),'utf8');
test('SEC-03: 0002 does not contain a hardcoded password literal for database roles',()=>{
  const found=/\b(?:CREATE|ALTER)\s+ROLE\b[^;]*\bPASSWORD\s+(?:E)?'[^']*'/i.test(sql);
  assert.equal(found,false,'A literal role password exists in 0002_rls.sql (value deliberately not printed)');
});
