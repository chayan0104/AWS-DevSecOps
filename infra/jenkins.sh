#!/bin/bash
set -euo pipefail
dnf install -y git unzip fontconfig java-21-openjdk-headless
dnf module install -y nodejs:22/common
npm install -g yarn@1.22.22
curl -fsSL https://pkg.jenkins.io/rpm-stable/jenkins.repo -o /etc/yum.repos.d/jenkins.repo
dnf install -y jenkins
usermod -aG docker jenkins
systemctl enable jenkins
systemctl restart jenkins
curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o /tmp/aws.zip
unzip -q /tmp/aws.zip -d /tmp
/tmp/aws/install
version=$(curl -fsSL https://dl.k8s.io/release/stable.txt)
cd /tmp
curl -fsSLO "https://dl.k8s.io/release/$version/bin/linux/amd64/kubectl"
curl -fsSLO "https://dl.k8s.io/release/$version/bin/linux/amd64/kubectl.sha256"
echo "$(cat kubectl.sha256)  kubectl" | sha256sum -c -
install -m 0755 kubectl /usr/local/bin/kubectl
cat > /etc/yum.repos.d/trivy.repo <<'EOF'
[trivy]
name=Trivy
baseurl=https://aquasecurity.github.io/trivy-repo/rpm/releases/$basearch/
enabled=1
gpgcheck=1
gpgkey=https://aquasecurity.github.io/trivy-repo/rpm/public.key
EOF
dnf install -y trivy
echo 'vm.max_map_count=524288' > /etc/sysctl.d/90-sonar.conf
sysctl --system
docker run -d --restart unless-stopped --name sonar -p 127.0.0.1:9000:9000 \
  -v sonar_data:/opt/sonarqube/data -v sonar_extensions:/opt/sonarqube/extensions sonarqube:community
