#!/usr/bin/env bash
# Run only against the intended production Compose project after explicit configuration.
# The plaintext dump is streamed directly to authenticated age encryption.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${CLINIFLOW_ENV_FILE:?Specify the private production env file}"
: "${BACKUP_DIR:?Specify a private backup directory}"
: "${BACKUP_AGE_RECIPIENT:?Specify the operator-controlled age public recipient}"
command -v docker >/dev/null
command -v age >/dev/null
command -v sha256sum >/dev/null
test -f "$CLINIFLOW_ENV_FILE"
mkdir -p -- "$BACKUP_DIR"
chmod 700 -- "$BACKUP_DIR"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
final="$BACKUP_DIR/cliniflow-$stamp.dump.age"
test ! -e "$final"
partial=$(mktemp "$BACKUP_DIR/.cliniflow-$stamp.XXXXXX")
trap 'rm -f -- "$partial"' EXIT
docker compose --env-file "$CLINIFLOW_ENV_FILE" -f "$here/compose.yml" exec -T db sh -eu -c   'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-password'   | age -r "$BACKUP_AGE_RECIPIENT" > "$partial"
test -s "$partial"
# No overwrite; encrypted archive and its digest move together.
ln -- "$partial" "$final"
(cd -- "$BACKUP_DIR" && sha256sum -- "$(basename -- "$final")" > "$(basename -- "$final").sha256")
printf 'Encrypted backup created: %s\n' "$(basename -- "$final")"
