#!/usr/bin/env bash
# Restore only into a new isolated disposable container. No production database URL
# or existing production volume is accepted. Do not use untrusted backup archives.
set -euo pipefail
umask 077
: "${BACKUP_FILE:?Specify the encrypted .dump.age file}"
: "${BACKUP_AGE_IDENTITY:?Specify locally held age identity file}"
command -v docker >/dev/null
command -v age >/dev/null
command -v openssl >/dev/null
command -v sha256sum >/dev/null
test -f "$BACKUP_FILE"
test -f "$BACKUP_AGE_IDENTITY"
case "$BACKUP_FILE" in *.dump.age) ;; *) echo 'Expected encrypted dump.age file'; exit 1;; esac
backup_dir=$(cd -- "$(dirname -- "$BACKUP_FILE")" && pwd)
base=$(basename -- "$BACKUP_FILE")
# Compare the digest for this exact path; do not trust arbitrary paths in a checksum file.
expected=$(awk 'NR==1{print $1}' "$backup_dir/$base.sha256")
actual=$(sha256sum -- "$backup_dir/$base" | awk '{print $1}')
[[ "$expected" =~ ^[0-9a-f]{64}$ && "$actual" == "$expected" ]]
container="cliniflow-restore-$(openssl rand -hex 8)"
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
created=0
cleanup(){ if [[ "$created" == 1 ]]; then docker rm -fv "$container" >/dev/null; fi; unset POSTGRES_PASSWORD; }
trap cleanup EXIT
# No network, published port, or mounted production volume. Anonymous volume is removed.
docker run --detach --name "$container" --network none --env POSTGRES_PASSWORD   --env POSTGRES_USER=cliniflow_owner --env POSTGRES_DB=cliniflow_restore   postgres:19-alpine >/dev/null
created=1
for _ in $(seq 1 60); do
  if docker exec "$container" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -X -U cliniflow_owner -d cliniflow_restore -Atqc "SELECT 1"' >/dev/null 2>&1; then break; fi
  sleep 1
done
# Restore original grants. The application's role is NOLOGIN inside the drill.
docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U cliniflow_owner -d cliniflow_restore   -c 'CREATE ROLE cliniflow_app NOLOGIN NOSUPERUSER NOBYPASSRLS'
age -d -i "$BACKUP_AGE_IDENTITY" "$BACKUP_FILE"   | docker exec -i "$container" pg_restore --no-password --exit-on-error --single-transaction -U cliniflow_owner -d cliniflow_restore
# Check structural invariants without dumping patient names, notes or records.
docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U cliniflow_owner -d cliniflow_restore -c \
  "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE name='0017_production_readiness.sql') OR to_regclass('public.appointments') IS NULL OR to_regclass('public.care_records') IS NULL OR to_regclass('public.care_invoices') IS NULL THEN RAISE EXCEPTION 'Restore structural check failed'; END IF; END \$\$;"
printf 'Isolated structural restore drill passed; disposable container will be removed.\n'
