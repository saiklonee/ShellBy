#!/bin/sh
# Two users. The worker can touch only the queue's own keys, so a broken-into runner can't
# read other data, change settings or publish room events.
set -eu
umask 077
cat > /tmp/users.acl <<ACL
user default off
user app on >$REDIS_APP_PASSWORD ~* &* +@all -@admin +info
user worker on >$REDIS_WORKER_PASSWORD ~bull:runs:* resetchannels +@read +@write +@scripting +@transaction +@connection -@admin -@dangerous +info
ACL
exec redis-server --aclfile /tmp/users.acl --appendonly yes --maxmemory-policy noeviction
