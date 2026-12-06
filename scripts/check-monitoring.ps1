$ErrorActionPreference = 'Stop'
$prom = 'http://localhost:9090'
$graf = 'http://localhost:3000'
$targets = (Invoke-RestMethod "$prom/api/v1/targets").data.activeTargets
foreach ($job in @('app','report-service')) {
    $t = @($targets | Where-Object { $_.labels.job -eq $job })
    if ($t.Count -ne 1 -or $t[0].health -ne 'up') { throw "Prometheus target $job is not UP. Open $prom/targets" }
    Write-Host "Prometheus UP: $job -> $($t[0].scrapeUrl)"
}
$d = Invoke-RestMethod "$graf/api/dashboards/uid/tdtu-excel"
Write-Host "Grafana dashboard: $($d.dashboard.title)"
$query = [uri]::EscapeDataString('tdtu_report_exports_total{job="app"}')
$values = (Invoke-RestMethod "$graf/api/datasources/proxy/uid/tdtu-prom/api/v1/query?query=$query").data.result
if (@($values).Count -ne 2) { throw 'Grafana could not read both app export counters from Prometheus.' }
foreach ($v in $values) { Write-Host "$($v.metric.result): $($v.value[1])" }
