function Get-NgrokEnvValue([string]$text,[string]$key) {
    $matchesFound = [regex]::Matches($text,"(?m)^[ \t]*(?:export[ \t]+)?"+$key+"[ \t]*=[ \t]*([^\r\n]*)")
    if ($matchesFound.Count -gt 1) {throw "Duplicate $key in .env"}
    if ($matchesFound.Count) {return $matchesFound[0].Groups[1].Value.Trim().Trim("'").Trim('"')}
}
function Save-NgrokProfile($file,$domain,[string]$value) {
    $domain = Get-PublicOrigin $domain
    if (!$value -or $value -match '[\s#$''"]') {throw 'Enter the ngrok authtoken only.'}
    $text = [IO.File]::ReadAllText($file)
    $nl = if ($text.Contains("`r`n")) {"`r`n"} else {"`n"}
    foreach ($entry in @{NGROK_DOMAIN=$domain; NGROK_AUTHTOKEN=$value}.GetEnumerator()) {
        $null = Get-NgrokEnvValue $text $entry.Key
        $pattern = "(?m)^[ \t]*(?:export[ \t]+)?"+$entry.Key+"[ \t]*=[^\r\n]*"
        $line = $entry.Key + '=' + $entry.Value
        if ([regex]::IsMatch($text,$pattern)) {$text=[regex]::Replace($text,$pattern,$line)}
        else {if ($text.Length -and !$text.EndsWith("`n")) {$text += $nl}; $text += $line+$nl}
    }
    $text = [regex]::Replace($text,'(?m)^[ \t]*(?:export[ \t]+)?NGROK_AUTHTOKEN_DPAPI[ \t]*=[^\r\n]*(?:\r?\n|$)','')
    $tmp="$file.$PID.tmp"
    try {
        [IO.File]::WriteAllText($tmp,$text)
        [IO.File]::Replace($tmp,$file,[NullString]::Value)
    } finally {if ([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}}
}

function Read-NgrokProfile($file) {
    $text=[IO.File]::ReadAllText($file)
    return @{Domain=(Get-NgrokEnvValue $text 'NGROK_DOMAIN');Token=(Get-NgrokEnvValue $text 'NGROK_AUTHTOKEN')}
}
function Move-LegacyNgrokProfile($file) {
    $text=[IO.File]::ReadAllText($file)
    $cipher=Get-NgrokEnvValue $text 'NGROK_AUTHTOKEN_DPAPI'
    $saved=Read-NgrokProfile $file
    $old="$file.ngrok-profile"
    if (!$cipher -and !$saved.Token -and [IO.File]::Exists($old)) {
        $record=[IO.File]::ReadAllText($old) | ConvertFrom-Json
        $cipher=$record.protectedToken
        if (!$saved.Domain){$saved.Domain=$record.domain}
    }
    if (!$cipher){return}
    if (!$saved.Token) {
        try {
            $secure=ConvertTo-SecureString -String $cipher -ErrorAction Stop
            try {$saved.Token=[Net.NetworkCredential]::new('', $secure).Password} finally {$secure.Dispose()}
        } catch {Write-Warning 'Old token could not be read by this Windows account. Enter NGROK_AUTHTOKEN in .env or in the ngrok form.';return}
    }
    Save-NgrokProfile $file $saved.Domain $saved.Token
}
