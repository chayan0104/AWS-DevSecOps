param([string]$Region = 'ap-south-1')
$ErrorActionPreference = 'Stop'
$db = terraform "-chdir=$PSScriptRoot/../infra" output -json database | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or !$db.endpoint) { throw 'Missing Terraform database output' }
$credential = aws secretsmanager get-secret-value --region $Region --secret-id $db.secret --query SecretString --output text | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or !$credential.password) { throw 'Cannot read RDS secret' }

# Send the password over stdin, never in command arguments or a checked-in manifest.
@{
    apiVersion = 'v1'
    kind = 'Secret'
    metadata = @{ name = 'orders-db'; namespace = 'netflix' }
    stringData = @{
        SPRING_DATASOURCE_URL = "jdbc:postgresql://$($db.endpoint)/orders?sslmode=require"
        SPRING_DATASOURCE_USERNAME = $credential.username
        SPRING_DATASOURCE_PASSWORD = $credential.password
    }
} | ConvertTo-Json | kubectl --context netflix-lab apply --server-side -f -
if ($LASTEXITCODE -ne 0) { throw 'Could not update orders-db' }
