#!/bin/sh
# Saves the database and keeps the newest 7 copies. Cron runs this every night.
set -eu
umask 077
cd "$(dirname "$0")"
mkdir -p backups
file="backups/shellby-$(date +%Y-%m-%d-%H%M%S).dump"
# A failed copy keeps the .part name, so it never replaces a good one.
docker compose exec -T postgres pg_dump -U shellby -Fc shellby > "$file.part"
mv "$file.part" "$file"
ls -1t backups/*.dump | tail -n +8 | xargs -r rm --
echo "Saved $file"
