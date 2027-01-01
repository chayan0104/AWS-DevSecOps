<div align="center">
  <strong>SHOWSHELF</strong>

# ShowShelf · AWS DevSecOps

**React + TypeScript** &nbsp; / &nbsp; **Spring Boot** &nbsp; / &nbsp; **PostgreSQL**

[Quick start](#quick-start) · [Architecture](#architecture) · [AWS guide](docs/aws.md) · [DevSecOps interview cheat sheet](docs/devsecops-interview-cheatsheet.md) · [Troubleshooting](#troubleshooting)

</div>

Browse TV shows from the public TVMaze API and choose a demo membership. No API key is needed. Run the whole application locally with Docker Compose or deploy the same three application images to Amazon EKS through Jenkins.

## Architecture

[![Terraform infrastructure, Jenkins release pipeline and membership request flow](docs/architecture.svg)](docs/architecture.svg)

| Component | What it does |
| :--- | :--- |
| [Web](src) | NGINX serves the React app and routes membership requests. The browser calls TVMaze directly. |
| [Catalog](apps/catalog) | Returns Standard and Premium plans and their prices in paise. |
| [Orders](apps/orders) | Checks prices with Catalog and saves each selection using a unique order ID. |
| [Database](db/schema.sql) | Stores orders in a local PostgreSQL volume or a private RDS instance on AWS. |

<details>
<summary><strong>Preview the browse page</strong></summary>

![Browse page with a featured show and show rows](docs/home-page.png)

</details>

## Quick start

You need Docker Desktop with Linux containers and PowerShell. TVMaze is used without an API key. No AWS account is required.

**1. Start all four containers.** No external API credentials are needed.

The local Compose project is `showshelf`. The web container is `showshelf-web-1`; use `docker compose logs web` for its logs. AWS resource names are independent of Compose.

```powershell
docker compose up -d --build --wait
docker compose ps
```

**2. Try a membership.** Open [localhost:8081/browse](http://localhost:8081/browse) → **avatar → Membership**. Choose a plan, close the dialog and reopen it. Your browser remembers the order ID. No payment is taken.

| Task | PowerShell command |
| :--- | :--- |
| Check TVMaze connectivity | `curl.exe -fsS "https://api.tvmaze.com/shows?page=0"` |
| Create, retry and read a demo order | `./smoke.ps1` |
| Stop without deleting orders | `docker compose down` |

<details>
<summary><strong>Frontend development and API routes</strong></summary>

Leave Compose running. With Node 22, run `npx yarn@1.22.22 install --frozen-lockfile`, then `npm run dev`. Vite forwards membership requests to NGINX on port 8081.

| Method | Path | Result |
|---|---|---|
| GET | `/healthz` | NGINX availability |
| GET | `/api/plans` | Membership options |
| GET | `/api/orders/ready` | Orders and database readiness |
| PUT | `/api/orders/{uuid}` | Create or retry with `{"sku":"STANDARD"}` |
| GET | `/api/orders/{uuid}` | Saved order |

</details>

## AWS deployment

Terraform provisions one shared RHEL 9 t3.micro host for Jenkins and monitoring, plus EKS with Amazon Linux 2023 workers and Metrics Server. Each [application module](eks/modules) scales independently from 1 to 2 pods at a 70% CPU target. See [lab sizing and trade-offs](docs/aws.md#lab-sizing).

The [Jenkins pipeline](Jenkinsfile) tests both Java services, runs SonarQube, Trivy and OWASP checks, then builds, scans and publishes three images to Docker Hub. Choose **one** release path per namespace:

| Release path | Jenkins setting | Who deploys? |
|---|---|---|
| [Kustomize](docs/aws.md#kustomize-release) | `PUBLISH_ONLY=false` (default) | Jenkins applies the [root configuration](eks/kustomization.yaml) and waits for all three rollouts. |
| [Helm](docs/aws.md#helm-release) | `PUBLISH_ONLY=true` | An operator installs or upgrades the [chart](eks/helm/netflix) with the published tags. |

### Kubernetes layout

Each module contains a Deployment, Service, HorizontalPodAutoscaler and PodDisruptionBudget. The root sets the `netflix` namespace and rolling update policy for all three modules.

| Kustomize module | Deployment and Service | Docker tag example |
|---|---|---|
| [Web](eks/modules/web) | `netflix-app` · public LoadBalancer | `web-42-abc1234` |
| [Catalog](eks/modules/catalog) | `catalog` · internal ClusterIP | `catalog-42-abc1234` |
| [Orders](eks/modules/orders) | `orders` · internal ClusterIP | `orders-42-abc1234` |

Helm renders the same 12 objects from its own [templates](eks/helm/netflix/templates) and [values](eks/helm/netflix/values.yaml). Both paths rely on the same [bootstrap permissions](eks/bootstrap.yml) and pre-created runtime secrets.

### Deployment steps

| Step | Guide |
| :--- | :--- |
| **01 · Provision** | [Create EC2, EKS and RDS with Terraform](docs/aws.md#1-provision-infrastructure) |
| **02 · Release** | [Configure Jenkins, credentials and security gates](docs/aws.md#2-configure-jenkins-and-sonarqube) |
| **03 · Observe** | [Check availability and latency with Prometheus and Grafana](docs/aws.md#monitoring) |
| **04 · Clean up** | [Remove the load balancer and destroy the lab](docs/aws.md#cleanup) |

> [!WARNING]
> AWS resources incur charges. This demo uses public HTTP and unauthenticated orders. Use test data only.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Blank browse page | Check `https://api.tvmaze.com/shows?page=0` and inspect the browser network panel. TVMaze is called directly from the browser; check outbound DNS/network access and rate limiting. |
| Membership unavailable | Run `docker compose logs catalog orders postgres`. On EKS check the database secret and Orders readiness. |
| PowerShell blocks local scripts | Run the reviewed script with `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\smoke.ps1` or substitute the database sync script. |
| Jenkins fails before pushing | Review the archived Trivy and Dependency-Check reports and the SonarQube quality gate. |

ShowShelf has no runtime dependency on another streaming project. Its UI was initially adapted from [Netflix Clone React TypeScript](https://github.com/crazy-man22/netflix-clone-react-typescript). Show data comes from the public [TVMaze API](https://www.tvmaze.com/api), licensed CC BY-SA with attribution.
