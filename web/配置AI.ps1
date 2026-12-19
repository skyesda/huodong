$ErrorActionPreference='Stop'
$folder=Join-Path $env:LOCALAPPDATA 'EventDraft26'
$secret=Read-Host 'DeepSeek API key' -AsSecureString
try {
    if ($secret.Length -lt 16) { throw 'Please enter a valid API key.' }
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    ConvertFrom-SecureString -SecureString $secret | Set-Content -LiteralPath (Join-Path $folder 'deepseek.user') -Encoding Ascii
    Write-Host 'Saved for this Windows user. Restart the local application to use this key.'
} finally {
    $secret.Dispose()
}
