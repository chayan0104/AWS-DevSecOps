# DevOps Master Cheatsheet

From your roadmap and project notes · January 2027

**How to read it:** replace anything in `<ANGLE_BRACKETS>`. Lines starting with `#` are explanations. Commands on one line separated by semicolons are separate examples, so run them one at a time. ⚠️ marks commands or settings that can break things, cost money or leak secrets.

## 0. Start here

```text
Code -> Git/GitHub -> Jenkins -> Maven build -> SonarQube -> Docker build -> Trivy scan -> ECR
                                                                                      |
Users <- Route 53 <- Load Balancer <- EKS (Kubernetes) <- Argo CD <- Git manifests <--+
                                          |
                                     Prometheus -> Grafana -> Email alert
```

| Port | Service | Port | Service |
| --- | --- | --- | --- |
| 22 | SSH | 9000 | SonarQube |
| 80 / 443 | HTTP / HTTPS | 9090 | Prometheus |
| 587 | SMTP (email) | 9093 | Alertmanager |
| 3000 | Grafana | 9100 | Node Exporter |
| 8080 | Jenkins | 6443 | Kubernetes API (EKS uses 443) |

Set these once per terminal. Later commands use them.

```bash
export AWS_REGION=ap-south-1        # use the SAME region everywhere
export CLUSTER=project-eks
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export ECR=$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com
```

## 1. Install all tools (Ubuntu, x86\_64)

```bash
# Base packages and Git
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl wget unzip gnupg lsb-release software-properties-common

# Java 21 first, then Maven
sudo apt install -y fontconfig openjdk-21-jdk maven

# Jenkins LTS
sudo mkdir -p /etc/apt/keyrings
sudo wget -O /etc/apt/keyrings/jenkins-keyring.asc https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key
echo 'deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/' | sudo tee /etc/apt/sources.list.d/jenkins.list
sudo apt update && sudo apt install -y jenkins
sudo systemctl enable --now jenkins

# Docker (jenkins must be in the docker group to build images)
sudo apt install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo usermod -aG docker $USER        # log out and in again
sudo usermod -aG docker jenkins && sudo systemctl restart jenkins

# Terraform
wget -O- https://apt.releases.hashicorp.com/gpg | sudo gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/hashicorp.list
sudo apt update && sudo apt install -y terraform

# AWS CLI v2 (the apt 'awscli' package is missing on Ubuntu 24.04)
curl https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install

# kubectl
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
sudo install -m 0755 kubectl /usr/local/bin/kubectl

# eksctl
curl -sL https://github.com/eksctl-io/eksctl/releases/latest/download/eksctl_Linux_amd64.tar.gz | tar xz -C /tmp
sudo mv /tmp/eksctl /usr/local/bin

# Helm 4 (Helm 3 security fixes end February 2027)
curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-4
chmod 700 get_helm.sh && ./get_helm.sh

# Trivy
wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key | gpg --dearmor | sudo tee /usr/share/keyrings/trivy.gpg > /dev/null
echo 'deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main' | sudo tee /etc/apt/sources.list.d/trivy.list
sudo apt update && sudo apt install -y trivy

# Optional: Kiro CLI, an AI helper for troubleshooting
curl -fsSL https://cli.kiro.dev/install | bash && source ~/.bashrc
```

Verify everything:

```bash
git --version; java -version; mvn -v; jenkins --version; docker --version
terraform -version; aws --version; kubectl version --client; eksctl version; helm version; trivy --version
```

## 2. Linux

```bash
# Move and list
pwd; cd /var/log; cd ..; cd ~; ls -la

# Create, copy, move, delete
mkdir -p app/logs; touch file.txt
cp file.txt copy.txt; mv copy.txt /tmp/; mv old.txt new.txt
rm file.txt; rm -r folder          # ⚠️ no recycle bin

# Read and edit
cat file; less bigfile; head file; tail -n 50 file; tail -f app.log
nano file; vi file                 # vi: i = insert, Esc then :wq = save and quit

# Search and text processing
grep -rn 'error' /var/log
find / -name 'file.txt' 2>/dev/null
find /var -type f -size +100M
awk '{print $1}' access.log | sort | uniq -c | sort -nr | head   # top IPs
sed -i 's/old/new/g' config.txt

# Permissions: r=4 w=2 x=1, order owner/group/others (755 = rwxr-xr-x)
ls -l file; chmod 755 script.sh; chmod 400 key.pem
sudo chown user:group file; sudo chown -R user:group /folder

# Users and groups
whoami; id <user>; who; w; cat /etc/passwd
sudo useradd -m <user>; sudo passwd <user>; sudo userdel -r <user>
sudo groupadd developers; sudo usermod -aG developers <user>; groups <user>; sudo groupdel developers

# Processes, CPU, memory
top; htop; ps aux; ps -ef | grep nginx
kill <PID>; kill -9 <PID>          # try plain kill first
command & jobs; free -h; lscpu; uptime

# Disk
df -h; df -i; du -sh /var/log; lsblk
sudo du -ah / 2>/dev/null | sort -hr | head
sudo mount /dev/<DEVICE> /mnt; sudo umount /mnt

# Services and logs
sudo systemctl status|start|stop|restart|enable|disable nginx   # pick one action
systemctl --failed; systemctl list-units --type=service
journalctl -u nginx -f; journalctl -xe; journalctl -p err -b

# Packages
sudo apt update; sudo apt install nginx; sudo apt remove nginx
apt search nginx; apt list --installed

# Firewall. ⚠️ Allow SSH BEFORE enabling
sudo ufw allow 22/tcp; sudo ufw allow 80; sudo ufw allow 443
sudo ufw enable; sudo ufw status numbered; sudo ufw delete allow 80

# SSH and copy
ssh -i key.pem ubuntu@<SERVER_IP>
scp file.txt user@<SERVER>:/tmp/; scp -r folder user@<SERVER>:/tmp/; scp user@<SERVER>:/tmp/file.txt .

# Archive
tar -czvf backup.tar.gz /data; tar -xzvf backup.tar.gz

# Environment
env; echo $PATH $HOME $SHELL; export APP_ENV=production; unset APP_ENV; which python3

# System info
cat /etc/os-release; uname -r; uname -m; hostname

# Cron: minute hour day month weekday
crontab -e; crontab -l
0 2 * * * /backup.sh               # every day at 2 AM
```

| Log | Location |
| --- | --- |
| System | `/var/log/syslog` |
| Login / SSH | `/var/log/auth.log` |
| Package installs | `/var/log/apt/` |
| Nginx | `/var/log/nginx/access.log`, `error.log` |
| Kernel and services | `journalctl` |

## 3. Networking

| Term | Meaning |
| --- | --- |
| CIDR / Subnet | IP range (`/24` = 256 addresses, 251 usable in AWS) and a slice of a network |
| Gateway / NAT | Exit from a network / lets private machines reach the internet |
| DNS | Turns names into IP addresses |
| TCP / UDP | Reliable and ordered / faster, no delivery guarantee |
| Load balancer / Reverse proxy | Spreads traffic / sits in front of backends and routes to them |
| SSL/TLS | Encrypts traffic (HTTPS) |

```bash
ip a; ip link; ip route; hostname -I
ping -c 4 8.8.8.8; traceroute google.com
nslookup google.com; dig +short google.com
ss -tulpn                          # listening ports and processes
ss -tunap                          # all connections
nc -zv <HOST> 443                  # is this port reachable?
curl -I https://example.com        # headers and status code
curl -v http://example.com         # full conversation
```

HTTP codes: **200** OK · **301/302** redirect · **401** not logged in · **403** not allowed · **404** not found · **500** app error · **502** bad gateway · **503** no healthy backend · **504** backend timeout.

## 4. Bash scripting

```bash
#!/usr/bin/env bash
set -euo pipefail                  # stop on errors and unset variables
FIRST="${1:-nginx}"                # $1 = first argument, default nginx

check() {                          # a function
  systemctl is-active --quiet "$1"
}

for s in "$FIRST" docker; do       # a loop
  if check "$s"; then
    echo "$s is running"
  else
    echo "$s is DOWN" >&2
  fi
done
```

`$?` last exit code (0 = success) · `$@` all arguments · `$#` argument count. Run with `chmod +x check.sh && ./check.sh nginx`.

## 5. AWS

| Area | Services |
| --- | --- |
| Access and secrets | **IAM** permissions · **Secrets Manager** passwords and keys |
| Compute | **EC2** servers · **AMI** server image · **Auto Scaling** adds/removes servers |
| Network | **VPC** private network · **Subnet** public/private slice · **Internet Gateway** public access · **NAT Gateway** outbound only for private subnets · **Route Table** traffic paths |
| Firewalls | **Security Group** stateful, per instance · **NACL** stateless, per subnet · **WAF** web attacks |
| Storage and data | **S3** objects · **EBS** disks · **RDS** managed database |
| Traffic | **ALB** HTTP load balancer · **Route 53** DNS · **ACM** TLS certificates |
| Containers | **ECR** image registry · **EKS** managed Kubernetes |
| Watching | **CloudWatch** metrics and logs · **CloudTrail** API audit · **GuardDuty** threat detection |

```bash
aws configure                      # key, secret, region, json
aws sts get-caller-identity        # who am I?
aws configure get region
aws s3 ls; aws s3 cp file s3://<BUCKET>/; aws s3 sync ./dir s3://<BUCKET>/dir
aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,PublicIpAddress]' --output table
aws eks list-clusters
aws eks update-kubeconfig --region $AWS_REGION --name $CLUSTER
aws ecr create-repository --repository-name <APP>
aws ecr describe-repositories --region $AWS_REGION
aws ecr list-images --repository-name frontend --region $AWS_REGION
aws logs tail <LOG_GROUP> --follow
```

## 6. Git and GitHub

```bash
# Setup
git config --global user.name 'Your Name'
git config --global user.email 'you@example.com'
git config --global alias.st status; git config --list; git help commit

# Start
git init; git clone <URL>; git clone -b develop <URL>

# Daily work
git status -s
git add app.py; git add -A
git commit -m 'Add login feature'
git commit -am 'Fix bug'           # tracked files only
git commit --amend -m 'Better message'
git mv old new; git rm old.txt

# Look around
git log --oneline --graph --all
git log --author='Name' --since='2 weeks ago' -p
git diff; git diff --staged; git diff HEAD; git diff main develop
git show <COMMIT>; git blame app.py; git shortlog -sn
git rev-parse HEAD; git rev-parse --abbrev-ref HEAD

# Branches
git branch -a; git branch -r; git branch -vv
git switch -c feature-x            # older form: git checkout -b feature-x
git switch main; git switch --track origin/develop
git branch -m <NEW_NAME>; git branch -d feature-x   # -D forces delete

# Remotes
git remote -v; git remote add origin <URL>; git remote rename origin upstream; git remote remove upstream
git fetch --all --prune            # download only
git pull --rebase origin main      # download and replay your commits on top
git push -u origin feature-x; git push origin --delete feature-x
git push --force-with-lease        # ⚠️ never plain --force on shared branches

# Combine
git merge --no-ff feature-x; git merge --abort
git rebase main; git rebase -i HEAD~3; git rebase --continue|--skip|--abort
git cherry-pick <COMMIT>; git cherry-pick --continue|--abort

# Stash
git stash push -m 'WIP'; git stash list; git stash show 'stash@{0}'
git stash pop; git stash apply 'stash@{0}'; git stash drop 'stash@{0}'; git stash clear

# Tags
git tag -a v1.0 -m 'Release 1.0'; git show v1.0
git push origin v1.0; git push origin --tags
git tag -d v1.0; git push origin --delete v1.0

# Ignore and clean (.gitignore: .env, node_modules/, *.log, target/)
git check-ignore -v .env; git rm --cached .env; git rm -r --cached node_modules/
git clean -n                       # preview
git clean -fd                      # ⚠️ deletes untracked files and folders

# Extras
git worktree add ../feature feature-x; git worktree list; git worktree remove ../feature
git submodule add <URL> common; git submodule update --init
git archive --format=zip HEAD > project.zip
```

| I want to undo | Command | Effect |
| --- | --- | --- |
| Edits in a file | `git restore app.py` | ⚠️ edits are lost |
| A `git add` | `git restore --staged app.py` | Edits stay |
| Last commit, keep staged | `git reset --soft HEAD~1` | Rewrites history |
| Last commit, keep unstaged | `git reset HEAD~1` | Rewrites history |
| Last commit and its changes | `git reset --hard HEAD~1` | ⚠️ destroys uncommitted work too |
| A pushed commit | `git revert <COMMIT>` | New undo commit, safe for shared branches |
| A lost commit or branch | `git reflog`, then `git switch -c rescue <HASH>` | Recovers it |

**Merge conflict:** `git status` → edit the file and remove `<<<<<<<`, `=======`, `>>>>>>>` → `git add <FILE>` → `git commit`.

**Urgent production fix:** `git stash` → `git switch main` → `git pull` → `git switch -c hotfix` → fix, commit, push, open PR → `git switch <FEATURE>` → `git stash pop`.

## 7. Docker

```bash
docker pull nginx; docker images
docker build -t myapp:1.0 .
docker run -d --name web -p 8081:80 nginx      # host:container
docker ps -a; docker logs -f web; docker exec -it web sh; docker inspect web
docker stats; docker stop web; docker rm web; docker rmi nginx
docker network create appnet; docker volume create data
docker run -d --network appnet -v data:/var/lib/postgresql -e POSTGRES_PASSWORD=<PASSWORD> postgres:18
docker compose up -d; docker compose ps; docker compose logs -f; docker compose down
docker system df; docker system prune          # ⚠️ removes unused items

# Push to ECR
aws ecr get-login-password --region $AWS_REGION | docker login --username AWS --password-stdin $ECR
docker tag myapp:1.0 $ECR/myapp:1.0
docker push $ECR/myapp:1.0
```

Multi-stage Dockerfile (small final image, not running as root):

```dockerfile
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn -B package -DskipTests

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
USER 1000
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
```

## 8. Maven, SonarQube, Trivy

**Maven** builds Java apps from `pom.xml`. A **snapshot** is a development version, a **release** is a stable one.

```bash
mvn clean; mvn compile; mvn test; mvn package; mvn verify; mvn deploy
mvn -B clean package -DskipTests   # -B = no interactive prompts
mvn dependency:tree
```

**SonarQube** finds bugs, vulnerabilities and code smells. A **Quality Gate** decides whether the code may continue.

```bash
sudo sysctl -w vm.max_map_count=524288
docker run -d --name sonarqube -p 9000:9000 sonarqube:community   # first login admin/admin
mvn clean verify org.sonarsource.scanner.maven:sonar-maven-plugin:sonar -Dsonar.host.url=http://<IP>:9000 -Dsonar.token=<TOKEN>
```

**Trivy** finds known vulnerabilities (CVEs), secrets and bad configuration.

```bash
trivy image <IMAGE>
trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 <IMAGE>   # fail the build
trivy fs --scanners vuln,secret .
trivy config .                     # Dockerfile, Terraform, Kubernetes YAML
trivy repo <REPO_URL>
trivy k8s --report summary
```

⚠️ Trivy releases 0.69.4 to 0.69.6 were poisoned with credential-stealing malware in March 2026. Never use them, and pin CI actions by commit SHA.

## 9. Jenkins

**CI** = build and test every change. **CD** = deliver it automatically. A **Jenkinsfile** is the pipeline stored in Git; an **agent** is the machine that runs it.

```bash
sudo systemctl status jenkins; sudo journalctl -u jenkins -f
sudo cat /var/lib/jenkins/secrets/initialAdminPassword    # first login at http://<IP>:8080
```

Plugins: Pipeline: Stage View, Docker Pipeline, SonarQube Scanner, Job DSL. Store tokens under Manage Jenkins → Credentials, never in code. GitHub webhook URL: `http://<IP>:8080/github-webhook/`.

```groovy
pipeline {
  agent any
  environment {
    REGION = 'ap-south-1'
    REGISTRY = '<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com'
    IMAGE = "${REGISTRY}/myapp:${BUILD_NUMBER}"
  }
  stages {
    stage('Checkout') { steps { git branch: 'main', url: '<REPO_URL>' } }
    stage('Build and test') { steps { sh 'mvn -B clean verify' } }
    stage('SonarQube') {
      steps { withSonarQubeEnv('sonar') { sh 'mvn -B org.sonarsource.scanner.maven:sonar-maven-plugin:sonar' } }
    }
    stage('Quality gate') {  // needs a Sonar webhook to http://<IP>:8080/sonarqube-webhook/
      steps { timeout(time: 5, unit: 'MINUTES') { waitForQualityGate abortPipeline: true } }
    }
    stage('Docker build') { steps { sh 'docker build -t $IMAGE .' } }
    stage('Trivy scan') { steps { sh 'trivy image --severity HIGH,CRITICAL --exit-code 1 $IMAGE' } }
    stage('Push to ECR') {
      steps {
        sh 'aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $REGISTRY'
        sh 'docker push $IMAGE'
      }
    }
  }
}
// Deploy: commit the new image tag to your manifests repo and let Argo CD sync it.
```

## 10. Kubernetes

| Object | What it does |
| --- | --- |
| Cluster, control plane, worker node | The whole system, its manager, the machines running apps |
| Pod | Smallest unit, one or more containers |
| Deployment / ReplicaSet | Updates stateless apps / keeps the Pod count |
| StatefulSet / DaemonSet | Stable identity (databases) / one Pod per node (agents) |
| Job / CronJob | Run once / run on a schedule |
| Service / Ingress | Stable address for Pods / HTTP routing from outside |
| ConfigMap / Secret | Settings / sensitive values (base64 only, not encryption) |
| PV / PVC | Storage / a request for storage |
| Namespace / RBAC | Logical separation / who may do what |
| Liveness / Readiness probe | Restart if dead / send traffic only when ready |
| Requests / Limits / HPA | Reserved resources / maximum / auto-scaling |

```bash
kubectl config get-contexts; kubectl config current-context
kubectl config use-context <CONTEXT>
kubectl get nodes -o wide; kubectl get pods -A; kubectl get svc,deploy -n <NS>
kubectl create namespace prod
kubectl apply -f k8s/; kubectl delete -f k8s/
kubectl describe pod <POD> -n <NS>      # read the Events at the bottom
kubectl logs <POD> -n <NS> -f; kubectl logs <POD> -n <NS> --previous
kubectl exec -it <POD> -n <NS> -- sh
kubectl get events -n <NS> --sort-by=.lastTimestamp
kubectl create deployment nginx --image=nginx --replicas=5
kubectl scale deploy/nginx --replicas=3
kubectl set image deploy/nginx nginx=nginx:<TAG>
kubectl rollout status|history|undo|restart deploy/nginx   # pick one
kubectl expose deploy nginx --port=80 --type=LoadBalancer
kubectl port-forward svc/nginx 8082:80
kubectl autoscale deploy nginx --cpu-percent=70 --min=2 --max=10   # newer kubectl: --cpu=70%
```

A good Deployment and Service:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: {name: web, namespace: prod}
spec:
  replicas: 3
  selector: {matchLabels: {app: web}}
  template:
    metadata: {labels: {app: web}}
    spec:
      containers:
        - name: web
          image: <ECR_REGISTRY>/web:<TAG>
          ports: [{containerPort: 8080}]
          resources:
            requests: {cpu: 100m, memory: 128Mi}
            limits: {memory: 256Mi}
          readinessProbe: {httpGet: {path: /, port: 8080}}
          livenessProbe: {httpGet: {path: /, port: 8080}, initialDelaySeconds: 20}
---
apiVersion: v1
kind: Service
metadata: {name: web, namespace: prod}
spec:
  selector: {app: web}
  ports: [{port: 80, targetPort: 8080}]
```

## 11. Terraform

Creates infrastructure from code. **Provider** = plugin (AWS), **resource** = thing to create, **variable** / **output** = input / result, **data source** = read something existing, **module** = reusable block, **state** = record of what Terraform manages.

```bash
terraform init
terraform fmt -recursive; terraform validate
terraform plan -out=tfplan
terraform apply tfplan             # or: terraform apply -auto-approve
terraform output; terraform state list; terraform state show <ADDRESS>
terraform workspace new dev; terraform workspace select dev
terraform destroy                  # ⚠️ deletes everything managed here

# "Already exists" error: add the resource block, then import the real object
terraform import aws_iam_role.iam-role <ROLE_NAME>
terraform import aws_iam_instance_profile.instance-profile <PROFILE_NAME>
terraform import aws_iam_policy.eks_policy arn:aws:iam::<ACCOUNT_ID>:policy/eks_policy
```

Remote state with locking (Terraform 1.11+):

```hcl
terraform {
  backend "s3" {
    bucket       = "<STATE_BUCKET>"
    key          = "eks/terraform.tfstate"
    region       = "us-east-1"   # region of the bucket
    encrypt      = true
    use_lockfile = true
  }
}
```

## 12. Helm

Kubernetes package manager. **Chart** = package (`Chart.yaml`, `values.yaml`, `templates/`), **release** = an installed copy.

```bash
helm repo add <NAME> <URL>; helm repo update; helm repo list
helm search repo <WORD>; helm show values <CHART> > values.yaml
helm upgrade --install app ./chart -n prod --create-namespace -f values.yaml
helm list -A; helm status app -n prod; helm history app -n prod
helm rollback app 1 -n prod; helm uninstall app -n prod
helm get values app -n prod --all; helm get notes app -n prod; helm get all app -n prod
helm create mychart; helm lint mychart; helm template mychart
```

## 13. Argo CD (GitOps)

Git holds the desired state and Argo CD makes the cluster match it. **Sync** applies Git, **auto-sync** does it on every change, **self-heal** reverses manual edits.

```bash
kubectl create namespace argocd
# --server-side is required: some CRDs are too big for a normal apply
kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl get pods -n argocd

# Access: port-forward (private) or LoadBalancer (public)
kubectl port-forward svc/argocd-server -n argocd 8443:443
kubectl patch svc argocd-server -n argocd -p '{"spec":{"type":"LoadBalancer"}}'
kubectl get svc argocd-server -n argocd

# First password, user is admin
kubectl get secret argocd-initial-admin-secret -n argocd -o jsonpath='{.data.password}' | base64 -d; echo

# CLI
curl -sSL -o /tmp/argocd https://github.com/argoproj/argo-cd/releases/latest/download/argocd-linux-amd64
sudo install -m 555 /tmp/argocd /usr/local/bin/argocd
argocd login <ARGOCD_HOST> --username admin --insecure   # type the password at the prompt
argocd account update-password
argocd account get-user-info

# App
argocd app create project --repo https://github.com/gsharma1298/micro-service.git --path kubernetes-files --revision HEAD --dest-server https://kubernetes.default.svc --dest-namespace prod --sync-policy automated --self-heal --sync-option CreateNamespace=true
argocd app list; argocd app get project; argocd app sync project
argocd app history project; argocd app rollback project <ID>   # turn auto-sync off first

# Multi-cluster: Argo CD's own cluster is already registered
aws eks update-kubeconfig --region us-east-1 --name <SECOND_CLUSTER>
kubectl config get-contexts -o name
argocd cluster add <SECOND_CONTEXT>; argocd cluster list
```

## 14. Prometheus and Grafana

**Exporter** exposes metrics → **Prometheus** pulls and stores them → **Grafana** draws dashboards and alerts. **Alertmanager** routes Prometheus alerts. **Node Exporter** = machine CPU/RAM/disk; **kube-state-metrics** = Pod and Deployment status.

### A. On EKS (Helm)

```bash
git clone https://github.com/gsharma1298/Youtube.git && cd Youtube/eks_monitoring
terraform init && terraform plan && terraform apply -auto-approve
aws eks update-kubeconfig --region us-east-1 --name us-eks

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace
kubectl get pods,svc -n monitoring

# Grafana password (user admin)
kubectl get secret monitoring-grafana -n monitoring -o jsonpath='{.data.admin-password}' | base64 -d; echo
kubectl port-forward svc/monitoring-grafana -n monitoring 3000:80
# Or change the service to NodePort / LoadBalancer:
kubectl edit svc monitoring-grafana -n monitoring

# Metrics Server, needed for kubectl top (skip if already running)
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl top nodes; kubectl top pods -A

# Pod limit per node: a node can be full even with free CPU and RAM
kubectl get node <NODE> -o jsonpath='{.status.capacity.pods}{"\n"}'
kubectl get pods -A --field-selector spec.nodeName=<NODE> --no-headers | wc -l
```

The Prometheus data source is already set up in Grafana: `http://monitoring-kube-prometheus-prometheus.monitoring.svc.cluster.local:9090`.

### B. On a single EC2 server

```bash
# Node Exporter
cd /tmp
wget https://github.com/prometheus/node_exporter/releases/download/v1.11.1/node_exporter-1.11.1.linux-amd64.tar.gz
tar -xzf node_exporter-1.11.1.linux-amd64.tar.gz
sudo cp node_exporter-1.11.1.linux-amd64/node_exporter /usr/local/bin/
sudo useradd --no-create-home --shell /bin/false node_exporter

# Prometheus (keep the name lowercase everywhere; check for a newer release)
wget https://github.com/prometheus/prometheus/releases/download/v3.6.0/prometheus-3.6.0.linux-amd64.tar.gz
tar -xzf prometheus-3.6.0.linux-amd64.tar.gz
sudo cp prometheus-3.6.0.linux-amd64/prometheus prometheus-3.6.0.linux-amd64/promtool /usr/local/bin/
sudo useradd --no-create-home --shell /bin/false prometheus
sudo mkdir -p /etc/prometheus /var/lib/prometheus
sudo chown -R prometheus:prometheus /etc/prometheus /var/lib/prometheus
```

`/etc/systemd/system/node_exporter.service`

```ini
[Unit]
Description=Node Exporter
After=network-online.target
[Service]
User=node_exporter
ExecStart=/usr/local/bin/node_exporter
Restart=on-failure
[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/prometheus.service`

```ini
[Unit]
Description=Prometheus
After=network-online.target
[Service]
User=prometheus
ExecStart=/usr/local/bin/prometheus --config.file=/etc/prometheus/prometheus.yml --storage.tsdb.path=/var/lib/prometheus/
Restart=on-failure
[Install]
WantedBy=multi-user.target
```

`/etc/prometheus/prometheus.yml`

```yaml
global:
  scrape_interval: 15s
scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: ['localhost:9090']
  - job_name: node_exporter
    static_configs:
      - targets: ['localhost:9100']
```

```bash
promtool check config /etc/prometheus/prometheus.yml
sudo systemctl daemon-reload && sudo systemctl enable --now node_exporter prometheus
curl localhost:9100/metrics | head; curl localhost:9090/-/ready

# Grafana
sudo mkdir -p /etc/apt/keyrings
sudo wget -O /etc/apt/keyrings/grafana.asc https://apt.grafana.com/gpg-full.key
echo 'deb [signed-by=/etc/apt/keyrings/grafana.asc] https://apt.grafana.com stable main' | sudo tee /etc/apt/sources.list.d/grafana.list
sudo apt update && sudo apt install -y grafana
sudo systemctl enable --now grafana-server
```

In Grafana (`:3000`, admin/admin, change it): add data source `http://localhost:9090`, then import dashboard **1860**.

**Email alerts:** create a Google App Password (needs 2-Step Verification), edit `/etc/grafana/grafana.ini`, restart Grafana, then add and test an Email contact point.

```ini
[smtp]
enabled = true
host = smtp.gmail.com:587
user = <YOUR_GMAIL>
password = <APP_PASSWORD_WITHOUT_SPACES>
from_address = <YOUR_GMAIL>
startTLS_policy = MandatoryStartTLS
```

| Check | PromQL | Alert when |
| --- | --- | --- |
| CPU % | `100 - avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m]))*100` | above 70 for 5m |
| RAM % | `100*(1 - node_memory_MemAvailable_bytes/node_memory_MemTotal_bytes)` | above 70 for 5m |
| Disk % | `100*(1 - node_filesystem_avail_bytes{mountpoint="/"}/node_filesystem_size_bytes{mountpoint="/"})` | above 80 |
| Target down | `up == 0` | any result |
| Pod restarts | `increase(kube_pod_container_status_restarts_total[15m])` | above 3 |

```bash
sudo apt install -y stress-ng
stress-ng --cpu 0 --timeout 12m    # must exceed 10m: 5m average plus 5m wait
stress-ng --vm 1 --vm-bytes 70% --vm-keep --timeout 10m
watch -n 1 free -h
```

## 15. Velero backup for EKS (S3 + IRSA)

Backs up and restores Kubernetes objects and volumes. **IRSA** lets a Pod use an IAM role without stored keys: ServiceAccount → OIDC provider → IAM role → IAM policy.

```bash
export AWS_REGION=ap-south-1 CLUSTER=eks BUCKET=<BACKUP_BUCKET>
aws eks update-kubeconfig --name $CLUSTER --region $AWS_REGION

# CLI
VELERO_VERSION=v1.18.2
curl -LO https://github.com/velero-io/velero/releases/download/$VELERO_VERSION/velero-$VELERO_VERSION-linux-amd64.tar.gz
tar -xzf velero-$VELERO_VERSION-linux-amd64.tar.gz
sudo install velero-$VELERO_VERSION-linux-amd64/velero /usr/local/bin/velero

# Bucket (in us-east-1, leave out --create-bucket-configuration)
aws s3api create-bucket --bucket $BUCKET --region $AWS_REGION --create-bucket-configuration LocationConstraint=$AWS_REGION
aws s3api put-bucket-versioning --bucket $BUCKET --versioning-configuration Status=Enabled
eksctl utils associate-iam-oidc-provider --cluster $CLUSTER --region $AWS_REGION --approve
```

Save as `velero-policy.json`, replacing `<BACKUP_BUCKET>` twice:

```json
{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Resource": "*", "Action": ["ec2:DescribeVolumes", "ec2:DescribeSnapshots", "ec2:CreateTags", "ec2:CreateVolume", "ec2:CreateSnapshot", "ec2:DeleteSnapshot"]},
  {"Effect": "Allow", "Resource": "arn:aws:s3:::<BACKUP_BUCKET>/*", "Action": ["s3:GetObject", "s3:DeleteObject", "s3:PutObject", "s3:PutObjectTagging", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"]},
  {"Effect": "Allow", "Resource": "arn:aws:s3:::<BACKUP_BUCKET>", "Action": ["s3:ListBucket", "s3:GetBucketLocation"]}
]}
```

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
aws iam create-policy --policy-name velero-policy --policy-document file://velero-policy.json
# Creates the role WITH the OIDC trust policy
eksctl create iamserviceaccount --cluster $CLUSTER --region $AWS_REGION --namespace velero --name velero --role-name velero-role --role-only --attach-policy-arn arn:aws:iam::$ACCOUNT_ID:policy/velero-policy --approve

velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.14.0 --bucket $BUCKET --backup-location-config region=$AWS_REGION --snapshot-location-config region=$AWS_REGION --use-node-agent --no-secret --sa-annotations eks.amazonaws.com/role-arn=arn:aws:iam::$ACCOUNT_ID:role/velero-role --wait
kubectl get pods -n velero
velero backup-location get         # must say Available

# Test: back up, delete, restore
kubectl create deployment nginx --image=nginx --replicas=8
velero backup create first-backup --include-namespaces default --wait
velero backup get; velero backup describe first-backup --details; velero backup logs first-backup
kubectl delete deployment nginx
velero restore create restore-first --from-backup first-backup --wait
# Safer test: restore into another namespace
velero restore create restore-test --from-backup first-backup --namespace-mappings default:restore-test --wait
velero restore get; velero restore describe restore-test --details; kubectl get all -n restore-test

velero schedule create daily --schedule='0 2 * * *' --include-namespaces prod --ttl 168h
velero backup delete first-backup --confirm

# Fix a wrong bucket or region
kubectl edit backupstoragelocation default -n velero
kubectl rollout restart deployment/velero -n velero
```

## 16. Project runbook: e-commerce microservices on EKS

Repo: `https://github.com/gsharma1298/micro-service.git`. Your notes mix two regions and three app namespaces; this runbook uses `$AWS_REGION` and `prod`.

**Step 1. Infrastructure (from your laptop)**

```bash
git clone https://github.com/gsharma1298/micro-service.git && cd micro-service
aws configure && aws sts get-caller-identity   # use a limited IAM user, not root
cd s3-buckets && terraform init && terraform plan && terraform apply -auto-approve
cd ../terraform_main_ec2 && terraform init && terraform plan && terraform apply -auto-approve
terraform output; terraform state list
```

**Step 2. Jenkins server.** SSH in, install the tools from section 1, allow port 8080 from your IP only, and finish setup from section 9.

**Step 3. Jenkins credential and jobs.** Add a *Secret text* credential with ID `git-tokan` (keep the ID your Jenkinsfiles expect). Each job is *Pipeline script from SCM*, Git, the repo above, branch `*/master`.

| Order | Job | Script path | Run with |
| --- | --- | --- | --- |
| 1 | `ecr-terraform` | `ecr-terraform/ecr-jenkinfile` | Terraform action = apply |
| 2 | `eks-terraform` | `eks-terraform/eks-jenkinsfile` | Terraform action = apply |
| 3 | one per service | `jenkinsfiles/<SERVICE>-jenkinsfile` | Build |

Services: `emailservice`, `checkoutservice`, `recommendationservice`, `frontend`, `paymentservice`, `productcatalogservice`, `cartservice`, `loadgenerator`, `currencyservice`, `shippingservice`, `adservice`.

**Create all jobs at once:** Freestyle job → add the Git repo → build step *Process Job DSLs* → file `jobs/createPipelines.groovy` → build → approve under Manage Jenkins → In-process Script Approval.

```bash
# Point the Jenkinsfiles at your own fork
sed -i 's|https://github.com/gsharma1298/Microservices.git|<YOUR_REPO_URL>|g' jenkinsfiles/*
```

**Step 4. Check images and cluster**

```bash
aws ecr describe-repositories --region $AWS_REGION
aws ecr list-images --repository-name frontend --region $AWS_REGION
aws eks update-kubeconfig --region $AWS_REGION --name project-eks
kubectl get nodes; kubectl get namespaces
```

**Step 5. Deploy with Argo CD** (section 13): repo above, path `kubernetes-files`, revision `HEAD`, cluster `https://kubernetes.default.svc`, namespace `prod`, sync automatic. If the manifests hardcode another namespace, use that one.

```bash
kubectl get all -n prod
kubectl get svc -n prod            # copy the frontend EXTERNAL-IP / DNS name
kubectl edit svc frontend -n prod  # set type: LoadBalancer if it has none (commit it to Git, or self-heal reverts it)
```

**Step 6. Domain and HTTPS**

1. Route 53: create a public hosted zone, then copy its four nameservers to your domain registrar (for example Hostinger).
2. ACM: request a public certificate **in the load balancer’s region**, DNS validation, create the record, wait for *Issued*.
3. Install the AWS Load Balancer Controller (needs its own IRSA role) and expose the frontend with the Ingress below. A plain LoadBalancer Service does not create an ALB.
4. Route 53: create an **A record, Alias = Yes**, pointing to the ALB.
5. Test with `dig +short <DOMAIN>` and `curl -I https://<DOMAIN>` (expect 200).

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: frontend
  namespace: prod
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/certificate-arn: <ACM_CERT_ARN>
    alb.ingress.kubernetes.io/listen-ports: '[{"HTTP":80},{"HTTPS":443}]'
    alb.ingress.kubernetes.io/ssl-redirect: '443'
spec:
  ingressClassName: alb
  rules:
    - host: <DOMAIN>
      http:
        paths:
          - path: /
            pathType: Prefix
            backend: {service: {name: frontend, port: {number: 80}}}
```

**Step 7. Multi-region failover**

```text
                    Users
                      |
        Route 53 failover + health checks
            /                     \
  PRIMARY ap-south-1       SECONDARY us-east-1
  ALB -> EKS -> Pods       ALB -> EKS -> Pods
            \                     /
             Argo CD deploys to both
```

Build ECR images and a certificate for each region (or replicate ECR), create two alias records with **Failover** routing (Primary and Secondary), and enable health evaluation.

**Step 8. Clean up** ⚠️ EKS, NAT gateways and load balancers cost money even when idle.

```bash
argocd app delete project          # removes the app and its load balancers
kubectl get ingress,svc -A         # confirm no load balancers remain
terraform destroy                  # run in each Terraform folder, S3 state bucket last
```

## 17. Troubleshooting

Always check in this order: **status → events → logs → network → permissions**.

| Problem | Check | Usual fix |
| --- | --- | --- |
| Service will not start | `journalctl -u <SVC> -n 50` | Fix config, user or path |
| Disk full | `df -h; df -i; du -sh /var/*` | Remove old logs and images |
| Website unreachable | `ss -tulpn`, `curl localhost:<PORT>` | Security Group, firewall, wrong port |
| Jenkins: Docker permission denied | `groups jenkins` | Add to `docker` group, restart Jenkins |
| ECR: no basic auth credentials | Region and account in URL | Run the ECR login again |
| kubectl Unauthorized / wrong cluster | `aws sts get-caller-identity` | Update kubeconfig, grant EKS access entry |
| Pod Pending | `kubectl describe pod` | Resources, pod limit, PVC |
| ImagePullBackOff | Pod events | Image name, tag, region, ECR rights |
| CrashLoopBackOff | `kubectl logs --previous` | App error, env vars, probes |
| OOMKilled | `kubectl describe pod` | Raise memory limit or fix leak |
| Service has no endpoints | `kubectl get endpointslices -n <NS>` | Selector and labels must match |
| LoadBalancer stuck pending | `kubectl describe svc` | Subnet tags, IAM rights |
| Terraform state locked | Confirm nobody is applying | `terraform force-unlock <LOCK_ID>` |
| Argo CD CRD too long | Install output | Use `--server-side --force-conflicts` |
| Argo CD OutOfSync | `argocd app diff <APP>` | Commit the change to Git |
| `kubectl top` fails | `kubectl logs -n kube-system deploy/metrics-server` | Install or repair Metrics Server |
| Prometheus target DOWN | `curl <HOST>:<PORT>/metrics` | Exporter stopped or port blocked |
| Grafana shows No data | Data source, time range | Test the query in Explore |
| Email alert not sent | `journalctl -u grafana-server` | App Password, port 587 |
| Velero Unavailable | `velero backup-location get` | Bucket, region, role annotation |

## 18. Security checklist and interview answers

- Never put passwords, tokens or access keys in Git, Jenkinsfiles or notes. Use Jenkins Credentials or AWS Secrets Manager.
- Prefer IAM roles (EC2 role, IRSA) over long-lived access keys, and give least privilege.
- Open ports 22, 8080, 3000, 9090 and 9100 only to your own IP or private network.
- Scan code and images, pin versions, and do not run containers as root.
- Change default passwords and turn on MFA.

| Question | One-line answer |
| --- | --- |
| Git vs GitHub | Version control tool vs platform that hosts repositories |
| fetch vs pull | Download only vs download and integrate |
| merge vs rebase | Joins histories vs replays commits for a straight line |
| reset vs revert | Moves history vs adds a commit that undoes |
| Image vs container | Template vs running instance |
| Deployment vs StatefulSet | Interchangeable Pods vs stable identity and storage |
| Security Group vs NACL | Stateful on instances vs stateless on subnets |
| CI vs CD | Build and test each change vs deliver it automatically |
| What is GitOps? | Git is the source of truth and a tool syncs the cluster to it |

## 19. Video links from your roadmap

| Topic | Videos |
| --- | --- |
| Linux | [1](https://youtu.be/e01GGTKmtpc) · [2](https://youtu.be/Byx4sgLR88E) |
| Networking | [1](https://youtu.be/xN3BKHji12I) |
| Bash | [1](https://youtu.be/9Xl1ZTk3BQw) · [2](https://youtu.be/TtGM9GfBuok) |
| AWS | [video](https://youtu.be/N4sJj-SxX00) · [playlist](https://youtube.com/playlist?list=PL6XT0grm_TfgtwtwUit305qS-HhDvb4du) |
| Git | [1](https://youtu.be/AB3J8ufDYHQ) · [2](https://youtu.be/uwyP5SNlQAU) |
| Docker | [video](https://youtu.be/OhnTMWmfTBE) · [playlist](https://youtube.com/playlist?list=PL8p2I9GklV47v6WZTjHAqdsHxpTIpjRwn) |
| Maven | [1](https://youtu.be/-KqyFvEJYz0) |
| SonarQube | [1](https://youtu.be/r2UVTDpIUj8) |
| Trivy | [1](https://youtu.be/dwce6Yl9N9Q) |
| Jenkins | [1](https://youtu.be/XaSdKR2fOU4) · [2](https://youtu.be/NVaP8qtLm6Q) |
| Kubernetes | [playlist](https://youtube.com/playlist?list=PLY63ZQr2Y5BHkJJhwPjJuJ41CIyv3m7Ru) · [video](https://youtu.be/rBeyHDKLVqM) |
| Terraform | [1](https://youtu.be/S9mohJI_R34) |
| Helm | [1](https://www.youtube.com/live/6Yv3eGHFv2A) |
| Argo CD | [1](https://youtu.be/iGJxNtjj_VE) |
| Prometheus | [1](https://youtu.be/DXZUunEeHqM) |
| Grafana | [1](https://youtu.be/rt55FcSyl4o) |
