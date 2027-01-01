#!/bin/bash
set -euo pipefail
# Give the shared micro host some headroom during package installs and scans.
if [[ ! -e /swapfile ]]; then
  install -m 600 /dev/null /swapfile
  dd if=/dev/zero of=/swapfile bs=1M count=3072 status=none
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap defaults 0 0' >> /etc/fstab
fi
dnf install -y dnf-plugins-core
dnf config-manager --add-repo https://download.docker.com/linux/rhel/docker-ce.repo
dnf install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin
systemctl enable --now docker
