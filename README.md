<div align="center">
  <img src="public/assets/netflix-logo.png" alt="Netflix" width="150">

# Netflix Clone · AWS DevSecOps

**React + TypeScript** &nbsp; / &nbsp; **Spring Boot** &nbsp; / &nbsp; **PostgreSQL**

[Quick start](#quick-start) · [Architecture](#architecture) · [AWS guide](docs/aws.md) · [Troubleshooting](#troubleshooting)

</div>

Browse movies and TV shows, play TMDB trailers and choose a demo membership. Run the whole application locally with Docker Compose or deploy the same three application images to Amazon EKS through Jenkins.

## Architecture

[![Terraform infrastructure, Jenkins release pipeline and membership request flow](docs/architecture.svg)](docs/architecture.svg)

| Component | What it does |
| :--- | :--- |
| [Web](src) | NGINX serves React, proxies TMDB requests with a server-side key and routes membership requests. |
| [Catalog](apps/catalog) | Returns Standard and Premium plans and their prices in paise. |
| [Orders](apps/orders) | Checks prices with Catalog and saves each selection using a unique order ID. |
| [Database](db/schema.sql) | Stores orders in a local PostgreSQL volume or a private RDS instance on AWS. |

<details>
<summary><strong>Preview the browse page</strong></summary>

![Browse page with a featured title and movie rows](docs/home-page.png)

</details>

## Quick start

You need Docker Desktop with Linux containers, PowerShell and a [TMDB v3 API key](https://www.themoviedb.org/settings/api). No AWS account is required.

**1. Configure the key** from the repository root.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set `TMDB_V3_API_KEY=your_key` and save. Keep the key out of Git, browser variables and Docker build arguments.

**2. Start all four containers.**

```powershell
docker compose up -d --build --wait
docker compose ps
```

**3. Try a membership.** Open [localhost:8081/browse](http://localhost:8081/browse) → **avatar → Membership**. Choose a plan, close the dialog and reopen it. Your browser remembers the order ID. No payment is taken.

| Task | PowerShell command |
| :--- | :--- |
| Check TMDB connectivity | `curl.exe -fsS http://localhost:8081/tmdb/configuration` |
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

The [Jenkins pipeline](Jenkinsfile) tests both services, runs SonarQube, Trivy and OWASP checks, then builds and scans the web, catalog and orders images. Jenkins pushes all three to Docker Hub, deploys to [EKS](eks) and waits for all three rollouts. Gmail notifications are optional.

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
| Blank browse page | Check `/tmdb/configuration`. A 401 means the v3 key was rejected. Recreate the web container after changing it. |
| Membership unavailable | Run `docker compose logs catalog orders postgres`. On EKS check the database secret and Orders readiness. |
| PowerShell blocks local scripts | Run the reviewed script with `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\smoke.ps1` or substitute the database sync script. |
| Jenkins fails before pushing | Review the archived Trivy and Dependency-Check reports and the SonarQube quality gate. |

UI adapted from [Netflix Clone React TypeScript](https://github.com/crazy-man22/netflix-clone-react-typescript). This project uses the TMDB API but is not endorsed or certified by TMDB. It is not affiliated with Netflix.
