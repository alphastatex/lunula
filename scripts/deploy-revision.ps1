param(
  [string]$ContainerName = "lunula",
  [string]$Image = "cr.yandex/crpas08h62b4vgfl7a23/lunula:h2",
  [string]$ServiceAccountId = "aje8fhviirs96mdk58ja",
  [string]$YdbEndpoint = "grpcs://ydb.serverless.yandexcloud.net:2135",
  [string]$YdbDatabase = "/ru-central1/b1gt4nu1avqqf74if9vo/etnon2em4t82k352q125",
  [string]$RelayBase = "https://79-137-205-109.sslip.io",
  [string]$MiniAppUrl = "https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/mini-app/",
  [string]$PublicOrigins = "https://alphastatex.github.io",
  [string]$VpsHost = "root@79.137.205.109",
  [string]$SshKey = "$env:USERPROFILE\.ssh\lunula_deploy_ed25519"
)

$ErrorActionPreference = "Stop"
$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$ssh = @("-i", $SshKey, "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=accept-new")

function Read-Plain([string]$prompt) {
  $sec = Read-Host -AsSecureString $prompt
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function New-Hex([int]$n = 32) {
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] $n
  $rng.GetBytes($bytes)
  (([BitConverter]::ToString($bytes)) -replace "-", "").ToLower()
}

function Get-RelayLunulaSecrets {
  $py = 'import json; d=json.load(open("/etc/telegram-relay/projects.json"))["lunula"]; print(d["token"]); print(d["signingSecret"])'
  $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($py))
  $out = @((& ssh @ssh $VpsHost "echo $b64 | base64 -d | python3" 2>$null))
  if ($out.Count -lt 2) { throw "relay read failed" }
  $token = ([string]$out[0]).Trim()
  $secret = ([string]$out[1]).Trim()
  if (-not ($token -match "^[0-9]+:[A-Za-z0-9_-]+$")) { throw "bad bot token from relay" }
  if (-not ($secret -match "^[0-9a-f]{64}$")) { throw "bad signing secret from relay" }
  return @{ Token = $token; Secret = $secret }
}

Push-Location $projectRoot
try {
  $relay = Get-RelayLunulaSecrets

  $chatId = Read-Host "TELEGRAM_CHAT_ID"
  if (-not $chatId) { throw "TELEGRAM_CHAT_ID is required" }
  $adminLogin = Read-Host "ADMIN_LOGIN (Enter = admin)"
  if (-not $adminLogin) { $adminLogin = "admin" }
  $adminPassword = Read-Plain "ADMIN password (hash only, not stored)"
  if (-not $adminPassword) { throw "empty admin password" }

  $env:LUNULA_ADMIN_PW = $adminPassword
  try {
    $adminHash = ([string](& node --input-type=module -e "import { hashPassword } from './app/src/auth.js'; process.stdout.write(hashPassword(process.env.LUNULA_ADMIN_PW));" 2>$null)).Trim()
  }
  finally {
    Remove-Item Env:LUNULA_ADMIN_PW -ErrorAction SilentlyContinue
  }
  if (-not ($adminHash -match "^scrypt:[0-9a-f]+:[0-9a-f]+$")) { throw "hash generation failed" }

  $sessionSecret = New-Hex 32
  $webhookSecret = New-Hex 32

  $envMap = [ordered]@{
    REPOSITORY = "ydb"
    YDB_ENDPOINT = $YdbEndpoint
    YDB_DATABASE = $YdbDatabase
    TELEGRAM_API_BASE = $RelayBase
    TELEGRAM_RELAY_PROJECT = "lunula"
    TELEGRAM_RELAY_SECRET = $relay.Secret
    TELEGRAM_BOT_TOKEN = $relay.Token
    TELEGRAM_CHAT_ID = $chatId
    MINI_APP_URL = $MiniAppUrl
    TELEGRAM_WEBHOOK_SECRET = $webhookSecret
    ADMIN_LOGIN = $adminLogin
    ADMIN_PASSWORD_HASH = $adminHash
    SESSION_SECRET = $sessionSecret
    COOKIE_SECURE = "true"
    WEB_BOOKING = "true"
    PUBLIC_ORIGINS = $PublicOrigins
    REMINDERS_INTERVAL_MS = "0"
  }
  $envString = ($envMap.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ","

  yc serverless container revision deploy `
    --container-name $ContainerName `
    --image $Image `
    --service-account-id $ServiceAccountId `
    --environment $envString `
    --memory 256m `
    --execution-timeout 30s `
    --concurrency 4

  yc serverless container allow-unauthenticated-invoke $ContainerName

  Write-Host "webhook secret is kept in this PowerShell session as `$webhookSecret"
  Write-Host "do not close this window before setWebhook"

  $healthUrl = "https://bbaeql16vgr6ak8jak7k.containers.yandexcloud.net/health"
  $ready = $false
  for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Seconds 5
    try {
      $h = Invoke-RestMethod $healthUrl -TimeoutSec 10
      if ($h.ok) { $h | ConvertTo-Json -Compress; $ready = $true; break }
    }
    catch {}
  }
  if (-not $ready) { Write-Host "health is not ready yet; check again later" }
}
finally {
  Pop-Location
}
