"""Static production configuration checks; do not mistake these for a Docker deployment."""
from pathlib import Path
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import yaml

root=Path(__file__).resolve().parents[2]
prod=root/'infra/production'
compose=yaml.safe_load((prod/'compose.yml').read_text())
services=compose['services']
assert set(services)=={'db','migrate','api','web','gateway','provision'}
assert all('ports' not in services[n] for n in ('db','migrate','api','web','provision'))
assert services['gateway']['ports']==['80:80','443:443']
assert compose['networks']['data']['internal'] is True
assert compose['networks']['ingress']['internal'] is True
assert services['api']['environment']['TRUSTED_PROXY_IP']==services['gateway']['networks']['ingress']['ipv4_address']
assert 'DATABASE_MIGRATION_URL' not in services['api']['environment']
assert 'POSTGRES_PASSWORD' not in services['api']['environment']
assert all('SEED' not in n and 'TEST' not in n for n in services['api']['environment'])
assert services['api']['environment']['SESSION_COOKIE_NAME']=='__Host-cliniflow_session'
assert services['api']['depends_on']['migrate']['condition']=='service_completed_successfully'
assert services['db']['volumes']==['pgdata:/var/lib/postgresql']
conf=(prod/'nginx.conf.template').read_text()
assert 'proxy_set_header X-Forwarded-For $remote_addr;' in conf
assert '$proxy_add_x_forwarded_for' not in conf
assert 'access_log off;' in conf and 'proxy_cache off;' in conf and 'private, no-store' in conf
assert 'ssl_protocols TLSv1.2 TLSv1.3;' in conf
assert 'USER node' in (prod/'Dockerfile').read_text()
assert 'npm ci --ignore-scripts' in (prod/'Dockerfile').read_text()
print('PROD-11 Compose YAML topology, private DB/API/web, separate credentials, trusted IP and TLS/cache config: static PASS')
for name in ('backup.sh','restore-drill.sh'):
    script=(prod/name).read_text()
    assert 'set -euo pipefail' in script
    if shutil.which('bash'):
        subprocess.run(['bash','-n',str(prod/name)],check=True)
        print(name+': shell syntax PASS')
    else:
        print(name+': shell syntax NOT RUN (bash unavailable)')
backup=(prod/'backup.sh').read_text()
restore=(prod/'restore-drill.sh').read_text()
assert 'pg_dump' in backup and 'age -r' in backup
assert 'pg_restore --no-password --exit-on-error --single-transaction' in restore
assert '--network none' in restore and 'docker rm -fv' in restore
assert 'DATABASE_MIGRATION_URL' not in restore and '--clean' not in restore
print('PROD-12 encryption/restore isolation script checks: static PASS (actual Docker/age/pg_dump restore not executed)')
with tempfile.TemporaryDirectory(prefix='cf-env-') as folder:
    envfile=Path(folder)/'production.env'
    data={k:secrets.token_hex(32) for k in ('POSTGRES_PASSWORD','APP_DB_PASSWORD','CSRF_SECRET','OTP_SECRET')}
    data.update(CLINIFLOW_HOST='clinic.example.test',GMAIL_USER='synthetic@example.test',GMAIL_APP_PASSWORD=secrets.token_hex(8),REMINDERS_ENABLED='false')
    def write():
        envfile.write_text('\n'.join(k+'='+v for k,v in data.items()))
        if os.name!='nt':envfile.chmod(0o600)
    def run():
        return subprocess.run(['node',str(prod/'preflight.mjs'),str(envfile)],capture_output=True,text=True)
    write(); assert run().returncode==0
    data['APP_DB_PASSWORD']=data['POSTGRES_PASSWORD'];write();assert run().returncode!=0
    data['APP_DB_PASSWORD']=secrets.token_hex(32)
    data['CLINIFLOW_HOST']='https://invalid.example.test';write();assert run().returncode!=0
    data['CLINIFLOW_HOST']='clinic.example.test';data['TEST_CLOCK_ISO']='2027-01-01';write();assert run().returncode!=0
print('PROD-13 private environment preflight accepted valid config, rejected reused secrets, non-host and test flag')
