pipeline {
    agent any
    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 90, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }
    parameters {
        booleanParam(name: 'PUBLISH_ONLY', defaultValue: false, description: 'Publish scanned images for a separate Helm release; skip Kustomize deployment')
        string(name: 'IMAGE_REPO', defaultValue: '', description: 'Public Docker Hub repository: username/netflix')
        string(name: 'NOTIFY_EMAIL', defaultValue: '', description: 'Optional email recipient')
        string(name: 'AWS_REGION', defaultValue: 'ap-south-1')
    }
    stages {
        stage('GitHub checkout') {
            steps {
                deleteDir()
                checkout scm
                script {
                    if (!(params.IMAGE_REPO ==~ /[a-z0-9_-]+\/[a-z0-9._-]+/)) {
                        error 'Set IMAGE_REPO to your Docker Hub username/repository'
                    }
                    env.RELEASE = "${env.BUILD_NUMBER}-" + sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
                    env.KUBECONFIG = "${pwd(tmp: true)}/kubeconfig"
                    env.DOCKER_CONFIG = "${pwd(tmp: true)}/docker"
                }
                sh 'mkdir -p reports "$DOCKER_CONFIG"'
            }
        }
        stage('Test and package services') {
            steps {
                sh 'docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/workspace:Z" -w /workspace maven:3.9-eclipse-temurin-17 mvn -Dmaven.repo.local=/tmp/m2 -B -ntp clean package'
            }
        }
        stage('SonarQube') {
            steps {
                script {
                    def scanner = tool 'sonar-scanner'
                    withSonarQubeEnv('sonar') {
                        sh "\"${scanner}/bin/sonar-scanner\" -Dsonar.projectKey=netflix -Dsonar.sources=src,apps/catalog/src/main,apps/orders/src/main -Dsonar.java.binaries=apps/catalog/target/classes,apps/orders/target/classes -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=300"
                    }
                }
            }
        }
        stage('Trivy filesystem') {
            steps {
                sh 'trivy fs --scanners vuln,secret --exit-code 1 --severity CRITICAL --ignore-unfixed --output reports/trivy-fs.txt .'
            }
        }
        stage('OWASP Dependency-Check') {
            steps {
                dependencyCheck odcInstallation: 'dp-check', nvdCredentialsId: 'nvd-api-key',
                    additionalArguments: '--scan package.json --scan yarn.lock --scan apps/catalog/target/app.jar --scan apps/orders/target/app.jar --format XML --format HTML --out reports --failOnCVSS 9'
            }
            post {
                always { dependencyCheckPublisher pattern: 'reports/dependency-check-report.xml' }
            }
        }
        stage('Docker build and scan') {
            steps {
                sh '''
                    docker build --pull -t "$IMAGE_REPO:web-$RELEASE" .
                    for service in catalog orders; do
                        docker build --pull -f "apps/$service/Dockerfile" -t "$IMAGE_REPO:$service-$RELEASE" .
                    done
                    for service in web catalog orders; do
                        trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 --output "reports/trivy-$service.txt" "$IMAGE_REPO:$service-$RELEASE"
                    done
                '''
            }
        }
        stage('Push to Docker Hub') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker', usernameVariable: 'HUB_USER', passwordVariable: 'HUB_TOKEN')]) {
                    sh '''
                        set +x
                        printf %s "$HUB_TOKEN" | docker login --username "$HUB_USER" --password-stdin
                        trap 'docker logout' EXIT
                        for service in web catalog orders; do
                            docker push "$IMAGE_REPO:$service-$RELEASE"
                        done
                    '''
                }
            }
        }
        stage('Deploy to AWS EKS') {
            when { expression { !params.PUBLISH_ONLY } }
            steps {
                sh '''
                    set -eu
                    aws eks update-kubeconfig --region "$AWS_REGION" --name netflix-lab --kubeconfig "$KUBECONFIG"
                    cat >> eks/kustomization.yaml <<EOF
images:
  - {name: netflix-app, newName: "$IMAGE_REPO", newTag: "web-$RELEASE"}
  - {name: netflix-catalog, newName: "$IMAGE_REPO", newTag: "catalog-$RELEASE"}
  - {name: netflix-orders, newName: "$IMAGE_REPO", newTag: "orders-$RELEASE"}
EOF
                    kubectl -n netflix apply -k eks
                    for service in catalog orders netflix-app; do
                        kubectl -n netflix rollout status "deployment/$service" --timeout=5m
                    done
                    kubectl -n netflix get service netflix-app
                '''
            }
        }
    }
    post {
        always {
            archiveArtifacts artifacts: 'reports/**', allowEmptyArchive: true
            script {
                if (params.NOTIFY_EMAIL?.trim()) {
                    emailext to: params.NOTIFY_EMAIL,
                        subject: "${currentBuild.currentResult}: ${env.JOB_NAME} #${env.BUILD_NUMBER}",
                        body: "Build, scan reports and deployment output: ${env.BUILD_URL}"
                }
            }
        }
    }
}
