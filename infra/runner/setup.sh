#!/bin/bash
# Prepares a new Ubuntu 24.04 server to run candidate code. Run it as root, from the copied project:
#   cd /opt/shellby && bash infra/runner/setup.sh
set -euo pipefail

apt-get update
apt-get install -y ca-certificates curl gnupg ufw unattended-upgrades
install -m 0755 -d /etc/apt/keyrings
arch=$(dpkg --print-architecture)
. /etc/os-release

# Docker, gVisor and Node.js, each from its own signed package source
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$arch signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
  > /etc/apt/sources.list.d/docker.list
curl -fsSL https://gvisor.dev/archive.key | gpg --dearmor --yes -o /etc/apt/keyrings/gvisor.gpg
echo "deb [arch=$arch signed-by=/etc/apt/keyrings/gvisor.gpg] https://storage.googleapis.com/gvisor/releases release main" \
  > /etc/apt/sources.list.d/gvisor.list
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
echo "deb [arch=$arch signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
  > /etc/apt/sources.list.d/nodesource.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin runsc nodejs
runsc install
systemctl restart docker

# Only SSH can come in
ufw default deny incoming
ufw allow OpenSSH
ufw --force enable

# Security updates install themselves
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

# The worker has its own user. Being in the docker group makes it as powerful as root on this
# server, so nothing else may live here.
id shellby >/dev/null 2>&1 || useradd --system --create-home --groups docker shellby
npm install --global pnpm@12.31.0
pnpm install --frozen-lockfile
pnpm images
install -m 0644 infra/runner/shellby-worker.service /etc/systemd/system/
[ -f /etc/shellby-worker.env ] || install -m 0600 /dev/null /etc/shellby-worker.env
systemctl daemon-reload

docker run --rm --runtime=runsc --network none --entrypoint python shellby-python:dev -c "print('gVisor works')" \
  || { echo "gVisor didn't start a container"; exit 1; }
echo "Ready. Add REDIS_URL to /etc/shellby-worker.env, then follow docs/deploy.md."
