function Get-PublicOrigin([string]$Value) {
    $text = $Value.Trim()
    if ($text -notmatch '://') { $text = 'https://' + $text }
    if ($text -notmatch '^https://([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}/?$') {
        throw 'Enter the HTTPS domain assigned to your ngrok account, without a path.'
    }
    return ([uri]$text).GetLeftPart([System.UriPartial]::Authority)
}

function Assert-ProjectLocation {
    $ids = @(& docker ps -aq --filter "label=com.docker.compose.project=$project")
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify Compose container ownership.' }
    $running = @()
    foreach ($id in $ids) {
        # No quoted dictionary key in a Go template: Windows PowerShell 5.1
        # strips embedded quotes when passing arguments to native executables.
        $labelsJson = & docker inspect --type container --format '{{json .Config.Labels}}' $id
        if ($LASTEXITCODE -ne 0) { throw "Docker could not inspect container $id. No containers were changed." }
        $labels = ($labelsJson -join [Environment]::NewLine) | ConvertFrom-Json -ErrorAction Stop
        $folder = $labels.'com.docker.compose.project.working_dir'
        if ([string]::IsNullOrWhiteSpace($folder)) { throw "No Compose working directory label on container $id. No containers were changed." }
        if ([IO.Path]::GetFullPath($folder).TrimEnd('\','/') -ne (Get-Location).Path.TrimEnd('\','/')) {
            $service = $labels.'com.docker.compose.service'
            if ($service -notin @('app','report-service','grafana','prometheus','ngrok')) {
                throw "Unknown service $service in $folder."
            }
            $status = & docker inspect --format '{{.State.Status}}' $id
            if ($LASTEXITCODE -ne 0) { throw "Cannot inspect $id" }
            if ($status -notin @('created','exited')) {
                Write-Host "Active project at $folder. Close its launcher to switch folders."
                $running += $id
            }
            Write-Host "Switching $service from $folder to $PWD"
            $id
        }
    }
    if ($running.Count) {
        if ((Read-Host 'Stop the old Docker containers and switch folders? [y/N]') -ne 'y') { throw 'Switch cancelled.' }
        & docker stop @running | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Cannot stop old containers.' }
    }
}
function Test-PublicHealth([string]$Origin) {
    for ($i = 0; $i -lt 10; $i++) {
        try {
            $health = Invoke-RestMethod "$Origin/api/health" -Headers @{'ngrok-skip-browser-warning'='1'} -TimeoutSec 5 -MaximumRedirection 0
            if ($health.ok -eq $true -and $health.storage -eq 'SQLite' -and $health.version -eq '2.0.0') { return $true }
        } catch {}
        Start-Sleep -Seconds 2
    }
    return $false
}

function Get-RequiredImage([string]$Image) {
    $cached = & { $ErrorActionPreference = 'Continue'; & docker image inspect --format '{{.Id}}' $Image 2>$null }
    if ($LASTEXITCODE -eq 0) { return }
    for ($attempt=1; $attempt -le 3; $attempt++) {
        Write-Host "Downloading $Image (attempt $attempt/3)"
        & docker pull $Image
        if ($LASTEXITCODE -eq 0) { return }
        if ($attempt -lt 3) { Start-Sleep -Seconds (2 * $attempt) }
    }
    throw "Could not download $Image after 3 attempts. Check Docker Desktop network/proxy, then retry. Volumes were not changed."
}
