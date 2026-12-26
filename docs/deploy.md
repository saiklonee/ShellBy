# Putting Shellby online

You need a domain, a GitHub or Google sign-in app (or both) and two small Ubuntu 24.04 servers in the same private network. The app server should have 4 GB of memory. The runner needs about 2 GB plus 256 MB for each run at once.

This guide was rehearsed on one computer. It hasn't been used on real servers yet.

## 1. App server

As root, install Docker from [its own guide](https://docs.docker.com/engine/install/ubuntu/). Then open only SSH and web traffic, and turn on security updates:

```sh
ufw default deny incoming
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443
ufw enable
apt-get install -y unattended-upgrades && dpkg-reconfigure -f noninteractive unattended-upgrades
```

Point the domain's A record at this server. In the GitHub OAuth app, set the callback URL to `https://YOUR-DOMAIN/api/auth/callback/github`. In the Google client, add `https://YOUR-DOMAIN/api/auth/callback/google` as a redirect address, then publish the consent screen. Until then, only the test users you list can sign in.

Copy the project to `/opt/shellby`, then:

```sh
cd /opt/shellby/infra/app
cp .env.example .env && chmod 600 .env
nano .env                       # fill in the values, as the file explains
docker compose up -d --build
docker compose ps               # web and sync should become healthy
```

Check that `https://YOUR-DOMAIN/api/health` and `https://YOUR-DOMAIN/sync/health` both answer `{"ok":true}`.

**Check that Redis is private.** From your own computer, this must fail:

```sh
nc -vz YOUR-DOMAIN 6379
```

## 2. Runner server

Copy the project to `/opt/shellby`, then as root:

```sh
cd /opt/shellby
bash infra/runner/setup.sh
nano /etc/shellby-worker.env
```

Put in one line, with the worker's password from the app server and its private address:

```
REDIS_URL=redis://worker:REDIS_WORKER_PASSWORD@PRIVATE_IP:6379
```

Never put the database address, sign-in secrets or the AI key on this server.

Before starting the worker, repeat every attack under gVisor. All tests must pass:

```sh
RUNNER_RUNTIME=runsc pnpm exec vitest run apps/worker/test/container.test.ts
```

Then start it:

```sh
systemctl enable --now shellby-worker
journalctl -u shellby-worker -f
```

## 3. Daily jobs

On the app server, run `crontab -e` as root and add:

```
0 3 * * * sh /opt/shellby/infra/app/backup.sh >> /var/log/shellby-backup.log 2>&1
0 6 * * * cd /opt/shellby/infra/app && docker compose exec -T sync node scripts/check-run.ts >> /var/log/shellby-check.log 2>&1 || logger -t shellby -p user.err "Daily run check failed"
```

The first saves the database and keeps 7 copies. The second sends one real run through the runner. Test restoring now, and again every few months:

```sh
sh infra/app/backup.sh && sh infra/app/test-restore.sh
```

The copies are on the same server as the database. Turn on your host's server backups too, or a lost server takes the copies with it.

## 4. Prove it

1. Hold an interview in two browsers.
2. During it, run `systemctl stop shellby-worker` on the runner. Both people can keep typing, and a new run waits. Start it again, and the run finishes.
3. Repeat the measurements on these servers and add them to `BENCHMARKS.md`.
4. Tag the version: `git tag v1.0.0`.

## Updating

```sh
# App server. Open rooms reconnect by themselves.
cd /opt/shellby/infra/app && docker compose up -d --build

# Runner server
cd /opt/shellby && pnpm install --frozen-lockfile && pnpm images && systemctl restart shellby-worker
```
