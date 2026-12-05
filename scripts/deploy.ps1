param(
  [Parameter(Mandatory = $true)][string]$Tag,
  [string]$RegistryId = $env:YC_REGISTRY_ID,
  [string]$ImageName = $env:YC_IMAGE_NAME,
  [string]$VpsHost = $env:DEPLOY_VPS_HOST,
  [string]$SshKey = $env:DEPLOY_SSH_KEY,
  [string]$AppDir = "app",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if (-not $RegistryId) {
  throw "RegistryId is required: pass -RegistryId or set YC_REGISTRY_ID."
}
if (-not $ImageName) {
  throw "ImageName is required: pass -ImageName or set YC_IMAGE_NAME."
}
if (-not $VpsHost) {
  throw "VpsHost is required: pass -VpsHost or set DEPLOY_VPS_HOST (example: root@203.0.113.10)."
}

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$appPath = Join-Path $projectRoot $AppDir
$archive = Join-Path $projectRoot "app.tgz"
$image = "cr.yandex/$RegistryId/${ImageName}:$Tag"

$sshOptions = @("-o", "StrictHostKeyChecking=accept-new")
if ($SshKey) {
  $sshOptions = @("-i", $SshKey, "-o", "IdentitiesOnly=yes") + $sshOptions
}

if ($DryRun) {
  Write-Host "DRY RUN: would refresh docker login on $VpsHost"
  Write-Host "DRY RUN: would pack $appPath to $archive"
  Write-Host "DRY RUN: would build and push $image on $VpsHost"
  Write-Host "DRY RUN: would verify image in registry $RegistryId"
  return
}

Push-Location $projectRoot
try {
  Write-Host "1/4: refreshing docker login on VPS (IAM token, not printed)..."
  $iam = (yc iam create-token).Trim()
  $iam | & ssh @sshOptions $VpsHost "tr -d '\r' | docker login --username iam --password-stdin cr.yandex"
  Remove-Variable iam

  Write-Host "2/4: packing $AppDir..."
  tar.exe -czf $archive --exclude node_modules --exclude .git -C $appPath .

  Write-Host "3/4: uploading and building on VPS..."
  & scp @sshOptions $archive "${VpsHost}:/root/app.tgz"
  [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot "remote-build.sh")) |
    & ssh @sshOptions $VpsHost "tr -d '\r' | bash -s -- $Tag $RegistryId $ImageName"

  Write-Host "4/4: verifying image in registry..."
  $images = yc container image list --registry-id $RegistryId --format json | ConvertFrom-Json
  $img = $images | Where-Object { $_.tags -contains $Tag } | Select-Object -First 1
  if (-not $img) { throw "image tag $Tag not found in registry" }

  Write-Host "OK: ${ImageName}:$Tag digest=$($img.digest)"
  Write-Host "Next: create a YC container revision with ${ImageName}:$Tag and the project env."
}
finally {
  Pop-Location
}
