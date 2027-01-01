# ShowShelf AWS DevSecOps | Interview cheat sheet and lab runbook

[README](../README.md) · [AWS setup](aws.md) · [Terraform](#terraform-basics) · [Jenkins](#jenkins-and-security) · [Kubernetes](#kubernetes-and-autoscaling) · [Jenkins monitoring](#3-configure-jenkins-monitoring) · [Prometheus & Node Exporter](#4-configure-the-monitoring-server) · [Incidents](#troubleshooting-and-rollback)

**30-minute rehearsal:** Draw the request path from memory (5 min), explain a Terraform plan (5), walk through a failed build (5), calculate an HPA decision (5), then talk through the database incident below (10). No AWS spend needed for rehearsal.

## Explain the project in one minute

> Terraform creates the AWS infrastructure. Jenkins tests two Spring Boot services, checks source and dependencies, then scans and publishes three images. Kustomize puts the release tags into EKS. NGINX serves React and routes requests to internal Services. Orders checks the price with Catalog and writes to PostgreSQL. I verify the release in two ways: external probes check individual routes, and a smoke test retries a membership order and reads it back.

```mermaid
flowchart TD
  User[Browser] --> LB[Public HTTP load balancer]
  LB --> Web[netflix-app / NGINX :8080]
  User -->|HTTPS, CORS| TVMaze[TVMaze public API]
  Web -->|/api/plans| Catalog[Catalog :8080]
  Web -->|/api/orders| Orders[Orders :8080]
  Orders -->|Check price| Catalog
  Orders -->|TLS :5432| DB[(Private RDS PostgreSQL)]
  Grafana -->|Query| Prometheus
  Prometheus -->|Scrape every 30s| Blackbox
  Blackbox -->|Probe four URLs| LB
```

**Why use an order ID?** A response can be lost after a successful write. Retrying the same PUT with the same UUID and SKU should return the saved selection without a duplicate. A green web health check alone cannot prove that.

## Host the lab

Use PowerShell at the repo root. **AWS is billable.** Public HTTP, unauthenticated demo orders and a database administrator credential make this a test environment only.

1. **Local first.** Follow [Quick start](../README.md#quick-start); no external API key is required. Run `docker compose up -d --build --wait`, open [Browse](http://localhost:8081/browse), then run `./smoke.ps1`. Expect “Membership verified”. Use `docker compose ps` and `docker compose logs --tail=80 web catalog orders postgres` if it fails. Stop with `docker compose down`.
2. **Provision.** Follow the Terraform sequence below. You need AWS CLI v2, Terraform 1.5+, kubectl, SSH, a Mumbai key pair and the [default VPC prerequisites](aws.md#1-provision-infrastructure).
3. **Bootstrap as the provisioning identity** using the commands below. Verify two Ready workers, then create the namespace, release permissions and runtime secrets. Never print secret values.
4. **Release** from a reviewed branch. Choose [Jenkins with Kustomize](aws.md#kustomize-release) or [publish-only Jenkins followed by Helm](aws.md#helm-release). Do not apply the local image placeholders.
5. **Verify and monitor** through the public load balancer. For teardown, use the cleanup order at the end.

## Terraform basics

Terraform is declarative: describe the desired resources in HCL. During planning, Terraform uses state to identify objects, reads their current values through providers and proposes changes. It does not continuously reconcile like Kubernetes.

| Term | Example to explain |
|---|---|
| Provider / data source / resource | AWS plugin calls APIs. A data source reads an existing VPC or [Red Hat AMI](../infra/modules/servers/main.tf); a resource manages an EC2 instance. |
| Variable / local / output | Inputs include region, key name and admin CIDR. A local computes the subnet list. Outputs expose the shared server IP and database connection metadata. |
| Root / child modules | [Root](../infra/main.tf) wires [servers](../infra/modules/servers), [EKS](../infra/modules/eks) and [database](../infra/modules/database) into one state. Run Terraform only at the root module. |
| Dependencies | The database consumes the EKS security group ID, so Terraform infers the order. Metrics Server explicitly depends on workers being created. |
| count vs for_each | Numeric positions vs stable keys. One `jenkins_monitoring` key creates one shared instance. Renaming a key changes its state address. |
| State vs lock file | Local state maps resource addresses to AWS IDs. Commit the provider lock file for reproducible versions, never state or saved plans. A provider lock file does not prevent concurrent applies. |
| Drift / import / moved | Console edits can create drift. Import binds an existing object to a configured address. [Moved blocks](../infra/moved.tf) preserve identity when refactoring addresses. |

```powershell
aws sts get-caller-identity
if (!(Test-Path infra/terraform.tfvars)) { Copy-Item infra/terraform.tfvars.example infra/terraform.tfvars }
notepad infra/terraform.tfvars
# Save your EC2 key pair name and current public IPv4/32.
terraform -chdir=infra init
terraform -chdir=infra fmt -check -recursive
terraform -chdir=infra validate
terraform -chdir=infra plan -out=lab.tfplan
terraform -chdir=infra show lab.tfplan
```

**Read the plan:** `+` create, `~` update, `-` delete, `-/+` replace. Validate checks configuration, not AMI availability or IAM rights. Stop on unexpected replacements. A new AMI or startup script may replace the shared RHEL host; back up its disk first. Applying a saved plan proceeds without another approval prompt.

```powershell
terraform -chdir=infra apply lab.tfplan
terraform -chdir=infra state list
terraform -chdir=infra output servers
aws eks update-kubeconfig --name netflix-lab --region ap-south-1 --alias netflix-lab
kubectl --context netflix-lab get nodes
kubectl --context netflix-lab apply -f eks/bootstrap.yml
./eks/sync-db.ps1
```

**What if apply fails halfway?** Keep the state, inspect the first error and `state list`, fix the cause and generate a fresh plan. A refresh-only plan previews drift without changing infrastructure. For a team, use a versioned encrypted remote backend with locking and restricted IAM. Identify the lock owner before considering any stale-lock recovery.

## Jenkins and security

Use the [SSH tunnel and plugin setup](aws.md#2-configure-jenkins-and-sonarqube) with `ec2-user`. On the RHEL host check `sudo cloud-init status --wait`, `sudo systemctl status jenkins docker` and `sudo journalctl -u jenkins -n 80`. Keep management ports behind SSH.

1. Configure SonarQube project `netflix`, Jenkins server entry `sonar`, scanner `sonar-scanner` and Dependency-Check tool `dp-check`.
2. Store `sonar-token` and `nvd-api-key` as secret text and `docker` as Docker Hub username/write token. Email via `gmail` is optional. The EC2 role supplies AWS access; the EKS access entry maps it to the namespace [release Role](../eks/bootstrap.yml).
3. Create Pipeline from SCM using [Jenkinsfile](../Jenkinsfile). Build with `IMAGE_REPO=yourname/netflix` (public repository) and `AWS_REGION=ap-south-1`. Only run trusted code: Docker access is effectively root and deployers can mount namespace secrets.

```mermaid
flowchart TD
  Git[GitHub checkout] --> Maven[Java 17 Maven tests and package]
  Maven --> Sonar[SonarQube quality gate]
  Sonar --> FS[Trivy filesystem]
  FS --> SCA[OWASP Dependency-Check]
  SCA --> Images[Build and scan three images]
  Images --> Push[Push to Docker Hub]
  Push --> Mode{PUBLISH_ONLY?}
  Mode -->|No| Apply[Jenkins applies Kustomize]
  Mode -->|Yes| Operator[Operator runs Helm upgrade or install]
  Apply --> Ready[Check all three workloads]
  Operator --> Ready
  Ready -. Manual verification .-> Smoke[Smoke test and Grafana]
```

| Interview question | Answer from this pipeline |
|---|---|
| SAST vs SCA? | SonarQube analyzes source and waits up to 300 seconds for its gate. Dependency-Check looks for known vulnerabilities in dependencies and fails at CVSS ≥ 9. Neither is a runtime attack test. |
| Why scan twice? | Trivy checks the workspace for vulnerabilities and secrets. The built image also includes base OS packages. The critical-only filter and ignore-unfixed setting leave residual risk. |
| Which release is running? | Example tags: `web-42-abc1234`, `catalog-42-abc1234`, `orders-42-abc1234`. Tags identify a build but can be overwritten; pin digests for stronger guarantees. |
| What if a check fails? | Open the first failed stage and archived reports. Distinguish scanner/database download errors from findings. Patch and retest; revoke exposed credentials. No automatic rollback or gate waiver is configured. |

## Kubernetes and autoscaling

A Deployment manages ReplicaSets, which maintain pods. Service selectors match pod labels; EndpointSlices show ready backends. Only the web Service is a LoadBalancer (80 → 8080); Catalog and Orders use internal ClusterIP Services.

```mermaid
flowchart LR
  K[Kubelets] -->|CPU samples| MS[Metrics Server]
  MS --> H[HPA per workload]
  H -->|Desired replicas| D[Deployment]
  D --> P{Capacity available?}
  P -->|Yes| R[Pods pass readiness]
  R --> S[Service traffic]
  P -->|No| Pending[Pending pods - inspect scheduling events]
```

- **[HPA](../eks/modules/orders/hpa.yaml):** 1–2 replicas per workload, 70% average CPU utilization relative to requests, 300-second downscale stabilization. No fixed replica field for Jenkins to reset. This is pod scaling, not node scaling.
- **Calculate it:** Orders requests 100m per pod (0.1 core). One ready pod using 105m is at 105% of its request. Ideal count = ceiling(1 × 105 / 70) = **2**, the lab maximum. Web requests 50m, so its 70% target is 35m. Limits are not the denominator.
- **Capacity:** The managed group starts at two t3.small workers; bounds 1–2 alone do not add nodes. Check pending events and allocatable resources. Raise the maximum and desired capacity through Terraform if justified, or add Cluster Autoscaler separately. VPA adjusts requests; changing requests also changes CPU utilization percentages.
- **Database budget:** [Orders](../apps/orders/src/main/resources/application.properties) allows four connections per pod. Two pods can use eight, plus another four for a surge pod. Allow for terminating pods and other clients before raising the maximum.
- **Availability:** Prefer spreading replicas across hosts. The disruption budget allows one unavailable pod during voluntary evictions. This permits drains at one replica but can interrupt service. It does not prevent crashes. [Rolling updates](../eks/kustomization.yaml) allow one extra pod and zero planned unavailability per Deployment, with 10 seconds of readiness before counting a replacement as available.
- **Health and security:** Startup probes give Java time to initialize. Readiness removes unhealthy backends; liveness restarts stuck containers. Orders includes DB health only in readiness of those two checks. Pods run non-root, drop capabilities and do not mount API tokens.

**Observe a scaling exercise:** In a test lab, watch HPA while exercising Browse and Membership. Compare CPU and desired replicas before, during and after sustained activity. Light manual traffic may never cross the threshold. Stop the watch with Ctrl+C.

```powershell
kubectl --context netflix-lab -n netflix get deploy,pods,svc,hpa,pdb -o wide
kubectl --context netflix-lab -n netflix top pods
kubectl --context netflix-lab -n netflix describe hpa orders
kubectl --context netflix-lab -n netflix get hpa -w
```

### Kustomize vs Helm

**Interview question: What happens when you change the Orders CPU request?** The scheduler uses the new request for placement, and HPA uses it as the utilization denominator. With 70m usage, changing the request from 100m to 200m drops reported utilization from 70% to 35% without reducing actual CPU use.

| Change | Kustomize | Helm |
|---|---|---|
| Orders requests and limits | [Orders Deployment](../eks/modules/orders/deployment.yaml) | [Values](../eks/helm/netflix/values.yaml) → `services.orders.resources` |
| CPU target | [Orders HPA](../eks/modules/orders/hpa.yaml) affects Orders alone | `autoscaling.targetCPU` affects all three services |
| Shared rollout policy | [Root patch](../eks/kustomization.yaml) | [Deployment template](../eks/helm/netflix/templates/deployment.yaml) |

The two configurations are independent. When a change should apply to both, update both sources and compare the rendered objects using the same release tags.

**Kustomize** assembles plain YAML from [web](../eks/modules/web), [Catalog](../eks/modules/catalog) and [Orders](../eks/modules/orders). The root sets namespace and rollout strategy. Jenkins injects image tags at build time. Preview with `kubectl kustomize eks`.

**Helm** renders shared templates from [values](../eks/helm/netflix/values.yaml) and records release revisions. Use `helm template` to preview, `helm upgrade --install` to deploy and `helm history` to find a rollback revision. A Helm rollback does not restore the database. Follow the [release commands](aws.md#helm-release) instead of using Deployment undo for a Helm-managed release.

## Monitoring and acceptance

### 3. Configure Jenkins monitoring

After [setting up Jenkins](aws.md#2-configure-jenkins-and-sonarqube), keep the SSH tunnel open. In [Jenkins](http://localhost:8080), go to **Manage Jenkins → Plugins → Available plugins**. Check **Installed plugins** first, then install any missing entries:

- [Prometheus metrics](https://plugins.jenkins.io/prometheus/) — exposes Jenkins metrics at `/prometheus/`. Keep the trailing slash.
- [Pipeline: Stage View](https://plugins.jenkins.io/pipeline-stage-view/) — shows stage duration and results across builds. Open the pipeline after a run and select a failed stage to see its logs.

On **RHEL** in the SSH session:

```bash
sudo systemctl status jenkins --no-pager
curl -fsS http://127.0.0.1:8080/prometheus/ | sed -n '1,5p'
```

Expect metric lines, not a login page. For 404, check the plugin and configured path. For 401/403, use an authorized Jenkins account and configure Prometheus authentication before enabling the Jenkins job. Keep credentials out of Git.

### 4. Configure the monitoring server

This lab shares **one RHEL EC2 instance** (`jenkins_monitoring`) between Jenkins and monitoring. [Cloud-init](../infra/monitoring.sh) creates the Docker network, Grafana and Blackbox Exporter. Step 4.1 uses the existing lab setup. Steps 4.2–4.3 are optional manual extensions, not provisioned by Terraform.

#### 4.1 Start Prometheus and check the application

In **PowerShell** at the repository root, wait for the EKS load balancer and DNS. Replace the key filename with your EC2 key.

```powershell
$servers = terraform -chdir=infra output -json servers | ConvertFrom-Json
$key = "$HOME/.ssh/your-key.pem"
$lb = kubectl --context netflix-lab -n netflix get svc netflix-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'
if (!$lb) { throw 'Load balancer not ready' }
curl.exe -fsS "http://$lb/healthz"
./smoke.ps1 -BaseUrl "http://$lb"
scp -i $key monitoring/start.sh "ec2-user@$($servers.jenkins_monitoring):start.sh"
ssh -i $key "ec2-user@$($servers.jenkins_monitoring)" "sudo bash start.sh $lb"
```

[The startup script](../monitoring/start.sh) runs Prometheus in Docker. Do not install another copy with a package manager. In **RHEL Bash**, check the containers and readiness:

```bash
sudo docker ps --format 'table {{.Names}}\t{{.Status}}'
curl -fsS http://127.0.0.1:9090/-/ready
```

#### 4.2 Install Prometheus Node Exporter (optional)

[Node Exporter](https://github.com/prometheus/node_exporter) measures the shared EC2 host, not EKS pods. Run once on **RHEL**. Bind port 9100 to the Docker bridge gateway so there is no need to open a public EC2 port.

```bash
gateway=$(sudo docker network inspect observability --format '{{(index .IPAM.Config 0).Gateway}}')
echo "$gateway"
sudo docker run -d --name node-exporter --restart unless-stopped \
  --network host --pid host -v /:/host:ro,rslave \
  prom/node-exporter:v1.9.1 --path.rootfs=/host --web.listen-address="$gateway:9100"
curl -fsS "http://$gateway:9100/metrics" | grep '^node_memory_MemTotal_bytes '
```

#### 4.3 Add Jenkins and host scrape jobs (optional)

In the same SSH session, run `echo "$gateway"`. Replace **GATEWAY** below with that IP. Prometheus runs in a container, so its `localhost` is **not** the RHEL host. Check that Jenkins listens on the gateway with `curl -fsS "http://$gateway:8080/prometheus/" | sed -n '1,5p'`.

Make a working copy with `sudo cp /etc/netflix-prometheus.yml /etc/netflix-prometheus.next.yml`, then open `sudoedit /etc/netflix-prometheus.next.yml`. Append these entries **under the existing `scrape_configs:`**, aligned with the other jobs. Keep the Blackbox configuration.

```yaml
  - job_name: jenkins
    metrics_path: /prometheus/
    static_configs:
      - targets: ['GATEWAY:8080']
  - job_name: node
    static_configs:
      - targets: ['GATEWAY:9100']
```

Validate the working copy, then overwrite the contents of the mounted file in place. Restart only if validation succeeds.

```bash
sudo docker run --rm --entrypoint /bin/promtool \
  -v /etc/netflix-prometheus.next.yml:/tmp/check.yml:ro,Z \
  prom/prometheus:v3.5.0 check config /tmp/check.yml &&
  sudo cp /etc/netflix-prometheus.next.yml /etc/netflix-prometheus.yml &&
  sudo docker restart netflix-prometheus
sudo docker logs --tail 30 netflix-prometheus
```

**Persistence:** rerunning `start.sh` regenerates the file and removes manual jobs. Reapply them after changing the load balancer hostname.

#### 4.4 Verify targets and build a Grafana dashboard

Open [Prometheus targets](http://localhost:9090/targets) through the tunnel. Check the four Blackbox targets and any optional jobs. In [Grafana](http://localhost:3000), add **Prometheus** at `http://netflix-prometheus:9090`, select **Save & test**, then **Dashboards → New → New dashboard → Add visualization**. Use one query per panel:

| Panel | PromQL | Expected result |
|---|---|---|
| Jenkins and host scrapes | `up{job=~"jenkins|node"}` | One series per configured target; 1 = reachable |
| EC2 CPU busy | `100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{job="node",mode="idle"}[5m])))` | Percent, after enough samples |
| EC2 memory used | `100 * (1 - node_memory_MemAvailable_bytes{job="node"} / node_memory_MemTotal_bytes{job="node"})` | Percent of RAM unavailable |

**Interview example:** If a build slows down, identify the slow stage in Stage View and compare its timestamps with CPU and memory on the shared host. A successful Jenkins scrape does not prove that the pipeline passed.

**Application probes:** the fourth Blackbox target still checks the NGINX `/tvmaze/shows?page=0` proxy. ShowShelf calls TVMaze directly from the browser. A proxy 502 can therefore coexist with a working Browse page. Compare the following metrics by URL:

| PromQL | Interpretation |
|---|---|
| `up{job="netflix"}` | Can Prometheus scrape Blackbox Exporter? A 1 does not mean the app passed. |
| `probe_success{job="netflix"}` | Did the external HTTP check pass? Expect four ones. |
| `probe_duration_seconds{job="netflix"}` | End-to-end probe time, not database query time. |
| `100 * avg_over_time(probe_success{job="netflix"}[1h])` | Percentage of collected successful samples per route. Check missing samples separately. |

Example alert to add: probe failure for two minutes, with separate scrape and missing-data alerts. These probes measure availability and latency; add application traffic, errors and resource saturation dashboards for production.

## Troubleshooting and rollback

**First minute:** Confirm the affected route and start time, note the last build and freeze further releases. Compare external probes with pod readiness. Collect evidence before restarting.

```powershell
kubectl --context netflix-lab -n netflix get events --sort-by=.lastTimestamp
kubectl --context netflix-lab -n netflix get endpointslices
kubectl --context netflix-lab -n netflix logs deployment/orders --tail=80
kubectl --context netflix-lab -n netflix rollout history deployment/orders
kubectl --context netflix-lab -n netflix get deploy -o custom-columns='NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

| Symptom | First check → next action |
|---|---|
| Terraform AccessDenied or no AMI | Verify caller and region, EC2 DescribeImages permission and Red Hat image availability. Do not remove the publisher filter. |
| Jenkins unavailable | Check SSH tunnel, cloud-init output in `/var/log/cloud-init-output.log`, package downloads and service logs. For Docker permission failures check `id jenkins` and daemon status. |
| Jenkins gets Forbidden on HPA/PDB | Confirm the Jenkins role and access entry, then reapply bootstrap as cluster admin. Do not grant cluster-admin to CI. |
| Load balancer pending | Inspect `kubectl --context netflix-lab -n netflix describe svc netflix-app` for provisioning errors. Check subnet routes and AWS quotas. |
| ImagePullBackOff | Describe the affected pod. Compare the exact tag to Docker Hub, repository visibility and pull limits. |
| CrashLoopBackOff | Run `kubectl --context netflix-lab -n netflix logs POD_NAME --previous` with the actual pod name. Check last exit reason, OOMKilled, configuration and startup probe events. |
| HPA shows unknown | Check `kubectl --context netflix-lab -n kube-system get deploy metrics-server`, CPU requests and HPA conditions. Grafana cannot supply this resource metric. |
| HPA rises but pods stay Pending | Check scheduler events, node memory, CPU requests and pod IP capacity. More replicas cannot repair a saturated DB. |
| Browse blank, plans work | Test `https://api.tvmaze.com/shows?page=0`, then inspect browser errors, DNS/egress and TVMaze rate limits. Show requests go directly from the browser; no API key, proxy route or Kubernetes Secret is involved. |
| Probes all fail after LB replacement | Verify the new hostname directly, then rerun [monitoring startup](../monitoring/start.sh) with that hostname. |

**Practice incident: web healthy, plans healthy, orders fail after password rotation.** The web and Catalog routes work. Check Orders readiness, endpoints and logs for authentication failure versus a timeout. For a timeout inspect the RDS endpoint and security group on 5432. For a confirmed stale password, refresh the Secret and restart because environment variables are read at startup:

```powershell
./eks/sync-db.ps1
if ($LASTEXITCODE -ne 0) { throw 'Secret sync failed' }
kubectl --context netflix-lab -n netflix rollout restart deployment/orders
kubectl --context netflix-lab -n netflix rollout status deployment/orders --timeout=5m
./smoke.ps1 -BaseUrl "http://$lb"
```

**Bad release instead?** Check schema compatibility and the previous image set. For a single bad Orders revision, after checking history, use `kubectl --context netflix-lab -n netflix rollout undo deployment/orders`. For a mixed release restore all three matching known-good tags with a reviewed Kustomize override. Verify all rollouts, repeat the smoke test and check probes. Reconcile Git before resuming CI. Record impact, cause, mitigation and one prevention action.

**Production changes to discuss:** TLS and authentication, least-privilege DB user, automated secret rotation, tested backups, isolated Jenkins agents, enforced network policies and node autoscaling. These are improvements, not features to claim in this lab.

**Finish the lab:** Disable Jenkins builds, preserve needed data, delete the LoadBalancer Service and wait for AWS to remove the load balancer before deleting the namespace and destroying infrastructure. [Cleanup commands](aws.md#cleanup) discard the database without a final snapshot and remove server disks.
