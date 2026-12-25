param(
    [ValidateSet('Local','Ngrok')][string]$Mode,
    [string]$PublicUrl,
    [switch]$ExportDatabase,
    [switch]$Rebuild,
    [switch]$NoBrowser,
    [int]$WatchPid,
    [long]$WatchStartTicks
)

$ErrorActionPreference = 'Stop'
$project = 'tdtu-drl-ver2'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
. (Join-Path $PSScriptRoot 'ngrok-launch.ps1')
. (Join-Path $PSScriptRoot 'ngrok-profile.ps1')
$env:COMPOSE_FILE = 'compose.yaml'
if ($Mode -eq 'Ngrok' -and $WatchPid) { $env:COMPOSE_FILE = 'compose.yaml;compose.ngrok.yaml' }
$env:COMPOSE_PATH_SEPARATOR = ';'
$envFile = Join-Path (Get-Location) '.env'

function Stop-Ver2 {
    if ($Mode -eq 'Ngrok') { & docker compose -p $project rm --stop --force ngrok | Out-Null }
    & docker compose -p $project stop grafana prometheus app report-service | Out-Null
}

if ($WatchPid) {
    # The watcher has its own hidden console and survives closing the launcher window.
    $launcher = Get-Process -Id $WatchPid -ErrorAction SilentlyContinue
    if ($launcher -and $launcher.StartTime.ToUniversalTime().Ticks -eq $WatchStartTicks) {
        $launcher.WaitForExit()
    }
    Stop-Ver2
    exit $LASTEXITCODE
}

function Get-ComposeConfig {
    $configuration = & docker compose -p $project config --format json
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the Docker Compose configuration.' }
    return ($configuration -join [Environment]::NewLine | ConvertFrom-Json)
}

function Edit-LaunchSettings($settings,$initialMode,$domain,$token) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $form = New-Object System.Windows.Forms.Form
    $form.Text = 'TDTU ĐRL – Cấu hình khởi chạy'
    $form.ClientSize = '580,275'
    $form.StartPosition = 'CenterScreen'
    $form.FormBorderStyle = 'FixedDialog'
    $form.MaximizeBox = $false
    $inputs = @{}
    $keys = @('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'COORDINATOR_EMAILS')
    for ($index = 0; $index -lt $keys.Length; $index++) {
        $key = $keys[$index]
        $label = New-Object System.Windows.Forms.Label
        $label.Text = $key
        $label.SetBounds(16, (18 + 60 * $index), 548, 18)
        $inputBox = New-Object System.Windows.Forms.TextBox
        $inputBox.SetBounds(16, (38 + 60 * $index), 548, 24)
        $inputBox.Text = [string]$settings.$key
        if ($key -eq 'GOOGLE_CLIENT_SECRET') { $inputBox.UseSystemPasswordChar = $true }
        $inputs[$key] = $inputBox
        $form.Controls.AddRange(@($label, $inputBox))
    }
    $localButton = New-Object System.Windows.Forms.RadioButton
    $localButton.Text = 'Local (localhost)'
    $localButton.SetBounds(16,194,190,26)
    $ngrokButton = New-Object System.Windows.Forms.RadioButton
    $ngrokButton.Text = 'ngrok (Internet / 4G / 5G)'
    $ngrokButton.SetBounds(215,194,300,26)
    $form.Controls.AddRange(@($localButton,$ngrokButton))
    $ngrokButton.Checked = $initialMode -eq 'Ngrok'
    $localButton.Checked = !$ngrokButton.Checked
    $extra = New-Object System.Windows.Forms.Panel
    $extra.SetBounds(0,226,580,115)
    $form.Controls.Add($extra)
    foreach ($item in @('Domain HTTPS','Authtoken ngrok')) {
        $y = if ($item -eq 'Domain HTTPS') {0} else {56}
        $label = New-Object System.Windows.Forms.Label
        $label.Text = $item
        $label.SetBounds(16,$y,548,18)
        $box = New-Object System.Windows.Forms.TextBox
        $box.SetBounds(16,($y+20),548,24)
        if ($y) {$box.UseSystemPasswordChar = $true; $box.Text = [string]$token}
        else {$box.Text = [string]$domain}
        $inputs[$item] = $box
        $extra.Controls.AddRange(@($label,$box))
    }
    $save = New-Object System.Windows.Forms.Button
    $save.Text = 'Lưu và chạy'
    $save.SetBounds(350, 228, 120, 30)
    $cancel = New-Object System.Windows.Forms.Button
    $cancel.Text = 'Hủy'
    $cancel.SetBounds(482, 228, 82, 30)
    $cancel.DialogResult = 'Cancel'
    $form.Controls.AddRange(@($save, $cancel))
    $form.AcceptButton = $save
    $form.CancelButton = $cancel
    $layout = {
        $on = $ngrokButton.Checked
        $extra.Visible = $on
        $save.Top = $cancel.Top = if ($on) {350} else {228}
        $form.ClientSize = New-Object Drawing.Size(580,($save.Top+48))
    }
    $ngrokButton.Add_CheckedChanged($layout)
    & $layout
    $save.Add_Click({
        if ($ngrokButton.Checked) {
            try {
                if ($settings.DEMO_ENABLED -eq 'true') {throw 'Chế độ ngrok cần đăng nhập Google. Hãy đặt DEMO_ENABLED=false.'}
                $null = Get-PublicOrigin $inputs['Domain HTTPS'].Text
                $entered = $inputs['Authtoken ngrok'].Text.Trim()
                if (!$entered -or $entered -match '\s') {throw 'Hãy nhập riêng chuỗi authtoken ngrok.'}
            } catch {[void][Windows.Forms.MessageBox]::Show($_.Exception.Message);return}
        }
        if ($settings.DEMO_ENABLED -eq 'true') {$form.DialogResult='OK';return}
        $client = $inputs.GOOGLE_CLIENT_ID.Text.Trim()
        $secret = $inputs.GOOGLE_CLIENT_SECRET.Text.Trim()
        $emails = @($inputs.COORDINATOR_EMAILS.Text.Split(',') | ForEach-Object { $_.Trim() })
        if ($client -notmatch '^[A-Za-z0-9._-]+$' -or $secret -notmatch '^[A-Za-z0-9._-]+$' -or
            @($emails | Where-Object { $_ -notmatch '^[A-Za-z0-9.!#%&*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' }).Count) {
            [void][System.Windows.Forms.MessageBox]::Show('Enter the Client ID, Client Secret and valid coordinator email(s). Separate email addresses with commas.', 'TDTU DRL')
            return
        }
        $form.DialogResult = 'OK'
    })
    try {
        if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { return $false }
        $content = [IO.File]::ReadAllText($envFile)
        $before = $content
        foreach ($key in $keys) {
            if ($settings.DEMO_ENABLED -eq 'true' -or $inputs[$key].Text.Trim() -ceq [string]$settings.$key) {continue}
            $value = $inputs[$key].Text.Trim()
            $pattern = "(?m)^[ \t]*(?:export[ \t]+)?$key[ \t]*=[^\r\n]*"
            $line = "$key='$value'"
            if ($content -match $pattern) {
                $content = [regex]::Replace($content, $pattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $line })
            } else {
                $content = $content.TrimEnd() + "`r`n$line`r`n"
            }
        }
        $tempFile = "$envFile.$PID.tmp"
        if ($content -cne $before) { try {
            [IO.File]::WriteAllText($tempFile, $content, (New-Object System.Text.UTF8Encoding($false)))
            [IO.File]::Replace($tempFile, $envFile, [NullString]::Value)
        } finally {
            if (Test-Path -LiteralPath $tempFile) { Remove-Item -LiteralPath $tempFile }
        }
        }
        if ($ngrokButton.Checked) {
            $origin = Get-PublicOrigin $inputs['Domain HTTPS'].Text
            $savedToken = $inputs['Authtoken ngrok'].Text.Trim()
            Save-NgrokProfile $envFile $origin $savedToken
            return @{Mode='Ngrok'; Domain=$origin; Token=$savedToken}
        }
        return @{Mode='Local'}
    } finally { $form.Dispose() }
}

$mutex = New-Object System.Threading.Mutex($false, 'Local\TDTU-DRL-ver2-Docker')
$hasLock = $false
$watcher = $null
try {
    try { $hasLock = $mutex.WaitOne(0) }
    catch [System.Threading.AbandonedMutexException] { $hasLock = $true }
    if (!$hasLock) {
        Write-Host 'Press Enter in the previous launcher. This window will continue automatically.'
        try { $hasLock = $mutex.WaitOne() }
        catch [System.Threading.AbandonedMutexException] { $hasLock = $true }
    }
    if (!(Test-Path -LiteralPath $envFile)) { Copy-Item -LiteralPath '.env.example' -Destination $envFile }
    if (!(Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Install Docker Desktop before running CHAY_APP.bat.' }
    & docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Open Docker Desktop and wait for the engine to start, then run CHAY_APP.bat again.' }

    $databaseFolder = Join-Path (Split-Path -Parent $PWD.Path) 'database'
    $databaseName = 'tdtu-drl-ver2.sqlite'
    $databaseFile = Join-Path $databaseFolder $databaseName
    $volume = 'tdtu-drl-ver2_ver2-data'
    if ($ExportDatabase) {
        & docker volume inspect $volume --format '{{.Name}}'
        if ($LASTEXITCODE -ne 0) { throw 'Real Docker volume unavailable.' }
        if (Test-Path -LiteralPath $databaseFile) { throw "Move the existing export first: $databaseFile" }
        [void][IO.Directory]::CreateDirectory($databaseFolder)
        & docker run --rm --network none -v "${volume}:/data" -v "${databaseFolder}:/out" -v "$($PWD.Path)/src:/tool:ro" node:24-bookworm-slim node /tool/copy-database.mjs "/data/$databaseName" "/out/$databaseName"
        if ($LASTEXITCODE -ne 0) { throw 'SQLite export failed.' }
        Write-Host "Saved $databaseFile"
        return
    }
    $previousContainers = @(Assert-ProjectLocation)
    Move-LegacyNgrokProfile $envFile
    $existingTunnel = & docker ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=ngrok'
    if ($existingTunnel) { throw 'An ngrok session is still running. Close the previous launcher before switching modes.' }
    $config = Get-ComposeConfig
    $settings = $config.services.app.environment
    $saved = @{}
    if ($Mode -ne 'Local') {
        try { $saved = Read-NgrokProfile $envFile }
        catch { Write-Warning 'Không đọc được cấu hình ngrok đã lưu. Chọn ngrok và nhập lại để thay thế.' }
    }
    if (!$PublicUrl) { $PublicUrl = $saved.Domain }
    $token = if ($saved.Token) {$saved.Token} else {$env:NGROK_AUTHTOKEN}
    if (!$Mode -or ($Mode -eq 'Ngrok' -and (!$PublicUrl -or !$token)) -or
        ($settings.DEMO_ENABLED -ne 'true' -and (!$settings.GOOGLE_CLIENT_ID -or !$settings.GOOGLE_CLIENT_SECRET -or !$settings.COORDINATOR_EMAILS))) {
        $choice = Edit-LaunchSettings $settings $Mode $PublicUrl $token
        if (!$choice) { return }
        $Mode = $choice.Mode
        if ($Mode -eq 'Ngrok') {$PublicUrl=$choice.Domain; $token=$choice.Token}
        $config = Get-ComposeConfig
        $settings = $config.services.app.environment
    }
    if ($settings.DEMO_ENABLED -ne 'true' -and (!$settings.GOOGLE_CLIENT_ID -or !$settings.GOOGLE_CLIENT_SECRET -or !$settings.COORDINATOR_EMAILS)) {
        throw 'Google OAuth settings are incomplete. Check .env and any environment overrides.'
    }
    $port = [int]$config.services.app.ports[0].published
    $url = "http://localhost:$port"
    if ($Mode -eq 'Ngrok') {
        if ($settings.DEMO_ENABLED -eq 'true') { throw 'Public access requires Google login. Set DEMO_ENABLED=false for this mode.' }
        $url = Get-PublicOrigin $PublicUrl
        $env:NGROK_AUTHTOKEN = $token
        $env:TDTU_PUBLIC_URL = $url
        $env:COMPOSE_FILE = 'compose.yaml;compose.ngrok.yaml'
        Write-Host "Google OAuth redirect URI: $url/auth/google/callback"
        if ($settings.GMAIL_CLIENT_ID) { Write-Host "Gmail client redirect URI: $url/auth/gmail/callback" }
    } elseif ($settings.BASE_URL -and ([uri]$settings.BASE_URL).Authority -ne "localhost:$port") {
        throw "BASE_URL must match $url. Check .env and the Google OAuth callback."
    }
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port is already in use. Stop the existing app before running this launcher."
    }
    foreach ($service in @('prometheus','grafana')) { Get-RequiredImage $config.services.$service.image }
    if ($Mode -eq 'Ngrok') { Get-RequiredImage (Get-ComposeConfig).services.ngrok.image }
    & docker compose -p $project build app report-service
    if ($LASTEXITCODE -ne 0) { throw 'Could not build the application and report service.' }
    if ((Test-Path -LiteralPath 'data-ver2/tdtu-drl-ver2.sqlite') -or (Test-Path -LiteralPath 'data-ver2-demo/tdtu-drl-ver2.sqlite')) {
        Write-Host 'Docker uses separate SQLite volumes. Existing databases on Windows are kept as-is.'
    }
    if ($settings.DEMO_ENABLED -ne 'true' -and (Test-Path -LiteralPath $databaseFile -PathType Leaf)) {
        & docker compose -p $project run --rm --no-deps -T -e TDTU_IMPORT=1 -v "${databaseFolder}:/seed:ro" app node src/copy-database.mjs "/seed/$databaseName" "/app/data-ver2/$databaseName"
        if ($LASTEXITCODE -ne 0) { throw 'Cannot initialize SQLite. Check the database file and volume.' }
    }
    foreach ($oldId in $previousContainers) {
        & docker rm $oldId
        if ($LASTEXITCODE -ne 0) { throw "Could not retire stopped container $oldId." }
    }
    $startTicks = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks
    $watchArgs = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -WatchPid $PID -WatchStartTicks $startTicks -Mode $Mode"
    $watcher = Start-Process -FilePath "$PSHOME\powershell.exe" -ArgumentList $watchArgs -WindowStyle Hidden -PassThru
    & docker compose -p $project up -d --no-build app prometheus grafana
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose could not start the application.' }

    $ready = $false
    for ($attempt = 0; $attempt -lt 30 -and !$ready; $attempt++) {
        try {
            $request = [Net.HttpWebRequest]::Create("http://127.0.0.1:$port/api/health")
            $request.Host = ([uri]$url).Authority
            $request.Timeout = 2000
            $response = $request.GetResponse()
            try {
                $reader = New-Object IO.StreamReader($response.GetResponseStream())
                $ready = [bool]($reader.ReadToEnd() | ConvertFrom-Json).ok
            } finally { $response.Dispose() }
        }
        catch { Start-Sleep -Milliseconds 600 }
    }
    if (!$ready) { throw 'TDTU DRL did not become ready. Check docker compose logs app.' }
    if ($Mode -eq 'Ngrok') {
        & docker compose -p $project up -d --no-deps ngrok
        if ($LASTEXITCODE -ne 0) { throw 'Could not start ngrok. Check Docker Desktop and image availability.' }
        if (!(Test-PublicHealth $url)) {
            & docker compose -p $project logs --tail 12 ngrok
            throw 'Public health check failed. Check the assigned domain, token, network and ngrok logs.'
        }
        Write-Host "Public health verified from this PC: $url/api/health"
        Write-Host 'Turn off Wi-Fi on your phone and open the HTTPS address using 4G/5G.'
    }
    Write-Host "TDTU DRL: $url"
    if (!$NoBrowser) { Start-Process $url }
    [void](Read-Host 'Press Enter to stop TDTU DRL')
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
} finally {
    if ($watcher) {
        Stop-Ver2
        Stop-Process -Id $watcher.Id -ErrorAction SilentlyContinue
    }
    if ($hasLock) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
