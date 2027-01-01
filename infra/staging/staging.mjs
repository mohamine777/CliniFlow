// Run on the Windows/Linux Docker host. No cloud calls, no real mail, no destructive command.
import { spawnSync } from 'node:child_process';
import { randomBytes, X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';
import tls from 'node:tls';

const here = path.dirname(fileURLToPath(import.meta.url));
const local = path.join(here, '.local');
const envFile = path.join(local, '.env.staging');
const cert = path.join(local, 'tls', 'fullchain.pem');
const key = path.join(local, 'tls', 'privkey.pem');
const envKeys = ['POSTGRES_PASSWORD', 'APP_DB_PASSWORD', 'CSRF_SECRET', 'OTP_SECRET', 'STAGING_MAIL_PLACEHOLDER'];
const base = 'https://localhost:3443';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function invoke(command, args, options = {}) {
  return spawnSync(command, args, { cwd: here, encoding: 'utf8', windowsHide: true, ...options });
}
function ok(result, message) {
  if (result.error || result.status !== 0) throw Error(message);
  return result.stdout;
}
function dockerCheck() {
  ok(invoke('docker', ['--version']), 'Docker Desktop is not installed or docker is not in PATH.');
  const contextHost = ok(invoke('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']), 'Select a local Docker Desktop context.').trim();
  const host = process.env.DOCKER_CONTEXT ? contextHost : (process.env.DOCKER_HOST || contextHost);
  if (!(host.startsWith('npipe:////./pipe/') || host.startsWith('unix:///'))) throw Error('Refusing a remote Docker context. Select the local Docker Desktop Linux engine.');
  const version = ok(invoke('docker', ['info', '--format', '{{.ServerVersion}} {{.OSType}}']), 'Start Docker Desktop (Linux containers) and wait until it is running.').trim();
  const [v, os] = version.split(/\s+/);
  if (os !== 'linux' || Number(v.split('.')[0]) < 28 || !/^\d+\./.test(v)) throw Error('Use an updated Docker Engine (28 or newer) in Linux container mode.');
  ok(invoke('docker', ['compose', 'version']), 'Docker Compose v2 is required.');
}
function cleanEnv() {
  // Prevent shell overrides from injecting development/production credentials or changing project name.
  const copy = { ...process.env };
  for (const name of Object.keys(copy)) {
    if (envKeys.includes(name.toUpperCase()) || name.toUpperCase().startsWith('COMPOSE_')) delete copy[name];
  }
  return copy;
}
function compose(args, capture = false) {
  const result = invoke('docker', ['compose', '--project-name', 'cliniflow-staging', '--env-file', envFile, '-f', path.join(here, 'compose.yml'), ...args],
    { env: cleanEnv(), stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  return ok(result, 'Docker Compose command failed. Use the status command and inspect Docker Desktop.');
}
function opensslPath() {
  const candidates = ['openssl'];
  if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
    candidates.push(path.join(programFiles, 'Git', 'usr', 'bin', 'openssl.exe'));
  }
  return candidates.find(exe => invoke(exe, ['version']).status === 0);
}
function validateSecrets() {
  const lines = readFileSync(envFile, 'utf8').trim().split(/\r?\n/);
  const values = new Map(lines.map(line => {
    const match = /^([A-Z_]+)=([a-f0-9]+)$/.exec(line);
    if (!match) throw Error('Invalid local staging settings. Do not paste production secrets.');
    return [match[1], match[2]];
  }));
  if (lines.length !== 5 || values.size !== 5 || envKeys.some(k => !values.has(k)) ||
      envKeys.some(k => values.get(k).length !== (k === 'STAGING_MAIL_PLACEHOLDER' ? 16 : 64)) ||
      new Set(values.values()).size !== 5) throw Error('Staging secrets failed validation.');
}
function init() {
  mkdirSync(path.dirname(cert), { recursive: true, mode: 0o700 });
  if (!existsSync(envFile)) {
    writeFileSync(envFile, envKeys.map(k => k + '=' + randomBytes(k === 'STAGING_MAIL_PLACEHOLDER' ? 8 : 32).toString('hex')).join('\n') + '\n',
      { flag: 'wx', mode: 0o600 });
  }
  validateSecrets();
  if (existsSync(cert) !== existsSync(key)) throw Error('Incomplete staging certificate pair. Stop and inspect the local staging TLS folder.');
  if (!existsSync(cert)) {
    const exe = opensslPath();
    if (!exe) throw Error('OpenSSL not found. Install Git for Windows (includes OpenSSL) or use an approved OpenSSL installation, then rerun.');
    ok(invoke(exe, ['req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes', '-days', '30',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-addext', 'basicConstraints=critical,CA:FALSE', '-keyout', key, '-out', cert]),
      'Unable to create the private local TLS certificate.');
    if (process.platform !== 'win32') { chmodSync(key, 0o600); chmodSync(envFile, 0o600); }
  }
  const x509 = new X509Certificate(readFileSync(cert));
  if (!x509.checkHost('localhost') || Date.parse(x509.validTo) <= Date.now())
    throw Error('Local TLS certificate is invalid or expired. Do not disable TLS verification.');
  writeFileSync(path.join(local, 'localhost.cer'), x509.raw);
  console.log('Private staging secrets and localhost TLS certificate are ready.');
  console.log('Local certificate SHA-256 fingerprint: ' + x509.fingerprint256);
}
function validateCompose() {
  const config = JSON.parse(compose(['config', '--format', 'json'], true));
  if (config.name !== 'cliniflow-staging' || !config.networks.ingress.internal || !config.networks.data.internal)
    throw Error('Staging network isolation is not configured.');
  for (const [name, service] of Object.entries(config.services)) {
    const ports = service.ports ?? [];
    if (name === 'gateway') {
      if (ports.length !== 1 || ports[0].host_ip !== '127.0.0.1' || String(ports[0].published) !== '3443' || ports[0].target !== 443)
        throw Error('Refusing staging: HTTPS must bind to loopback port 3443 only.');
    } else if (ports.length || service.network_mode === 'host') throw Error('Unexpected exposed service: ' + name);
    if (name !== 'gateway' && Object.keys(service.networks ?? {}).some(n => !['data','ingress'].includes(n)))
      throw Error('Refusing external network access for ' + name);
  }
  if (config.services.db.environment.POSTGRES_DB !== 'cliniflow_staging' ||
      config.services.api.environment.WEB_ORIGIN !== base ||
      config.services.api.environment.REMINDERS_ENABLED !== 'false' ||
      config.services.api.environment.GMAIL_USER !== 'synthetic@example.test')
    throw Error('Staging configuration does not match isolation requirements.');
  console.log('Compose configuration: loopback-only HTTPS, private application/database networks, synthetic mail.');
}
function request(route, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get({ hostname: '127.0.0.1', port: 3443, path: route, servername: 'localhost',
      ca: readFileSync(cert), rejectUnauthorized: true,
      checkServerIdentity: (_, certificate) => tls.checkServerIdentity('localhost', certificate),
      headers: { Host: 'localhost:3443', ...headers }, timeout: 5000
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', x => { if (body.length < 1_000_000) body += x; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('timeout', () => req.destroy(Error('HTTPS probe timed out')));
    req.on('error', reject);
  });
}
async function smoke(wait = false) {
  const maxAttempts = wait ? 60 : 1;
  let available = false;
  for (let i = 0; i < maxAttempts; i++) {
    try { const r = await request('/api/v1/health/ready'); if (r.status === 200 && JSON.parse(r.body).status === 'ok') { available = true; break; } }
    catch { /* no service responses or secrets printed */ }
    if (i < maxAttempts - 1) await sleep(3000);
  }
  if (!available) throw Error('HTTPS readiness failed. Run the status command; check the migration, API and gateway containers.');
  for (const route of ['/api/v1/health/live','/api/v1/health/ready','/ar','/fr','/en']) {
    const r = await request(route);
    if (r.status !== 200 || (route.startsWith('/api') ? !r.headers['cache-control']?.includes('no-store') : !r.body.includes('CliniFlow')))
      throw Error('Smoke check failed: ' + route);
    console.log('PASS 200 ' + route);
  }
  const invalid = await request('/api/v1/health/ready', { Host:'wrong.example.test' });
  if (invalid.status !== 421) throw Error('Unexpected response to forged Host header.');
  console.log('PASS invalid host rejected (421)');
  console.log('Private staging URL: ' + base + '/ar');
  console.log('TLS smoke uses the exact locally generated certificate; browser trust is separate.');
}

const command = process.argv[2] ?? 'help';
try {
  switch (command) {
    case 'help':
      console.log('node infra/staging/staging.mjs prepare | start | status | smoke | stop | otp <email@example.test> | provision <email@example.test>');
      break;
    case 'prepare':
      init(); break;
    case 'start':
      dockerCheck(); init(); validateCompose(); compose(['up', '-d', '--build']); await smoke(true); break;
    case 'status':
      dockerCheck(); validateSecrets(); compose(['ps', '-a']); break;
    case 'smoke':
      dockerCheck(); validateSecrets(); validateCompose(); await smoke(); break;
    case 'stop':
      dockerCheck(); validateSecrets(); compose(['stop']); console.log('Staging stopped. Its database volume is preserved.'); break;
    case 'otp': {
      dockerCheck(); validateSecrets();
      const email = (process.argv[3] ?? '').toLowerCase();
      if (!/^[a-z0-9._+-]+@example\.test$/.test(email)) throw Error('Use only a synthetic @example.test address.');
      // OTP stays in the user's own terminal: never share or paste it into chat.
      compose(['exec','-T','api','node','-e',
        'const fs=require("node:fs");const f=process.env.STAGING_MAIL_FILE;const email=process.argv[1];const a=fs.existsSync(f)?fs.readFileSync(f,"utf8").trim().split("\\n").filter(Boolean).map(JSON.parse):[];const m=a.reverse().find(x=>x.to===email&&Date.now()-x.at<300000);if(!m){console.error("No recent synthetic code. Request a new one.");process.exit(1)}console.log("Synthetic OTP (local only):",m.code);', email]);
      break;
    }
    case 'provision': {
      dockerCheck(); validateSecrets();
      const email = (process.argv[3] ?? '').toLowerCase();
      if (!/^[a-z0-9._+-]+@example\.test$/.test(email)) throw Error('Use only a registered synthetic @example.test administrator address.');
      const clinic = {slug:'staging-clinic',name:'Clinique Staging',wilaya:'Tissemsilt',commune:'Tissemsilt',
        address:'Synthetic test location',adminEmail:email,roomCode:'S01',roomLabel:'Salle 01',publish:true,confirm:'APPROVE_NEW_CLINIC'};
      const file = path.join(local,'clinic.json');
      if (existsSync(file)) {
        if (readFileSync(file,'utf8') !== JSON.stringify(clinic,null,2)) throw Error('Existing staging clinic file differs; do not overwrite.');
      } else writeFileSync(file,JSON.stringify(clinic,null,2),{mode:0o644,flag:'wx'});
      compose(['--profile','ops','run','--rm','provision']);
      break;
    }
    default: throw Error('Unknown command; run help.');
  }
} catch (err) {
  console.error('Staging:', err instanceof Error ? err.message : 'Operation failed');
  process.exitCode = 1;
}
