#!/bin/bash
set -euo pipefail
docker network create observability
docker run -d --restart unless-stopped --network observability --name blackbox prom/blackbox-exporter:v0.26.0
docker run -d --restart unless-stopped --network observability --name grafana \
  -p 127.0.0.1:3000:3000 -v grafana_data:/var/lib/grafana grafana/grafana:12.3.1
