#!/bin/sh
# Restores the newest copy into a separate database, counts the rows, then removes it again.
set -eu
cd "$(dirname "$0")"
file=$(ls -1t backups/*.dump | head -n 1)
db() { docker compose exec -T postgres "$@"; }
db dropdb -U shellby --if-exists restore_check
db createdb -U shellby restore_check
db pg_restore -U shellby -d restore_check --exit-on-error < "$file"
db psql -U shellby -d restore_check -c \
  "select (select count(*) from questions) as questions, (select count(*) from rooms) as rooms, (select count(*) from runs) as runs"
db dropdb -U shellby restore_check
echo "Restored $file"
