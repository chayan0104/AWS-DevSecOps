param([string]$BaseUrl = 'http://localhost:8081')
$ErrorActionPreference = 'Stop'
$plans = Invoke-RestMethod "$BaseUrl/api/plans"
if (!$plans[0].sku) { throw 'No plans returned' }
$url = "$BaseUrl/api/orders/$([guid]::NewGuid())"
$body = @{sku = $plans[0].sku} | ConvertTo-Json
foreach ($attempt in 1..2) {
    $order = Invoke-RestMethod $url -Method Put -ContentType 'application/json' -Body $body
    if ($order.sku -ne $plans[0].sku -or $order.priceCents -ne $plans[0].priceCents) {
        throw 'Order does not match catalog'
    }
}
$saved = Invoke-RestMethod $url
if (!$saved.id -or $saved.id -ne $order.id -or $saved.sku -ne $order.sku) { throw 'Order not persisted' }
"Membership verified: $($saved.sku) / $($saved.id)"
