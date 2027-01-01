# Deploy the Netflix clone on AWS

[← Project overview](../README.md) · [Provision](#1-provision-infrastructure) · [Jenkins](#2-configure-jenkins-and-sonarqube) · [Monitoring](#monitoring) · [Cleanup](#cleanup)

Run the PowerShell commands from the repository root. Complete the [local setup](../README.md#quick-start) first so the TMDB key is ready.

> [!WARNING]
> Applying Terraform creates billable EC2, EKS, RDS, storage and Secrets Manager resources. Deployment adds a public HTTP load balancer. This lab uses unauthenticated demo orders and an RDS administrator credential. Do not use real customer data or expose it as a production service.

## 1. Provision infrastructure

Run Terraform from [infra](../infra) only. The root connects three modules and shares one state file. Keep that state for teardown.

| Module | Creates |
|---|---|
| [Servers](../infra/modules/servers) | Jenkins and monitoring EC2 instances, SSH security group and instance profile |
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

## 2. Configure Jenkins and SonarQube

Open a tunnel and keep the terminal open:

```powershell
ssh -i $key -L 8080:localhost:8080 -L 9000:localhost:9000 "ubuntu@$($servers.jenkins)"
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

The pipeline gates on SonarQube, fixable critical Trivy findings and OWASP CVSS ≥ 9. The original lockfile is preserved, so older dependencies may fail security checks. Review archived reports and remediate before publishing. The first NVD download can take time. Each release uses three tags with the same build number and Git revision: `web-…`, `catalog-…` and `orders-…`. The [pipeline](../Jenkinsfile) waits for all three rollouts.

## Monitoring

Wait for the load balancer hostname and DNS to resolve before running the smoke test. Keep the SSH tunnel open while using Grafana and Prometheus.

```powershell
kubectl --context netflix-lab -n netflix get pods,svc
$lb = kubectl --context netflix-lab -n netflix get svc netflix-app -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'
./smoke.ps1 -BaseUrl "http://$lb"
curl.exe -f "http://$lb/healthz"
curl.exe -f "http://$lb/tmdb/configuration"
scp -i $key monitoring/start.sh "ubuntu@$($servers.monitoring):start.sh"
ssh -i $key "ubuntu@$($servers.monitoring)" "sudo cloud-init status --wait && sudo bash start.sh $lb"
ssh -N -i $key -L 3000:localhost:3000 -L 9090:localhost:9090 "ubuntu@$($servers.monitoring)"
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

Review the destroy plan and verify the lab load balancer, EC2 nodes, disks and cluster are gone. There is no final database snapshot. Destroy also discards Jenkins and monitoring data on those EC2 disks. Docker Hub images and GitHub history are separate.
