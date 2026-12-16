<#
.SYNOPSIS
  TownHall installer for Windows (PowerShell 5.1+ / PowerShell 7).

.EXAMPLE
  .\install.ps1
  .\install.ps1 -Domain yourdomain.com -Start
  $env:SEED_ADMIN_PASSWORD='...'; $env:SEED_MEMBER_PASSWORD='...'
  .\install.ps1 -Yes -DbHost db.internal

  Lists server requirements, checks Node/npm, asks for your MySQL 8
  database, header/footer layout and whether to install demo data,
  generates secrets, writes .env, runs npm ci,
  prisma migrate deploy, the seed (first run only) and the production
  build, and writes deploy\ snippets. No default passwords exist:
  seed passwords are prompted for, taken from the environment, or
  generated and shown once. See INSTALL.md.
#>
[CmdletBinding()]
param(
  [string]$Domain = $env:TOWNHALL_DOMAIN,
  [string]$BasePath = $env:TOWNHALL_BASE_PATH,
  [int]$Port = $(if ($env:PORT) { [int]$env:PORT } else { 3000 }),
  [ValidateSet('logo-left','centered-logo','stacked','logo-right')][string]$HeaderLayout = $env:TOWNHALL_HEADER_LAYOUT,
  [ValidateSet('standard','columns','centered','minimal')][string]$FooterLayout = $env:TOWNHALL_FOOTER_LAYOUT,
  [ValidateSet('yes','no')][string]$DemoData = $env:TOWNHALL_DEMO_DATA,
  [string]$DbHost = $(if ($env:TOWNHALL_DB_HOST) { $env:TOWNHALL_DB_HOST } else { '127.0.0.1' }),
  [int]$DbPort = $(if ($env:TOWNHALL_DB_PORT) { [int]$env:TOWNHALL_DB_PORT } else { 3306 }),
  [string]$DbName = $(if ($env:TOWNHALL_DB_NAME) { $env:TOWNHALL_DB_NAME } else { 'townhall' }),
  [string]$DbUser = $(if ($env:TOWNHALL_DB_USER) { $env:TOWNHALL_DB_USER } else { 'townhall' }),
  [string]$DbPassword = $env:TOWNHALL_DB_PASSWORD,
  [string]$AdminEmail = $(if ($env:SEED_ADMIN_EMAIL) { $env:SEED_ADMIN_EMAIL } else { 'admin@townhall.local' }),
  [switch]$Start, [switch]$Seed, [switch]$SkipSeed, [switch]$SkipBuild,
  [switch]$ForceEnv, [switch]$Yes, [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Say($m) { Write-Host "`n==> $m" }
function Run([string[]]$Cmd) {
  if ($DryRun) { Write-Host "[dry-run] $($Cmd -join ' ')" }
  else { & $Cmd[0] $Cmd[1..($Cmd.Length-1)]; if ($LASTEXITCODE -ne 0) { throw "Command failed: $($Cmd -join ' ')" } }
}
function New-Secret {
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes).Replace('+','-').Replace('/','_').TrimEnd('=')
}
function Prompt($Question, $Default) {
  if ($Yes) { return $Default }
  $ans = Read-Host "$Question [$Default]"
  if ([string]::IsNullOrWhiteSpace($ans)) { return $Default } else { return $ans }
}
function Env-Quote($Value) { return ($Value | ConvertTo-Json -Compress) }
function Prompt-Secret($Question) {
  if ($Yes) { return '' }
  $secure = Read-Host "$Question (leave empty to generate)" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secure.Dispose() }
}

if (-not (Test-Path package.json) -or -not (Test-Path prisma\schema.prisma)) {
  throw 'Run install.ps1 from inside the TownHall project folder.'
}

Say 'Server requirements'
Write-Host '  * Node.js 18.18+ (20 LTS recommended) with npm'
Write-Host '  * MySQL 8 database server + database/user that can create/alter tables'
Write-Host '  * Writable app folder, 2 GB+ free disk recommended'
Write-Host '  * Outbound internet for npm downloads; free TCP port for the app'
Say 'Checking prerequisites'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js not found. Install Node.js 20 LTS: https://nodejs.org' }
if (-not (Get-Command npm  -ErrorAction SilentlyContinue)) { throw 'npm not found (it ships with Node.js).' }
$nodeVer = (node -p 'process.versions.node')
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>18||(a===18&&b>=18)?0:1)'
if ($LASTEXITCODE -ne 0) { throw "Node.js $nodeVer is too old - TownHall needs 18.18+ (20 LTS recommended)." }
Write-Host "Node.js $nodeVer, npm $(npm --version)"

Write-Host 'Database: your own MySQL 8 server'
if (-not $HeaderLayout) { $HeaderLayout = 'logo-left'
  if (-not $Yes) { Write-Host 'Header layout: 1) Logo Left + Nav Right (default)  2) Centered Logo  3) Stacked  4) Logo Right + Nav Left'
    switch (Prompt 'Choose header layout (1-4)' '1') { '1'{$HeaderLayout='logo-left'} '2'{$HeaderLayout='centered-logo'} '3'{$HeaderLayout='stacked'} '4'{$HeaderLayout='logo-right'} default{throw 'Choose 1, 2, 3 or 4.'} } } }
if (-not $FooterLayout) { $FooterLayout = 'standard'
  if (-not $Yes) { Write-Host 'Footer layout: 1) Standard (default)  2) Columns  3) Centered  4) Minimal'
    switch (Prompt 'Choose footer layout (1-4)' '1') { '1'{$FooterLayout='standard'} '2'{$FooterLayout='columns'} '3'{$FooterLayout='centered'} '4'{$FooterLayout='minimal'} default{throw 'Choose 1, 2, 3 or 4.'} } } }
Write-Host "Header layout: $HeaderLayout; footer layout: $FooterLayout"
if (-not $DemoData -and -not $SkipSeed -and -not $Seed -and -not $Yes) {
  do { $DemoData = (Read-Host 'Install demo data? (yes/no)').ToLower() } while ($DemoData -notin @('yes','no'))
}
if ($DemoData -eq 'no') { $SkipSeed = $true }
if ($DemoData -eq 'yes') { $Seed = $true }

$adminPassword  = $env:SEED_ADMIN_PASSWORD
$memberPassword = $env:SEED_MEMBER_PASSWORD
$generated = @()

if ((Test-Path .env) -and -not $ForceEnv) {
  Say 'Existing .env found - keeping it (use -ForceEnv to rewrite)'
  Get-Content .env | ForEach-Object {
    if ($_ -match '^\s*([A-Z_]+)=(.*)$') {
      $v = $Matches[2].Trim('"')
      switch ($Matches[1]) {
        'PORT' { $Port = [int]$v }
        'SEED_ADMIN_EMAIL' { $AdminEmail = $v }
        'SEED_ADMIN_PASSWORD' { if (-not $adminPassword) { $adminPassword = $v } }
        'SEED_MEMBER_PASSWORD' { if (-not $memberPassword) { $memberPassword = $v } }
        'TOWNHALL_DOMAIN' { if ($v) { $Domain = $v } }
        'TOWNHALL_BASE_PATH' { if ($v) { $BasePath = $v } }
      }
    }
  }
} else {
  if (-not $Domain) { $Domain = Prompt 'Public domain (blank if none yet)' '' }
  $Port = [int](Prompt 'App port' $Port)
  $DbHost = Prompt 'MySQL host' $DbHost
  $DbPort = [int](Prompt 'MySQL port' $DbPort)
  $DbName = Prompt 'Database name' $DbName
  $DbUser = Prompt 'Database user' $DbUser
  if (-not $DbPassword) { $DbPassword = Prompt-Secret 'Database password' }
  if (-not $DbPassword) { throw 'Database needs a password. Create the database/user first - see INSTALL.md.' }
  $AdminEmail = Prompt 'Seeded ADMIN email' $AdminEmail
  if (-not $adminPassword)  { $adminPassword  = Prompt-Secret 'Seeded ADMIN password (min 8 chars)' }
  if (-not $memberPassword) { $memberPassword = Prompt-Secret 'Seeded member password (min 8 chars)' }
  if (-not $adminPassword)  { $adminPassword  = New-Secret; $generated += "ADMIN  $AdminEmail  $adminPassword" }
  if (-not $memberPassword) { $memberPassword = New-Secret; $generated += "MEMBER emily@townhall.local  $memberPassword" }
  if ($adminPassword.Length -lt 8 -or $memberPassword.Length -lt 8) {
    throw 'Seed passwords must be at least 8 characters.'
  }
  if ($BasePath -and $BasePath -notmatch '^/[A-Za-z0-9._~/-]+$') { throw 'Base path must look like /townhall/demo, or be blank.' }
  $BasePath = $BasePath.TrimEnd('/')
  if ($Domain -and $Domain -notmatch '^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$') { throw 'Enter a valid domain name, or leave it blank.' }
  if ($DbHost -notmatch '^[A-Za-z0-9._-]+$' -or $DbHost.StartsWith('-')) { throw 'Database host may contain only letters, numbers, dots, hyphens and underscores.' }
  if ($DbName -notmatch '^[A-Za-z0-9_]+$') { throw 'Database name may contain only letters, numbers and underscores.' }
  if ($DbUser -notmatch '^[A-Za-z0-9._-]+$' -or $DbUser.StartsWith('-')) { throw 'Database user may contain only letters, numbers, dots, hyphens and underscores.' }
  $enc = [uri]::EscapeDataString($DbPassword)
  $encUser = [uri]::EscapeDataString($DbUser)
  $zoomKey = "$(New-Secret)$(New-Secret)"
  Say 'Writing .env'
  if ($DryRun) {
    Write-Host "[dry-run] would write .env (DATABASE_URL=mysql://${DbUser}:****@${DbHost}:${DbPort}/$DbName, PORT=$Port)"
  } else {
    @"
# Written by install.ps1. Never commit this file.
DATABASE_URL="mysql://${encUser}:${enc}@${DbHost}:${DbPort}/$DbName"
PORT=$Port
TOWNHALL_DOMAIN=$(Env-Quote $Domain)
TOWNHALL_BASE_PATH=$(Env-Quote $BasePath)
SEED_ADMIN_EMAIL=$(Env-Quote $AdminEmail)
SEED_ADMIN_PASSWORD=$(Env-Quote $adminPassword)
SEED_MEMBER_PASSWORD=$(Env-Quote $memberPassword)
ZOOM_CONFIG_ENCRYPTION_KEY=$(Env-Quote $zoomKey)
TOTP_ENCRYPTION_KEY=$(Env-Quote $zoomKey)
NODE_ENV=production
"@ | Set-Content -Encoding utf8 .env
    try {
      $acl = Get-Acl .env
      $acl.SetAccessRuleProtection($true, $false)
      $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
      $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me,'FullControl','Allow')))
      Set-Acl .env $acl
    } catch { Write-Host 'Warning: could not restrict .env permissions; restrict it manually.' }
  }
}

Say 'Installing dependencies'
if (Test-Path package-lock.json) { Run @('npm','ci') } else { Run @('npm','install') }

Say 'Applying database migrations (prisma migrate deploy)'
Run @('npx','prisma','migrate','deploy')

$marker = '.townhall-installed'
$doSeed = (-not $SkipSeed) -and ($Seed -or -not (Test-Path $marker))
if ($doSeed -and (Test-Path $marker) -and $Yes -and $env:TOWNHALL_FORCE_SEED -ne '1') { throw 'Refusing to re-seed (destructive) non-interactively. Set TOWNHALL_FORCE_SEED=1 only if you intend to wipe TownHall tables.' }
if ($doSeed -and (Test-Path $marker) -and -not $Yes) {
  $confirm = Read-Host "Seeding WIPES all TownHall tables. Type 'seed' to continue"
  if ($confirm -ne 'seed') { $doSeed = $false; Write-Host 'Seed skipped.' }
}
if ($doSeed) {
  Say "Seeding sample data (admin: $AdminEmail)"
  if ($DryRun) { Write-Host '[dry-run] npm run db:seed (SEED_*_PASSWORD set)' }
  else {
    $env:SEED_ADMIN_EMAIL = $AdminEmail
    $env:SEED_ADMIN_PASSWORD = $adminPassword
    $env:SEED_MEMBER_PASSWORD = $memberPassword
    Run @('npm','run','db:seed')
    if (Test-Path .env) { (Get-Content .env | Where-Object { $_ -notmatch '^SEED_(ADMIN|MEMBER)_PASSWORD=' }) | Set-Content -Encoding utf8 .env }
  }
} else { Write-Host 'Seed skipped (already installed; use -Seed to re-seed destructively).' }

Say "Applying header/footer layout ($HeaderLayout / $FooterLayout)"
if ($DryRun) { Write-Host "[dry-run] save header_footer_layout header=$HeaderLayout footer=$FooterLayout" }
else {
  $env:HEADER_LAYOUT = $HeaderLayout; $env:FOOTER_LAYOUT = $FooterLayout
  node -e 'const { PrismaClient } = require("@prisma/client"); (async () => { const prisma = new PrismaClient(); const row = await prisma.siteSetting.findUnique({ where: { key: "header_footer_layout" } }).catch(() => null); let hf = {}; try { hf = JSON.parse(row?.value || "{}"); } catch {} const value = JSON.stringify({ navigation: "horizontal", ...hf, header: process.env.HEADER_LAYOUT, footer: process.env.FOOTER_LAYOUT, companyName: hf.companyName || "WebHosting.coop" }); await prisma.siteSetting.upsert({ where: { key: "header_footer_layout" }, create: { key: "header_footer_layout", value }, update: { value } }); await prisma.$disconnect(); console.log("Layout saved."); })().catch((e) => { console.error(e.message); process.exit(1); });'
  if ($LASTEXITCODE -ne 0) { throw 'Saving the layout failed.' }
}
if (-not $SkipBuild) { Say 'Building for production'; Run @('npm','run','build') }
if (-not $DryRun) { New-Item -ItemType File -Force $marker | Out-Null }

Say 'Writing deploy\ snippets (nginx, Caddy)'
if ($DryRun) { Write-Host '[dry-run] would write deploy\nginx-townhall.conf, deploy\Caddyfile.example' }
else {
  New-Item -ItemType Directory -Force deploy, public\uploads | Out-Null
  $serverName = if ($Domain) { $Domain } else { 'yourdomain.com' }
  @"
server {
    listen 80;
    server_name $serverName;
    client_max_body_size 64m;
    location / {
        proxy_pass http://127.0.0.1:$Port;
        proxy_http_version 1.1;
        proxy_set_header Host `$host;
        proxy_set_header X-Real-IP `$remote_addr;
        proxy_set_header X-Forwarded-For `$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto `$scheme;
    }
}
"@ | Set-Content -Encoding ascii deploy\nginx-townhall.conf
  @"
$serverName {
    reverse_proxy 127.0.0.1:$Port
    request_body {
        max_size 64MB
    }
}
"@ | Set-Content -Encoding ascii deploy\Caddyfile.example
}

if ($Start) {
  Say "Starting TownHall on port $Port"
  if ($DryRun) { Write-Host "[dry-run] PORT=$Port npm start" }
  else {
    $env:NODE_ENV = 'production'; $env:PORT = $Port
    Start-Process npm -ArgumentList @('start') -RedirectStandardOutput townhall.log -RedirectStandardError townhall.err.log -NoNewWindow
    foreach ($i in 1..30) {
      try {
        $r = Invoke-WebRequest "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 3
        Write-Host "Health check -> HTTP $($r.StatusCode) OK"; break
      } catch { Start-Sleep 2 }
    }
  }
}

Say 'TownHall install complete'
Write-Host "  Your domain: https://$(if ($Domain) {$Domain} else {'yourdomain.com' })/"
if ($Domain) { Write-Host "  Domain     : https://$Domain/ (after reverse proxy + HTTPS, see deploy\)" }
Write-Host "  Admin login: $AdminEmail (password you entered/generated); panel at /admin"
Write-Host "  Start: `$env:PORT=$Port; npm start   # your domain and /install, no port in the URL"
Write-Host '  Keep MySQL off the public internet; back up database + public\uploads together;'
Write-Host '  .env holds secrets - never commit it. Seed password lines are removed from .env automatically after seeding.'
if ($generated.Count) {
  Write-Host "`nGenerated seed passwords - save these now, shown only once :"
  $generated | ForEach-Object { Write-Host "  $_" }
}
