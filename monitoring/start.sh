#!/bin/bash
set -euo pipefail
host=${1:?Pass the EKS load balancer DNS name without http://}
[[ $host =~ ^[a-zA-Z0-9.-]+\.elb\.amazonaws\.com$ || $host =~ ^[a-zA-Z0-9.-]+\.elb\.[a-z0-9-]+\.amazonaws\.com$ ]] || exit 2
cat > /etc/netflix-prometheus.yml <<EOF
global:
  scrape_interval: 30s
scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: ['localhost:9090']
  - job_name: netflix
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets: ['http://$host/healthz', 'http://$host/api/plans', 'http://$host/api/orders/ready', 'http://$host/tvmaze/shows?page=0']
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: blackbox:9115
EOF
chmod 644 /etc/netflix-prometheus.yml
if docker container inspect netflix-prometheus >/dev/null 2>&1; then
  docker restart netflix-prometheus
else
  docker run -d --restart unless-stopped --network observability --name netflix-prometheus \
    -p 127.0.0.1:9090:9090 -v /etc/netflix-prometheus.yml:/etc/prometheus/prometheus.yml:ro,Z \
    -v prometheus_data:/prometheus prom/prometheus:v3.5.0
fi
