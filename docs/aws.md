# Deploy the Netflix clone on AWS

[← Project overview](../README.md) · [Provision](#1-provision-infrastructure) · [Jenkins](#2-configure-jenkins-and-sonarqube) · [Kustomize](#kustomize-release) · [Helm](#helm-release) · [Autoscaling](#verify-autoscaling) · [Monitoring](#monitoring) · [Cleanup](#cleanup)

Run the PowerShell commands from the repository root. Complete the [local setup](../README.md#quick-start) first so the TMDB key is ready.

> [!WARNING]
> Applying Terraform creates billable EC2, EKS, RDS, storage and Secrets Manager resources. Deployment adds a public HTTP load balancer. This lab uses unauthenticated demo orders and an RDS administrator credential. Do not use real customer data or expose it as a production service.

## 1. Provision infrastructure

**Upgrading an existing lab?** Back up Jenkins home, SonarQube, Grafana and Prometheus data before applying. Consolidating the old keys into `jenkins_monitoring` can destroy both old hosts and their disks. Terraform does not merge their data. Review replacements, refresh the IP and restore backups on the shared host. EKS workers stay on AL2023.

Terraform installs the [EKS Metrics Server add-on](https://docs.aws.amazon.com/eks/latest/userguide/metrics-server.html). If already installed manually, reconcile its ownership before applying. Reapply the bootstrap manifest as cluster administrator before the first updated Jenkins release: the release Role now covers HPAs and disruption budgets.

Run Terraform from [infra](../infra) only. The root connects three modules and shares one state file. Keep that state for teardown.

| Module | Creates |
|---|---|
| [Servers](../infra/modules/servers) | One shared Jenkins and monitoring EC2 instance, SSH security group and instance profile |
| [EKS](../infra/modules/eks) | Cluster, managed workers and Jenkins access |
| [Database](../infra/modules/database) | PostgreSQL 16, encrypted storage and access from the EKS security group |

Use Terraform 1.5+, AWS CLI v2, kubectl, SSH and an EC2 key pair in Mumbai. The default VPC needs DNS, two default subnets in supported availability zones, public IP assignment and internet gateway routes. Use the same AWS identity for provisioning and bootstrap, with permission to read the RDS secret.

```powershell
aws sts get-caller-identity
if (!(Test-Path infra/terraform.tfvars)) { Copy-Item infra/terraform.tfvars.example infra/terraform.tfvars }
notepad infra/terraform.tfvars
# Replace key_name and admin_cidr with your key pair name and public IPv4/32.
terraform -chdir=infra init
terraform -chdir=infra validate
terraform -chdir=infra plan -out=lab.tfplan
terraform -chdir=infra apply lab.tfplan
$servers = terraform -chdir=infra output -json servers | ConvertFrom-Json
$key = "$HOME/.ssh/your-key.pem"
aws eks update-kubeconfig --name netflix-lab --region ap-south-1 --alias netflix-lab
kubectl --context netflix-lab get nodes
kubectl --context netflix-lab apply -f eks/bootstrap.yml
./eks/sync-db.ps1
kubectl --context netflix-lab -n netflix create secret generic tmdb --from-env-file=.env --dry-run=client -o yaml | kubectl --context netflix-lab apply -f -
```

[Sync the database secret](../eks/sync-db.ps1) again after RDS password rotation, then run `kubectl --context netflix-lab -n netflix rollout restart deployment/orders`. If you change regions, pass `-Region` to the script and update the AWS commands and Jenkins parameter. Check that both nodes are Ready. Only build trusted branches: the Jenkins role can deploy workloads that read namespace secrets.

### Lab sizing

| Component | Default | Notes |
|---|---|---|
| Jenkins + SonarQube + monitoring | t3.micro, 20 GiB gp3 | 1 GiB RAM plus 3 GiB swap on the encrypted root disk. Heavy scans and simultaneous builds may stall or fail. |
| EKS | Two t3.small workers | 2 GiB per worker including system pods. No automatic node scaling. |
| RDS PostgreSQL | db.t4g.micro, 20 GiB encrypted | Already micro-sized, at the PostgreSQL [general-purpose storage minimum](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Storage.html). |

At one replica each, applications request 250m CPU and 576 MiB total. At two each plus one simultaneous surge per service, requests reach 750m and 1,728 MiB before system pods. Check scheduling events and memory pressure during releases. EKS control plane and load balancer charges still apply.

**Resource checks:** Run `free -h`, `swapon --show` and `df -h /` on the shared host. Swap is slower than RAM. If services restart or builds time out under memory pressure, increase the instance size. A host outage affects both CI and monitoring.

**Existing labs:** EBS volumes cannot shrink in place. Keep existing disk sizes when resizing existing servers, or back up and plan a replacement. Changing worker instance type can replace the node group and interrupt service. Review the plan before applying.

## 2. Configure Jenkins and SonarQube

One SSH session forwards all four interfaces. Keep it open. For later monitoring commands, use another PowerShell window at the repository root and recreate `$servers` and `$key` as above.

```powershell
ssh -i $key -L 8080:localhost:8080 -L 9000:localhost:9000 -L 3000:localhost:3000 -L 9090:localhost:9090 "ec2-user@$($servers.jenkins_monitoring)"
```

On the instance run `sudo cloud-init status --wait`, then `sudo cat /var/lib/jenkins/secrets/initialAdminPassword`. Check `/var/log/cloud-init-output.log` if setup fails.

1. Unlock [Jenkins](http://localhost:8080) and install suggested plugins plus Pipeline, Git, Credentials Binding, SonarQube Scanner for Jenkins, OWASP Dependency-Check and Email Extension. This lab runs on the built-in Linux node with Docker access (effectively root); don't allow untrusted jobs.
2. Sign into [SonarQube](http://localhost:9000) with admin/admin, change the password, create project key **netflix** and generate a project analysis token. Under Manage Jenkins → Credentials add the following:

| ID | Kind | Value |
|---|---|---|
| sonar-token | Secret text | SonarQube token |
| docker | Username with password | Docker Hub username and write token |
| nvd-api-key | Secret text | [NVD API key](https://nvd.nist.gov/developers/request-an-api-key) |
| gmail | Username with password | Optional Gmail address and app password |

### Connect the tools

Under Tools auto-install SonarScanner CLI as **sonar-scanner** and a current Dependency-Check CLI as **dp-check**. Under System add SonarQube server **sonar** at http://localhost:9000 with **sonar-token**. The scanner waits for the gate; no webhook is needed. For email configure Extended E-mail Notification with smtp.gmail.com, port 587, STARTTLS, **gmail**, and a matching system sender.

### Create the pipeline

Create one public Docker Hub repository for all three images. Publish your reviewed changes to your own GitHub branch, then create a Pipeline from SCM pointing at that branch and [Jenkinsfile](../Jenkinsfile). Use a read credential for a private repository. Configure **IMAGE_REPO** as username/netflix, **AWS_REGION** and optional **NOTIFY_EMAIL**. If parameters aren't visible until the first build, run once to register them, then use Build with Parameters. Trigger manually or enable Poll SCM with `H/5 * * * *` without opening Jenkins to the internet.

The pipeline gates on SonarQube, fixable critical Trivy findings and OWASP CVSS ≥ 9. The original lockfile is preserved, so older dependencies may fail security checks. Review archived reports and remediate before publishing. The first NVD download can take time. Each release uses three tags with the same build number and Git revision: `web-…`, `catalog-…` and `orders-…`.

**Before enabling triggers:** For Helm, use manual parameterized builds with **PUBLISH_ONLY** checked. The default is false, so an unattended build using defaults could apply Kustomize to Helm-managed resources.

## Kustomize release

For the default Jenkins deployment, leave **PUBLISH_ONLY** unchecked. To review the configuration locally without connecting to AWS:

```powershell
kubectl kustomize eks/modules/orders
kubectl kustomize eks
```

The first command shows four Orders resources. The second combines [Catalog](../eks/modules/catalog/kustomization.yaml), [Orders](../eks/modules/orders/kustomization.yaml) and [Web](../eks/modules/web/kustomization.yaml) into 12 resources. The [root patch](../eks/kustomization.yaml) sets zero planned unavailability, one surge pod per Deployment and 10 seconds of continuous readiness before a replacement counts as available.

**Do not apply the preview directly.** It contains `:local` images. During deployment Jenkins appends three image substitutions to the root configuration in its build workspace, applies the full bundle and waits up to five minutes per Deployment. Applying a module alone skips the root namespace and rollout settings.

After the build, compare the live image suffixes with the build number and short Git SHA:

```powershell
kubectl --context netflix-lab -n netflix get deployments -o custom-columns='NAME:.metadata.name,READY:.status.readyReplicas,IMAGE:.spec.template.spec.containers[0].image'
```

If all three tags match, continue to [verify autoscaling](#verify-autoscaling), then run the [smoke test](#monitoring). For a failed rollout, use the [recovery checklist](devsecops-interview-cheatsheet.md#troubleshooting-and-rollback).

## Helm release

**Alternative to the default Jenkins deployment.** On a fresh lab, complete bootstrap and secret sync first. Select **PUBLISH_ONLY** in Jenkins for every Helm build. This still runs the checks and pushes the images, but skips Kustomize. For an existing Kustomize installation, preview only: the two paths own identical names. Do not take over resources or run both deployment paths in the same namespace.

Use Helm on your workstation with an authorized operator identity. The Jenkins release Role intentionally lacks access to Helm release Secrets. Keep database and TMDB values out of Helm; the chart references the existing Secrets. Replace both example values with the published repository and the suffix shared by the three tags (omit the web/catalog/orders prefix).

```powershell
$chart = 'eks/helm/netflix'
$images = 'image.repository=yourname/netflix,image.release=42-abc1234'
helm lint $chart --strict --set-string $images
helm template netflix $chart -n netflix --set-string $images
```

Review the 12 objects. For a new Helm installation or a subsequent Helm upgrade:

```powershell
helm upgrade --install netflix $chart --kube-context netflix-lab -n netflix --set-string $images --wait --timeout 10m
helm history netflix --kube-context netflix-lab -n netflix
```

Continue with autoscaling and monitoring checks below. To recover, replace `REVISION` with the last compatible successful revision: `helm rollback netflix REVISION --kube-context netflix-lab -n netflix --wait --timeout 10m`. Verify the smoke test again. For teardown of a Helm release, run `helm uninstall netflix --kube-context netflix-lab -n netflix --wait` before [cleanup](#cleanup) and confirm load balancer removal.

## Verify autoscaling

After deployment, allow a few collection cycles. Look for numeric CPU targets, one or two ready pods per Deployment and a disruption budget for each. A single replica can go offline during a drain.

```powershell
kubectl --context netflix-lab top nodes
kubectl --context netflix-lab -n netflix get deploy,hpa,pdb
kubectl --context netflix-lab -n netflix describe hpa orders
```

See the [scaling exercise and failure checklist](devsecops-interview-cheatsheet.md#kubernetes-and-autoscaling). No node autoscaler is installed.

## Monitoring

Wait for the load balancer hostname and DNS to resolve before running the smoke test. Keep the SSH tunnel open while using Grafana and Prometheus.

```powershell
kubectl --context netflix-lab -n netflix get pods,svc
$lb = kubectl --context netflix-lab -n netflix get svc netflix-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'
./smoke.ps1 -BaseUrl "http://$lb"
curl.exe -f "http://$lb/healthz"
curl.exe -f "http://$lb/tmdb/configuration"
scp -i $key monitoring/start.sh "ec2-user@$($servers.jenkins_monitoring):start.sh"
ssh -i $key "ec2-user@$($servers.jenkins_monitoring)" "sudo cloud-init status --wait && sudo bash start.sh $lb"
```

Open the load balancer URL at `/browse`. Rerun [start.sh](../monitoring/start.sh) if the hostname changes.

1. Check the four HTTP probes in [Prometheus targets](http://localhost:9090/targets).
2. Sign in to [Grafana](http://localhost:3000), change the initial admin/admin password and add the Prometheus data source at `http://netflix-prometheus:9090`.
3. Create two panels. These measure external availability and latency, not pod CPU.

| Panel | PromQL | Interpretation |
|---|---|---|
| Availability | `probe_success{job="netflix"}` | 1 = healthy, 0 = failed |
| Response time | `probe_duration_seconds{job="netflix"}` | Seconds per probe |

## Cleanup

For a coordinated rollback, redeploy the three tags from the last successful build. To stop AWS charges, disable the job, delete the Service **before** destroying EKS, and wait for AWS to remove the load balancer:

```powershell
kubectl --context netflix-lab -n netflix delete service netflix-app --ignore-not-found
kubectl --context netflix-lab delete namespace netflix
terraform -chdir=infra destroy
```

Review the destroy plan and verify the lab load balancer, EC2 nodes, disks and cluster are gone. There is no final database snapshot. Destroy also discards Jenkins and monitoring data on the shared EC2 disk. Docker Hub images and GitHub history are separate.
