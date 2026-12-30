<#
.SYNOPSIS
  TownHall installer for Windows (PowerShell 5.1+ / PowerShell 7).

.EXAMPLE
  .\install.ps1
  .\install.ps1 -Domain yourdomain.com -Start
  $env:SEED_ADMIN_PASSWORD='...'; $env:SEED_MEMBER_PASSWORD='...'
  .\install.ps1 -Yes -DbHost db.internal

  Lists server requirements, checks Node/npm, asks for your MySQL 8 /
  MariaDB 10.4+ database, header/footer layout and whether to install
  demo data, generates secrets, writes .env, runs npm ci
  --include=dev, prisma migrate deploy, the seed (only when demo data
  is explicitly chosen; non-interactive unspecified = no demo data),
  scripts/apply-install-settings.mjs (creates the admin account +
  default settings, also on a no-seed first install; on an upgrade
  re-run it never resets the admin password and only applies layout
  when explicitly requested) and the production build, scrubs seed
  passwords from .env, writes BOTH install markers (install.lock +
  .townhall-installed, the same markers the graphical installer uses,
  so a CLI re-run never wipes a graphical install), and writes
  deploy\ snippets. An existing .env is kept (only missing/blank keys
  are backfilled; existing secrets are never rotated) unless
  -ForceEnv is given. No default passwords exist: passwords are
  prompted for, taken from the environment, or generated and shown
  once. SMTP password comes from $env:SMTP_PASS or the prompt only,
  never a parameter. See INSTALL.md.
#>
[CmdletBinding()]
param(
  [string]$Domain = $env:TOWNHALL_DOMAIN,
  [string]$BasePath = $env:TOWNHALL_BASE_PATH,
  [string]$AppUrl = $(if ($env:APP_URL) { $env:APP_URL } elseif ($env:SITE_URL) { $env:SITE_URL } else { '' }),
  [string]$Port = $(if ($env:PORT) { $env:PORT } else { '3000' }),
  [ValidateSet('logo-left','centered-logo','stacked','logo-right')][string]$HeaderLayout = $(if ($env:TOWNHALL_HEADER_LAYOUT) { $env:TOWNHALL_HEADER_LAYOUT } else { $env:INSTALL_HEADER_LAYOUT }),
  [ValidateSet('standard','columns','centered','minimal')][string]$FooterLayout = $(if ($env:TOWNHALL_FOOTER_LAYOUT) { $env:TOWNHALL_FOOTER_LAYOUT } else { $env:INSTALL_FOOTER_LAYOUT }),
  [ValidateSet('yes','no')][string]$DemoData = $env:TOWNHALL_DEMO_DATA,
  [string]$DbHost = $(if ($env:TOWNHALL_DB_HOST) { $env:TOWNHALL_DB_HOST } else { '127.0.0.1' }),
  [string]$DbPort = $(if ($env:TOWNHALL_DB_PORT) { $env:TOWNHALL_DB_PORT } else { '3306' }),
  [string]$DbName = $(if ($env:TOWNHALL_DB_NAME) { $env:TOWNHALL_DB_NAME } else { 'townhall' }),
  [string]$DbUser = $(if ($env:TOWNHALL_DB_USER) { $env:TOWNHALL_DB_USER } else { 'townhall' }),
  [string]$DbPassword = $env:TOWNHALL_DB_PASSWORD,
  [switch]$DbSsl,
  [string]$AdminEmail = $(if ($env:SEED_ADMIN_EMAIL) { $env:SEED_ADMIN_EMAIL } elseif ($env:INSTALL_ADMIN_EMAIL) { $env:INSTALL_ADMIN_EMAIL } else { 'admin@townhall.local' }),
  [string]$AdminName = $env:INSTALL_ADMIN_NAME,
  [string]$SiteName = $env:INSTALL_SITE_NAME,
  [string]$CompanyName = $env:INSTALL_COMPANY_NAME,
  [string]$LogoUrl = $env:INSTALL_LOGO_URL,
  [string]$FooterLogoUrl = $env:INSTALL_FOOTER_LOGO_URL,
  [string]$SmtpHost = $env:SMTP_HOST,
  [string]$SmtpPort = $(if ($env:SMTP_PORT) { $env:SMTP_PORT } else { '587' }),
  [string]$SmtpUser = $env:SMTP_USER,
  [switch]$SmtpSecure,
  [string]$MailFrom = $(if ($env:MAIL_FROM) { $env:MAIL_FROM } else { $env:INSTALL_NOTIFICATION_FROM_EMAIL }),
  [string]$MailFromName = $(if ($env:MAIL_FROM_NAME) { $env:MAIL_FROM_NAME } elseif ($env:INSTALL_NOTIFICATION_FROM_NAME) { $env:INSTALL_NOTIFICATION_FROM_NAME } else { 'TownHall' }),
  [switch]$Start, [switch]$Seed, [switch]$SkipSeed, [switch]$SkipBuild,
  [switch]$ForceEnv, [switch]$Yes, [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$boundParams = $PSBoundParameters
if ($boundParams.ContainsKey('DbPassword')) {
  throw '-DbPassword is not accepted - pass the database password via the TOWNHALL_DB_PASSWORD environment variable or the prompt, never as a parameter (parameters leak into shell history and transcripts).'
}

# Normalize nulls from unset environment variables.
foreach ($name in @('Domain','BasePath','AppUrl','HeaderLayout','FooterLayout','DemoData',
                    'DbPassword','AdminName','SiteName','CompanyName','LogoUrl',
                    'FooterLogoUrl','SmtpHost','SmtpUser','MailFrom')) {
  if (-not (Get-Variable $name -ValueOnly)) { Set-Variable $name '' }
}
if ($env:TOWNHALL_DB_SSL -eq '1') { $DbSsl = $true }
$smtpSecureValue = ''
if ($SmtpSecure -or $env:SMTP_SECURE) { $smtpSecureValue = "$env:SMTP_SECURE"; if ($SmtpSecure) { $smtpSecureValue = '1' } }
$smtpPass = "$env:SMTP_PASS"   # env/prompt only - never a parameter
$adminPassword  = $(if ($env:SEED_ADMIN_PASSWORD) { $env:SEED_ADMIN_PASSWORD } else { "$env:INSTALL_ADMIN_PASSWORD" })
$memberPassword = "$env:SEED_MEMBER_PASSWORD"
$generated = @()
$backfill = [ordered]@{}
$script:seedPasswordsScrubbed = $false

# Which settings did the user explicitly give (parameter or env var)?
$explicit = @{
  Domain       = ($boundParams.ContainsKey('Domain') -or [bool]$env:TOWNHALL_DOMAIN)
  BasePath     = ($boundParams.ContainsKey('BasePath') -or [bool]$env:TOWNHALL_BASE_PATH)
  AppUrl       = ($boundParams.ContainsKey('AppUrl') -or [bool]$env:APP_URL -or [bool]$env:SITE_URL)
  Port         = ($boundParams.ContainsKey('Port') -or [bool]$env:PORT)
  HeaderLayout = ($boundParams.ContainsKey('HeaderLayout') -or [bool]$env:TOWNHALL_HEADER_LAYOUT -or [bool]$env:INSTALL_HEADER_LAYOUT)
  FooterLayout = ($boundParams.ContainsKey('FooterLayout') -or [bool]$env:TOWNHALL_FOOTER_LAYOUT -or [bool]$env:INSTALL_FOOTER_LAYOUT)
  DbHost       = ($boundParams.ContainsKey('DbHost') -or [bool]$env:TOWNHALL_DB_HOST)
  DbPort       = ($boundParams.ContainsKey('DbPort') -or [bool]$env:TOWNHALL_DB_PORT)
  DbName       = ($boundParams.ContainsKey('DbName') -or [bool]$env:TOWNHALL_DB_NAME)
  DbUser       = ($boundParams.ContainsKey('DbUser') -or [bool]$env:TOWNHALL_DB_USER)
  SmtpHost     = ($boundParams.ContainsKey('SmtpHost') -or [bool]$env:SMTP_HOST)
  SmtpPort     = ($boundParams.ContainsKey('SmtpPort') -or [bool]$env:SMTP_PORT)
  SmtpUser     = ($boundParams.ContainsKey('SmtpUser') -or [bool]$env:SMTP_USER)
  SmtpSecure   = ($boundParams.ContainsKey('SmtpSecure') -or [bool]$env:SMTP_SECURE)
  MailFrom     = ($boundParams.ContainsKey('MailFrom') -or [bool]$env:MAIL_FROM -or [bool]$env:INSTALL_NOTIFICATION_FROM_EMAIL)
  MailFromName = ($boundParams.ContainsKey('MailFromName') -or [bool]$env:MAIL_FROM_NAME -or [bool]$env:INSTALL_NOTIFICATION_FROM_NAME)
  AdminEmail   = ($boundParams.ContainsKey('AdminEmail') -or [bool]$env:SEED_ADMIN_EMAIL -or [bool]$env:INSTALL_ADMIN_EMAIL)
  AdminName    = ($boundParams.ContainsKey('AdminName') -or [bool]$env:INSTALL_ADMIN_NAME)
}

function Say($m) { Write-Host "`n==> $m" }
function Warn($m) { Write-Host "WARNING: $m" }
function Run([string[]]$Cmd) {
  if ($DryRun) { Write-Host "[dry-run] $($Cmd -join ' ')" }
  else {
    if ($Cmd.Length -gt 1) { & $Cmd[0] $Cmd[1..($Cmd.Length-1)] } else { & $Cmd[0] }
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $($Cmd -join ' ')" }
  }
}
function New-Secret {
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes).Replace('+','-').Replace('/','_').TrimEnd('=')
}
function Prompt($Question, $Default) {
  if ($Yes) { return $Default }
  if ($Default) { $ans = Read-Host "$Question [$Default]" } else { $ans = Read-Host $Question }
  if ([string]::IsNullOrWhiteSpace($ans)) { return $Default } else { return $ans }
}
function Prompt-Secret($Question, $Suffix = '(leave empty to generate)') {
  if ($Yes) { return '' }
  $secure = Read-Host "$Question $Suffix" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secure.Dispose() }
}
# dotenv-safe quoting. @next/env/dotenv only unescapes \$ (plus \n/\r
# in double quotes) - it does NOT unescape \\, \" or \`, so escaping
# those would corrupt the value the app reads. Pick a quote character
# the value does not contain and escape $ only; only a value that
# defeats all three quote styles (newline/CR plus quote characters)
# falls back to double quotes escaping $, newline, CR and ".
function Env-Quote($Value) {
  $v = "$Value"
  $escDollar = $v -creplace '\$', '\$$'
  if (-not $v.Contains('\') -and -not $v.Contains('"') -and -not $v.Contains('`') -and
      -not $v.Contains("`n") -and -not $v.Contains("`r")) {
    return '"' + $escDollar + '"'
  }
  if (-not $v.Contains("'") -and -not $v.Contains("`n") -and -not $v.Contains("`r")) {
    return "'" + $escDollar + "'"
  }
  if (-not $v.Contains('`') -and -not $v.Contains("`n") -and -not $v.Contains("`r")) {
    return '`' + $escDollar + '`'
  }
  $legacy = $escDollar -creplace '"', '\"' -creplace "`r", '\r' -creplace "`n", '\n'
  return '"' + $legacy + '"'
}
function Test-Email($Value) {
  return ("$Value" -match '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$')
}
function Test-AppUrl($Value, $BasePathValue) {
  # Absolute http(s), no credentials, no query/fragment, and the path
  # must equal the base path (blank path when the base path is blank),
  # or the app would generate URLs that do not match its routing.
  if ("$Value" -match '[?#]') { return $false }
  $uri = $null
  if (-not [uri]::TryCreate("$Value", [uriKind]::Absolute, [ref]$uri)) { return $false }
  $path = $uri.AbsolutePath.TrimEnd('/')
  return (($uri.Scheme -eq 'http' -or $uri.Scheme -eq 'https') -and $uri.Host -and
          -not $uri.UserInfo -and $path -ceq "$BasePathValue")
}
function Assert-Port($Label, $Value) {
  # Integer 1-65535; returns it as [int]. Port parameters are
  # [string] so param/env/.env/prompt values all get this clear
  # message instead of a binder conversion error.
  $s = "$Value".Trim()
  $n = [long]0
  if ($s -notmatch '^\d+$' -or -not [long]::TryParse($s, [ref]$n) -or $n -lt 1 -or $n -gt 65535) {
    throw "$Label must be an integer between 1 and 65535 (got '$Value')."
  }
  return [int]$n
}
function Assert-LogoUrl($Label, $Value) {
  # The app only honours an uploaded logo or the shipped defaults;
  # anything else is silently ignored there, so refuse it here.
  if (-not "$Value") { return }
  if (@('/images/app-logo.svg', '/images/app-logo-footer.svg') -ccontains "$Value") { return }
  if ("$Value" -cmatch '^/uploads/logo/([A-Za-z0-9._-]+)$' -and
      $Matches[1] -notin @('.', '..') -and "$Value".Length -le 500) { return }
  throw "$Label must be /uploads/logo/<file> or a shipped default (/images/app-logo.svg, /images/app-logo-footer.svg) (got '$Value')."
}
function Assert-Password($Label, $Value) {
  # At least 8 characters AND 8-72 bytes (bcrypt): a 2-emoji password
  # is 8 bytes but under 8 characters, and must fail here, not later.
  $chars = "$Value".Length
  $n = [Text.Encoding]::UTF8.GetByteCount("$Value")
  if ($chars -lt 8 -or $n -lt 8 -or $n -gt 72) {
    throw "$Label must be at least 8 characters and 8-72 bytes long (got $chars characters, $n bytes; bcrypt ignores anything past 72 bytes)."
  }
}
# Seeded demo accounts (prisma/seed.ts): the ADMIN email must not collide.
$demoEmails = @('sarah.lindqvist@example.com','marcus.webb@example.com',
  'priya.nair@example.com','diego.alvarez@example.com','emily@townhall.local',
  'tom.becker@example.com','aisha.rahman@example.com',
  'nora.fitzgerald@example.com','ken.watanabe@example.com')
function Assert-AdminEmail($Value, $Seed) {
  # The demo collision only exists when demo data will be seeded
  # (the graphical wizard allows a demo email on a no-demo install).
  if (-not (Test-Email $Value)) { throw "Enter a valid ADMIN email address (got '$Value')." }
  if ($Seed -and ($demoEmails -contains "$Value".ToLowerInvariant())) {
    throw "ADMIN email '$Value' is one of the seeded demo accounts - choose a different admin email, or install without demo data."
  }
}
function Ensure-Password($Value, $Label) {
  if ($Value) { return $Value }
  if ($DryRun) { return 'dry-run-placeholder' }
  $pw = New-Secret
  $script:generated += "$Label  $pw"
  return $pw
}
function Warn-Conflict($Flag, $ExplicitValue, $KeptValue, $EnvKey) {
  if ($ExplicitValue -and $KeptValue -and "$ExplicitValue" -ne "$KeptValue") {
    Warn "$Flag '$ExplicitValue' ignored - keeping $EnvKey='$KeptValue' from the existing .env (use -ForceEnv to rewrite .env)."
  }
}
# Kept .env wins (with a conflict warning); otherwise explicit
# parameter/env, then the old .env value as default, then fallback.
function Resolve-Kept($Flag, $IsExplicit, $ExplicitValue, $OldValue, $EnvKey, $Fallback) {
  if ($script:keepEnv -and $OldValue) {
    if ($IsExplicit) { Warn-Conflict $Flag $ExplicitValue $OldValue $EnvKey }
    return "$OldValue"
  }
  if ($IsExplicit) { return "$ExplicitValue" }
  if ($OldValue) { return "$OldValue" }
  return "$Fallback"
}
function Queue-Backfill($Key, $Value) { $script:backfill[$Key] = "$Value" }
function Write-EnvFile($Content) {
  # UTF-8 without BOM. Restrict the ACL on EVERY write (fresh,
  # backfill, scrub): a pre-existing permissive .env must not stay
  # readable by other local users after secrets are added.
  $envPath = Join-Path $PWD '.env'
  [IO.File]::WriteAllText($envPath, $Content, (New-Object Text.UTF8Encoding($false)))
  try {
    $acl = Get-Acl $envPath
    $acl.SetAccessRuleProtection($true, $false)
    $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me,'FullControl','Allow')))
    Set-Acl $envPath $acl
  } catch { Warn 'Could not restrict .env permissions; restrict it manually.' }
}
function Apply-Backfill {
  if ($script:backfill.Count -eq 0) { return }
  $keys = @($script:backfill.Keys) -join ' '
  if ($DryRun) {
    Write-Host "[dry-run] would backfill missing/blank .env keys (values not shown): $keys"
    return
  }
  Write-Host "Backfilling missing/blank .env keys: $keys"
  $lines = [System.Collections.ArrayList]@([IO.File]::ReadAllLines((Join-Path $PWD '.env')))
  foreach ($k in @($script:backfill.Keys)) {
    $line = "$k=$(Env-Quote $script:backfill[$k])"
    # dotenv is last-occurrence-wins, so replace the LAST matching line.
    $found = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
      if ($lines[$i] -match "^\s*(?:export\s+)?$k\s*=") { $found = $i }
    }
    if ($found -ge 0) { $lines[$found] = $line } else { [void]$lines.Add($line) }
  }
  Write-EnvFile (($lines -join "`n") + "`n")
}
$script:installLockHeld = $false
function Acquire-InstallLock {
  # Cross-process install lock shared with the graphical installer
  # and install.sh: two installers must never run over each other.
  # A lock older than 2 hours is stale (crashed install) and is
  # replaced. Dry-run changes nothing, so it takes no lock.
  if ($DryRun) { return }
  $lockPath = Join-Path $PWD '.townhall-installing'
  $script:installLockOwner = [Guid]::NewGuid().ToString('N')
  if (Test-Path $lockPath) {
    if ((Get-Item $lockPath).LastWriteTime -lt (Get-Date).AddHours(-2)) {
      # Atomic claim of the stale lock: only one contender's move wins.
      try { Move-Item $lockPath "$lockPath.stale-$PID" -ErrorAction Stop
            Remove-Item "$lockPath.stale-$PID" -Force -ErrorAction SilentlyContinue }
      catch { }
    } else {
      throw 'Another TownHall installation is already running (.townhall-installing exists). Wait for it to finish; if it crashed, delete .townhall-installing and re-run (a lock older than 2 hours is treated as stale automatically).'
    }
  }
  try {
    $fs = [IO.File]::Open($lockPath, [IO.FileMode]::CreateNew)
    $bytes = [Text.Encoding]::UTF8.GetBytes("$PID $script:installLockOwner $([DateTime]::UtcNow.ToString('o'))`n")
    $fs.Write($bytes, 0, $bytes.Length); $fs.Close()
  } catch {
    throw 'Another TownHall installation is already running (.townhall-installing exists). Wait for it to finish, then re-run.'
  }
  $script:installLockHeld = $true
}
function Release-InstallLock {
  if ($script:installLockHeld) {
    $lockPath = Join-Path $PWD '.townhall-installing'
    try {
      if ((Get-Content $lockPath -Raw) -match $script:installLockOwner) {
        Remove-Item $lockPath -Force -ErrorAction SilentlyContinue
      }
    } catch { }
    $script:installLockHeld = $false
  }
}
function Scrub-SeedPasswords {
  # The seed passwords must not sit in .env - scrubbed on success AND
  # on failure (the try/finally around the main body). Rewriting the
  # same path preserves the ACL.
  if ($script:seedPasswordsScrubbed) { return }
  $script:seedPasswordsScrubbed = $true
  if (-not (Test-Path .env)) { return }
  if ($DryRun) {
    Write-Host '[dry-run] would remove SEED_ADMIN_PASSWORD/SEED_MEMBER_PASSWORD lines from .env'
    return
  }
  $kept = [IO.File]::ReadAllLines((Join-Path $PWD '.env')) |
    Where-Object { $_ -notmatch '^\s*(?:export\s+)?SEED_(ADMIN|MEMBER)_PASSWORD=' }
  Write-EnvFile (($kept -join "`n") + "`n")
}
function Write-Markers {
  # BOTH markers, same JSON shape as the graphical installer, so either
  # installer recognises the other's install as already-installed.
  if ($DryRun) {
    Write-Host '[dry-run] would write install.lock (installedAt/domain/basePath/port) and .townhall-installed'
    return
  }
  $lock = [ordered]@{
    installedAt = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'")
    domain = $Domain; basePath = $BasePath; port = [int]$Port
  }
  [IO.File]::WriteAllText((Join-Path $PWD 'install.lock'),
    (($lock | ConvertTo-Json) + "`n"), (New-Object Text.UTF8Encoding($false)))
  New-Item -ItemType File -Force .townhall-installed | Out-Null
}
function Set-InstallEnv($Name, $Value) {
  if ([string]::IsNullOrEmpty("$Value")) {
    [Environment]::SetEnvironmentVariable($Name, $null)
  } else {
    [Environment]::SetEnvironmentVariable($Name, "$Value")
  }
}
function Get-RedirectLocation($Response) {
  if (-not $Response) { return '' }
  try { $loc = $Response.Headers['Location']; if ($loc) { return [string]$loc } } catch { }
  try { $loc = $Response.Headers.Location; if ($loc) { return [string]$loc } } catch { }
  return ''
}
function Health-Check {
  $url = "http://127.0.0.1:$Port$BasePath/"
  Write-Host "Health check $url"
  $status = 0
  foreach ($i in 1..30) {
    $status = 0; $location = ''
    try {
      $r = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3 -MaximumRedirection 0
      $status = [int]$r.StatusCode
      $location = Get-RedirectLocation $r
    } catch {
      $resp = $_.Exception.Response
      if ($resp) {
        $status = [int]$resp.StatusCode
        $location = Get-RedirectLocation $resp
      }
    }
    if ($location -match '^([^?#]*/)?install([/?#]|$)') {
      throw "Health check FAILED: $url redirects to $location - the app still thinks TownHall is not installed (install.lock not seen by the running server, or the wrong app folder/port). Check that install.lock exists in $PWD and restart the app."
    }
    if ($status -in @(200,301,302,307,308)) {
      Write-Host "Health check -> HTTP $status OK"
      return
    }
    Start-Sleep 2
  }
  Warn "App did not answer on port $Port yet (last HTTP $status). Check the process/logs."
}

# Main body in try/finally so seed passwords are scrubbed from .env
# on failure as well as success (see the finally at the end). A
# dry-run changes nothing, and the success path scrubs explicitly.
try {

# ------------------------------------------- early validation (param/env)
# Normalize layout/demo values to lowercase (so -HeaderLayout
# LOGO-LEFT works) and validate env-sourced values, which bypass
# ValidateSet, before prompting, writing or migrating.
$HeaderLayout = "$HeaderLayout".ToLowerInvariant()
$FooterLayout = "$FooterLayout".ToLowerInvariant()
$DemoData = "$DemoData".ToLowerInvariant()
if ($HeaderLayout -and $HeaderLayout -notin @('logo-left','centered-logo','stacked','logo-right')) {
  throw '-HeaderLayout must be logo-left, centered-logo, stacked or logo-right.'
}
if ($FooterLayout -and $FooterLayout -notin @('standard','columns','centered','minimal')) {
  throw '-FooterLayout must be standard, columns, centered or minimal.'
}
if ($DemoData -and $DemoData -notin @('yes','no')) {
  throw '-DemoData must be yes or no.'
}
$Port = Assert-Port '-Port' $Port
$DbPort = Assert-Port '-DbPort' $DbPort
$SmtpPort = Assert-Port '-SmtpPort' $SmtpPort
Assert-LogoUrl '-LogoUrl' $LogoUrl
Assert-LogoUrl '-FooterLogoUrl' $FooterLogoUrl

if (-not (Test-Path package.json) -or -not (Test-Path prisma\schema.prisma)) {
  throw 'Run install.ps1 from inside the TownHall project folder.'
}

# TownHall banner in townhall.software colours (brand blue/amber).
Write-Host 'TownHall ' -ForegroundColor Blue -NoNewline
Write-Host 'Installer' -ForegroundColor DarkYellow -NoNewline
Write-Host ' - democratic governance for member organizations (townhall.software)'

Say 'Server requirements'
Write-Host '  * Node.js 18.18+ or 19.8+ or 20+ (19.0-19.7 excluded; 20 LTS recommended) with npm'
Write-Host '  * MySQL 8 or MariaDB 10.4+ database server + database/user that can create/alter tables'
Write-Host '  * Writable app folder, 2 GB+ free disk recommended'
Write-Host '  * Outbound internet for npm downloads; free TCP port for the app'
Say 'Checking prerequisites'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js not found. Install Node.js 20 LTS (18.18+, 19.8+ or 20+ required; 19.0-19.7 excluded): https://nodejs.org' }
if (-not (Get-Command npm  -ErrorAction SilentlyContinue)) { throw 'npm not found (it ships with Node.js).' }
$nodeVer = (node -p 'process.versions.node')
# Next.js 15 engines: ^18.18.0 || ^19.8.0 || >=20.0.0 - 19.0-19.7 rejected.
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit((a===18&&b>=18)||(a===19&&b>=8)||a>=20?0:1)'
if ($LASTEXITCODE -ne 0) { throw "Node.js $nodeVer is not supported - TownHall needs 18.18+, 19.8+ or 20+ (19.0-19.7 are excluded; 20 LTS recommended)." }
Write-Host "Node.js $nodeVer, npm $(npm --version)"
Write-Host 'Database: your own MySQL 8 or MariaDB 10.4+ server'

# Either marker = already installed (graphical installer writes
# install.lock; older CLI installs wrote .townhall-installed).
$alreadyInstalled = (Test-Path install.lock) -or (Test-Path .townhall-installed)
if ($alreadyInstalled) {
  $markers = @()
  if (Test-Path install.lock) { $markers += 'install.lock' }
  if (Test-Path .townhall-installed) { $markers += '.townhall-installed' }
  Write-Host "Existing TownHall install detected ($($markers -join ' ')) - running as an upgrade:"
  Write-Host '  no seed/wipe, admin password unchanged, layout kept unless explicitly given.'
}

# -SkipBuild on a first install would write install markers for an
# app that has never been built; only allow it with an existing build.
if ($SkipBuild -and -not $alreadyInstalled -and -not (Test-Path '.next\BUILD_ID')) {
  throw '-SkipBuild cannot be used on a first install unless a production build already exists (.next\BUILD_ID not found). Re-run without -SkipBuild so the app is built before the install markers are written.'
}
if ($SkipBuild -and $alreadyInstalled -and -not (Test-Path '.next\BUILD_ID')) {
  Warn '-SkipBuild given but no production build found (.next\BUILD_ID missing) - the app will not start until you run: npm run build'
}

# ------------------------------------------------------------- seed decision
if ($DemoData -eq 'no') { $SkipSeed = $true }
if ($DemoData -eq 'yes') { $Seed = $true }
if (-not $DemoData -and -not $SkipSeed -and -not $Seed -and -not $alreadyInstalled -and -not $Yes) {
  do { $DemoData = (Read-Host 'Install demo data? (yes/no)').ToLower() } while ($DemoData -notin @('yes','no'))
  if ($DemoData -eq 'no') { $SkipSeed = $true }
  if ($DemoData -eq 'yes') { $Seed = $true }
}
# Seed only when explicitly chosen (-DemoData yes /
# TOWNHALL_DEMO_DATA=yes / -Seed / interactive yes). A non-interactive
# first install with no demo-data choice installs NO demo data.
$doSeed = (-not $SkipSeed) -and $Seed
if (-not $alreadyInstalled -and -not $DemoData -and -not $SkipSeed -and -not $Seed -and $Yes) {
  Write-Host 'Demo data: not specified in this non-interactive install, so NO demo data will be installed.'
  Write-Host '  To install demo data, use -DemoData yes (or TOWNHALL_DEMO_DATA=yes, or -Seed).'
}
if ($doSeed -and $alreadyInstalled) {
  if ($DryRun) {
    Write-Host "[dry-run] re-seeding an installed site would require typing 'seed' (interactive) or TOWNHALL_FORCE_SEED=1 (non-interactive)."
  } elseif (-not $Yes) {
    $confirm = Read-Host "Seeding WIPES all TownHall tables and recreates sample data. Type 'seed' to continue"
    if ($confirm -ne 'seed') { $doSeed = $false; Write-Host 'Seed skipped - continuing as an upgrade.' }
  } elseif ($env:TOWNHALL_FORCE_SEED -ne '1') {
    throw 'Refusing to re-seed (destructive) an already-installed site non-interactively. Set TOWNHALL_FORCE_SEED=1 only if you intend to wipe TownHall tables.'
  }
}
# first = create admin + defaults (incl. after a destructive re-seed);
# upgrade = never reset the admin password, layout only if explicit.
$installMode = $(if ($doSeed -or -not $alreadyInstalled) { 'first' } else { 'upgrade' })
$needAdminCreds = ($installMode -eq 'first')

# ------------------------------------------------------------------- layout
if ($installMode -eq 'first') {
  if (-not $HeaderLayout) { $HeaderLayout = 'logo-left'
    if (-not $Yes) { Write-Host 'Header layout: 1) Logo Left + Nav Right (default)  2) Centered Logo  3) Stacked  4) Logo Right + Nav Left'
      switch (Prompt 'Choose header layout (1-4)' '1') { '1'{$HeaderLayout='logo-left'} '2'{$HeaderLayout='centered-logo'} '3'{$HeaderLayout='stacked'} '4'{$HeaderLayout='logo-right'} default{throw 'Choose 1, 2, 3 or 4.'} } } }
  if (-not $FooterLayout) { $FooterLayout = 'standard'
    if (-not $Yes) { Write-Host 'Footer layout: 1) Standard (default)  2) Columns  3) Centered  4) Minimal'
      switch (Prompt 'Choose footer layout (1-4)' '1') { '1'{$FooterLayout='standard'} '2'{$FooterLayout='columns'} '3'{$FooterLayout='centered'} '4'{$FooterLayout='minimal'} default{throw 'Choose 1, 2, 3 or 4.'} } } }
  Write-Host "Header layout: $HeaderLayout; footer layout: $FooterLayout"
} else {
  if ($explicit.HeaderLayout -or $explicit.FooterLayout) {
    $h = $(if ($HeaderLayout) { $HeaderLayout } else { 'unchanged' })
    $f = $(if ($FooterLayout) { $FooterLayout } else { 'unchanged' })
    Write-Host "Upgrade: applying explicitly requested layout (header: $h, footer: $f)."
  } else {
    Write-Host 'Upgrade: keeping the existing header/footer layout (pass -HeaderLayout/-FooterLayout to change it).'
  }
}

# ------------------------------------------------- existing .env (if any)
$old = @{}
if (Test-Path .env) {
  foreach ($line in [IO.File]::ReadAllLines((Join-Path $PWD '.env'))) {
    if ($line -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
      $v = $Matches[2].Trim()
      # Read exactly what the app (@next/env/dotenv) reads: strip
      # matching quotes (double, single or backtick), unescape only
      # \$ -> $, plus \n/\r in double-quoted values. Doubled
      # backslashes stay as-is. (-creplace: \N/\R are not escapes.)
      if ($v.Length -ge 2 -and $v.StartsWith('"') -and $v.EndsWith('"')) {
        $v = $v.Substring(1, $v.Length - 2) -creplace '\\\$', '$$' `
             -creplace '\\n', "`n" -creplace '\\r', "`r" -creplace '\\"', '"' 
      } elseif ($v.Length -ge 2 -and
                (($v.StartsWith("'") -and $v.EndsWith("'")) -or
                 ($v.StartsWith('`') -and $v.EndsWith('`')))) {
        $v = $v.Substring(1, $v.Length - 2) -creplace '\\\$', '$$'
      } else {
        # Unquoted: drop a trailing comment the way dotenv does.
        $v = ($v -replace '\s+#.*$', '') -creplace '\\\$', '$$'
      }
      $old[$Matches[1]] = $v
    }
  }
}
function Old($Key) { if ($old.ContainsKey($Key)) { return "$($old[$Key])" } else { return '' } }
$keepEnv = (Test-Path .env) -and (-not $ForceEnv)
$script:keepEnv = $keepEnv

$Domain       = Resolve-Kept '-Domain'       $explicit.Domain       $Domain       (Old 'TOWNHALL_DOMAIN')    'TOWNHALL_DOMAIN'    ''
$BasePath     = Resolve-Kept '-BasePath'     $explicit.BasePath     $BasePath     (Old 'TOWNHALL_BASE_PATH') 'TOWNHALL_BASE_PATH' ''
$Port         = Assert-Port '-Port'     (Resolve-Kept '-Port'   $explicit.Port         $Port         (Old 'PORT')               'PORT'               3000)
$SmtpHost     = Resolve-Kept '-SmtpHost'     $explicit.SmtpHost     $SmtpHost     (Old 'SMTP_HOST')          'SMTP_HOST'          ''
$SmtpPort     = Assert-Port '-SmtpPort' (Resolve-Kept '-SmtpPort' $explicit.SmtpPort   $SmtpPort     (Old 'SMTP_PORT')          'SMTP_PORT'          587)
$SmtpUser     = Resolve-Kept '-SmtpUser'     $explicit.SmtpUser     $SmtpUser     (Old 'SMTP_USER')          'SMTP_USER'          ''
$smtpSecureValue = Resolve-Kept '-SmtpSecure' $explicit.SmtpSecure  $smtpSecureValue (Old 'SMTP_SECURE')     'SMTP_SECURE'        ''
$MailFrom     = Resolve-Kept '-MailFrom'     $explicit.MailFrom     $MailFrom     (Old 'MAIL_FROM')          'MAIL_FROM'          ''
$MailFromName = Resolve-Kept '-MailFromName' $explicit.MailFromName $MailFromName (Old 'MAIL_FROM_NAME')     'MAIL_FROM_NAME'     'TownHall'
# A kept .env value wins over an explicit parameter/env value (warned
# above), so that explicit choice must not be pushed to the database
# settings on an upgrade either - the kept value is not a new choice.
if ($keepEnv -and (Old 'MAIL_FROM'))      { $explicit['MailFrom'] = $false }
if ($keepEnv -and (Old 'MAIL_FROM_NAME')) { $explicit['MailFromName'] = $false }
# SMTP password: kept .env wins; $env:SMTP_PASS fills a blank; never a parameter.
if ($keepEnv -and (Old 'SMTP_PASS')) {
  if ($smtpPass -and $smtpPass -ne (Old 'SMTP_PASS')) {
    Warn 'SMTP_PASS from the environment ignored - keeping the SMTP_PASS already in .env (use -ForceEnv to rewrite .env).'
  }
  $smtpPass = Old 'SMTP_PASS'
} elseif (-not $smtpPass) {
  $smtpPass = Old 'SMTP_PASS'
}
# APP_URL: kept wins; explicit next; default https://<domain><base-path>.
$oldAppUrl = Old 'APP_URL'; if (-not $oldAppUrl) { $oldAppUrl = Old 'SITE_URL' }
if ($keepEnv -and $oldAppUrl) {
  if ($explicit.AppUrl) { Warn-Conflict '-AppUrl' $AppUrl $oldAppUrl 'APP_URL' }
  $AppUrl = $oldAppUrl
} elseif (-not $explicit.AppUrl -and $oldAppUrl -and $ForceEnv) {
  $AppUrl = $oldAppUrl
}
if (-not $explicit.AdminEmail -and (Old 'SEED_ADMIN_EMAIL')) { $AdminEmail = Old 'SEED_ADMIN_EMAIL' }
if ($keepEnv -and $explicit.AdminEmail -and (Old 'SEED_ADMIN_EMAIL') -and
    $AdminEmail -ne (Old 'SEED_ADMIN_EMAIL') -and $installMode -eq 'upgrade') {
  Warn "-AdminEmail '$AdminEmail' noted, but an upgrade never changes the existing admin account (sign in with the current admin; use Admin > Users to change it)."
}
if (-not $adminPassword)  { $adminPassword  = Old 'SEED_ADMIN_PASSWORD' }
if (-not $memberPassword) { $memberPassword = Old 'SEED_MEMBER_PASSWORD' }

# ------------------------------------------------------------------- inputs
if (-not $keepEnv) {
  if (-not $Domain) { $Domain = Prompt 'Public domain (blank if none yet)' '' }
  $Port = Assert-Port '-Port' (Prompt 'App port' $Port)
} elseif (-not $Domain -and -not $Yes) {
  $Domain = Prompt 'Public domain (blank if none yet)' ''
}
if ($Domain -and $Domain -notmatch '^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$') {
  throw 'Enter a valid domain name, or leave it blank.'
}
if ($BasePath -and $BasePath -notmatch '^/[A-Za-z0-9._~/-]+$') { throw 'Base path must look like /townhall/demo, or be blank.' }
if ($BasePath -match '\.\.|//') { throw 'Base path must look like /townhall/demo, or be blank.' }
# Dot segments (/townhall/./demo, /townhall/.) would not match routing.
if ($BasePath -match '(^|/)\.(/|$)') { throw 'Base path must not contain dot segments (. or ..), e.g. /townhall/demo.' }
$BasePath = $BasePath.TrimEnd('/')

if (-not $AppUrl -and $Domain) { $AppUrl = "https://$Domain$BasePath" }
if (-not $keepEnv -and -not $explicit.AppUrl -and -not $Yes) {
  $AppUrl = Prompt 'Public app URL (blank if none yet)' $AppUrl
}
if ($AppUrl) {
  if (-not (Test-AppUrl $AppUrl $BasePath)) {
    $baseNote = $(if ($BasePath) { $BasePath } else { '<blank>' })
    throw "-AppUrl must be an absolute http(s) URL without credentials, query or fragment, whose path equals the base path '$baseNote' (got '$AppUrl'; set -BasePath to match the URL path, or fix -AppUrl)."
  }
  $AppUrl = $AppUrl.TrimEnd('/')
}
if (-not $MailFrom -and $Domain) { $MailFrom = "notifications@$Domain" }
if (-not $keepEnv -and -not $Yes) {
  $SmtpHost = Prompt 'SMTP host (blank = sendmail/localhost fallback)' $SmtpHost
  if ($SmtpHost) {
    $SmtpPort = Assert-Port '-SmtpPort' (Prompt 'SMTP port' $SmtpPort)
    $SmtpUser = Prompt 'SMTP username (blank = no SMTP auth)' $SmtpUser
    if (-not $smtpPass -and $SmtpUser) { $smtpPass = Prompt-Secret 'SMTP password' '(leave empty for none)' }
  }
  $MailFrom = Prompt 'Notification From email (blank if none yet)' $MailFrom
  $MailFromName = Prompt 'Notification From name' $MailFromName
} elseif ($explicit.SmtpHost -and $SmtpUser -and -not $smtpPass -and -not $Yes) {
  $smtpPass = Prompt-Secret 'SMTP password' '(leave empty for none)'
}
if ($SmtpHost -and $SmtpHost -notmatch '^[A-Za-z0-9._-]+$') { throw 'SMTP host may contain only letters, numbers, dots, hyphens and underscores.' }
if ($SmtpHost -and $SmtpPort -eq 465 -and -not $smtpSecureValue) { $smtpSecureValue = '1' }
if ($MailFrom -and -not (Test-Email $MailFrom)) { throw "Notification From must be a valid email address (got '$MailFrom')." }
if ($SmtpHost -and $SmtpUser -and -not $smtpPass) {
  Warn "SMTP user '$SmtpUser' set but no SMTP password (SMTP_PASS) - mail sending may fail unless your relay allows unauthenticated sending from this server."
}

# Admin/demo credentials - collected whenever they will be used: a
# first install (seeded or not, the shared script creates the admin)
# or a destructive re-seed. An upgrade never asks for / resets them.
if ($needAdminCreds) {
  # The shared script requires a name whenever an admin email is given.
  if (-not $AdminName) { $AdminName = 'Administrator' }
  if (-not $Yes) {
    $AdminName = Prompt 'ADMIN name' $AdminName
    $AdminEmail = Prompt 'ADMIN email' $AdminEmail
  }
  if (-not $AdminName -or $AdminName.Length -gt 120) { throw 'ADMIN name must be 1-120 characters.' }
  $AdminEmail = "$AdminEmail".ToLowerInvariant()
  Assert-AdminEmail $AdminEmail $doSeed
  if (-not $adminPassword) { $adminPassword = Prompt-Secret 'ADMIN password (at least 8 characters, 8-72 bytes)' }
  $adminPassword = Ensure-Password $adminPassword "ADMIN  $AdminEmail"
  Assert-Password 'ADMIN password' $adminPassword
}
if ($doSeed) {
  if (-not $memberPassword) {
    $memberPassword = Prompt-Secret 'Demo member password - shared by ALL seeded demo accounts, incl. Board/Moderator (at least 8 characters, 8-72 bytes)'
  }
  $memberPassword = Ensure-Password $memberPassword 'DEMO MEMBER (shared by ALL seeded demo accounts, incl. Board/Moderator - change/delete demo accounts before real use)  emily@townhall.local'
  Assert-Password 'Demo member password' $memberPassword
}

if ($SiteName.Length -gt 200) { throw '-SiteName must be 200 characters or fewer.' }
if ($CompanyName.Length -gt 80 -or $CompanyName -match '[<>]') { throw '-CompanyName must be 80 characters or fewer and contain no < or >.' }
if ($MailFromName.Length -gt 80 -or $MailFromName -match '[<>"]') { throw '-MailFromName must be 80 characters or fewer and contain no <, > or quotes.' }

# The shared settings script must exist before we write/migrate anything.
$applyScript = 'scripts/apply-install-settings.mjs'
if (-not (Test-Path $applyScript)) {
  if ($DryRun) {
    Warn "$applyScript not found - a real install would stop here (it creates the admin account + default settings)."
  } else {
    throw "$applyScript not found. It is part of the TownHall package and creates the admin account + default settings; re-upload the complete project and re-run."
  }
}

# Take the cross-process install lock before anything is written.
Acquire-InstallLock

# ------------------------------------------------------------ .env handling
if ($keepEnv) {
  Say 'Existing .env found - keeping it (use -ForceEnv to rewrite)'
  if ((Old 'NODE_ENV') -and (Old 'NODE_ENV') -ne 'production') {
    Warn "NODE_ENV in .env is '$(Old 'NODE_ENV')', not 'production' - leaving it as-is."
  }
  if (-not (Old 'DATABASE_URL')) {
    # Kept .env with a missing/blank DATABASE_URL: backfill it from
    # the supplied database settings - the DB parameters/env are USED
    # here, never silently ignored. Only the password is prompted for.
    Write-Host "Existing .env has no DATABASE_URL - backfilling it from the supplied database settings ($DbUser@${DbHost}:${DbPort}/$DbName)."
    if ($DbHost -notmatch '^[A-Za-z0-9._-]+$' -or $DbHost.StartsWith('-')) { throw 'Database host may contain only letters, numbers, dots, hyphens and underscores.' }
    if ($DbName -notmatch '^[A-Za-z0-9_]+$') { throw 'Database name may contain only letters, numbers and underscores.' }
    if ($DbUser -notmatch '^[A-Za-z0-9._-]+$' -or $DbUser.StartsWith('-')) { throw 'Database user may contain only letters, numbers, dots, hyphens and underscores.' }
    $DbPort = Assert-Port '-DbPort' $DbPort
    if (-not $DbPassword) { $DbPassword = Prompt-Secret 'Database password' '(required - the existing .env has no DATABASE_URL)' }
    if (-not $DbPassword) {
      throw 'The existing .env has no DATABASE_URL and no database password was supplied, so DATABASE_URL cannot be backfilled. Supply it via TOWNHALL_DB_PASSWORD together with any -DbHost/-DbPort/-DbName/-DbUser settings, and re-run.'
    }
    $enc = [uri]::EscapeDataString($DbPassword)
    $encUser = [uri]::EscapeDataString($DbUser)
    $dbUrl = "mysql://${encUser}:${enc}@${DbHost}:${DbPort}/$DbName"
    if ($DbSsl) { $dbUrl = "$dbUrl`?sslaccept=strict" }
    Queue-Backfill 'DATABASE_URL' $dbUrl
    $databaseUrlEffective = $dbUrl
  } else {
    $databaseUrlEffective = Old 'DATABASE_URL'
    # Database parameters cannot change a kept DATABASE_URL; say so plainly.
    $dbUri = $null
    [void][uri]::TryCreate((Old 'DATABASE_URL'), [uriKind]::Absolute, [ref]$dbUri)
    if ($dbUri) {
      if ($explicit.DbHost) { Warn-Conflict '-DbHost' $DbHost $dbUri.Host 'DATABASE_URL' }
      if ($explicit.DbPort) { Warn-Conflict '-DbPort' $DbPort $(if ($dbUri.Port -gt 0) { $dbUri.Port } else { 3306 }) 'DATABASE_URL' }
      if ($explicit.DbName) { Warn-Conflict '-DbName' $DbName $dbUri.AbsolutePath.TrimStart('/') 'DATABASE_URL' }
      if ($explicit.DbUser) { Warn-Conflict '-DbUser' $DbUser ([uri]::UnescapeDataString($dbUri.UserInfo.Split(':')[0])) 'DATABASE_URL' }
    }
    if ($DbSsl -and (Old 'DATABASE_URL') -notmatch 'sslaccept=') {
      Warn '-DbSsl ignored - the DATABASE_URL in the existing .env has no sslaccept parameter (use -ForceEnv to rewrite .env).'
    }
  }
  # Backfill only missing/blank keys. Existing secrets are never
  # rotated; Zoom and TOTP keys are independent values on first install.
  if (-not (Old 'ZOOM_CONFIG_ENCRYPTION_KEY')) { Queue-Backfill 'ZOOM_CONFIG_ENCRYPTION_KEY' "$(New-Secret)$(New-Secret)" }
  if (-not (Old 'TOTP_ENCRYPTION_KEY'))        { Queue-Backfill 'TOTP_ENCRYPTION_KEY' "$(New-Secret)$(New-Secret)" }
  if (-not (Old 'NODE_ENV'))                   { Queue-Backfill 'NODE_ENV' 'production' }
  if (-not (Old 'TOWNHALL_DOMAIN') -and $Domain)     { Queue-Backfill 'TOWNHALL_DOMAIN' $Domain }
  if (-not (Old 'TOWNHALL_BASE_PATH') -and $BasePath) { Queue-Backfill 'TOWNHALL_BASE_PATH' $BasePath }
  if (-not (Old 'PORT'))                       { Queue-Backfill 'PORT' $Port }
  if (-not $oldAppUrl -and $AppUrl)            { Queue-Backfill 'APP_URL' $AppUrl }
  if (-not (Old 'SMTP_HOST') -and $SmtpHost)   { Queue-Backfill 'SMTP_HOST' $SmtpHost }
  if (-not (Old 'SMTP_PORT') -and $SmtpHost)   { Queue-Backfill 'SMTP_PORT' $SmtpPort }
  if (-not (Old 'SMTP_USER') -and $SmtpUser)   { Queue-Backfill 'SMTP_USER' $SmtpUser }
  if (-not (Old 'SMTP_PASS') -and $smtpPass)   { Queue-Backfill 'SMTP_PASS' $smtpPass }
  if (-not (Old 'SMTP_SECURE') -and $smtpSecureValue) { Queue-Backfill 'SMTP_SECURE' $smtpSecureValue }
  if (-not (Old 'MAIL_FROM') -and $MailFrom)   { Queue-Backfill 'MAIL_FROM' $MailFrom }
  if (-not (Old 'MAIL_FROM_NAME') -and $MailFrom) { Queue-Backfill 'MAIL_FROM_NAME' $MailFromName }
  if ($needAdminCreds -and -not (Old 'SEED_ADMIN_EMAIL')) { Queue-Backfill 'SEED_ADMIN_EMAIL' $AdminEmail }
  Apply-Backfill
} else {
  # Fresh .env (or -ForceEnv). Old Zoom/TOTP keys are preserved even
  # here: rotating them would orphan the encrypted Zoom secret / TOTP
  # secrets. Missing ones are generated independently.
  $DbHost = Prompt 'MySQL/MariaDB host' $DbHost
  $DbPort = Assert-Port '-DbPort' (Prompt 'MySQL/MariaDB port' $DbPort)
  $DbName = Prompt 'Database name' $DbName
  $DbUser = Prompt 'Database user' $DbUser
  if (-not $DbPassword) { $DbPassword = Prompt-Secret 'Database password' '(required)' }
  if (-not $DbPassword) { throw 'External database needs a password. Create the database/user first - see INSTALL.md.' }
  if ($DbHost -notmatch '^[A-Za-z0-9._-]+$' -or $DbHost.StartsWith('-')) { throw 'Database host may contain only letters, numbers, dots, hyphens and underscores.' }
  if ($DbName -notmatch '^[A-Za-z0-9_]+$') { throw 'Database name may contain only letters, numbers and underscores.' }
  if ($DbUser -notmatch '^[A-Za-z0-9._-]+$' -or $DbUser.StartsWith('-')) { throw 'Database user may contain only letters, numbers, dots, hyphens and underscores.' }
  $zoomKey = Old 'ZOOM_CONFIG_ENCRYPTION_KEY'; if (-not $zoomKey) { $zoomKey = "$(New-Secret)$(New-Secret)" }
  $totpKey = Old 'TOTP_ENCRYPTION_KEY';        if (-not $totpKey) { $totpKey = "$(New-Secret)$(New-Secret)" }
  $enc = [uri]::EscapeDataString($DbPassword)
  $encUser = [uri]::EscapeDataString($DbUser)
  $dbUrl = "mysql://${encUser}:${enc}@${DbHost}:${DbPort}/$DbName"
  if ($DbSsl) { $dbUrl = "$dbUrl`?sslaccept=strict" }
  $databaseUrlEffective = $dbUrl
  Say 'Writing .env'
  if ($DryRun) {
    Write-Host "[dry-run] would write .env (DATABASE_URL=mysql://${DbUser}:****@${DbHost}:${DbPort}/$DbName, PORT=$Port, APP_URL=$AppUrl, SMTP_HOST=$SmtpHost, MAIL_FROM=$MailFrom, generated/preserved Zoom+TOTP keys)"
  } else {
    $lines = @(
      '# Written by install.ps1. Never commit this file.'
      "DATABASE_URL=$(Env-Quote $dbUrl)"
      "PORT=$Port"
      $(if (Old 'HOSTNAME') { "HOSTNAME=$(Env-Quote (Old 'HOSTNAME'))" } else { '# HOSTNAME=0.0.0.0  # optional listen address (default: all interfaces via server.js)' })
      "TOWNHALL_DOMAIN=$(Env-Quote $Domain)"
      "TOWNHALL_BASE_PATH=$(Env-Quote $BasePath)"
      "APP_URL=$(Env-Quote $AppUrl)"
      '# SITE_URL=  # optional alias for APP_URL (APP_URL wins when both are set)'
      "SEED_ADMIN_EMAIL=$(Env-Quote $AdminEmail)"
    )
    # Seed passwords are written only when seeding (the seed reads them
    # from the environment either way) and scrubbed after success.
    if ($doSeed) {
      $lines += "SEED_ADMIN_PASSWORD=$(Env-Quote $adminPassword)"
      $lines += "SEED_MEMBER_PASSWORD=$(Env-Quote $memberPassword)"
    }
    $lines += @(
      "SMTP_HOST=$(Env-Quote $SmtpHost)"
      "SMTP_PORT=$SmtpPort"
      "SMTP_USER=$(Env-Quote $SmtpUser)"
      "SMTP_PASS=$(Env-Quote $smtpPass)"
      "SMTP_SECURE=$(Env-Quote $smtpSecureValue)"
      "MAIL_FROM=$(Env-Quote $MailFrom)"
      "MAIL_FROM_NAME=$(Env-Quote $MailFromName)"
      $(if (Old 'TOWNHALL_SENDMAIL_PATH') { "TOWNHALL_SENDMAIL_PATH=$(Env-Quote (Old 'TOWNHALL_SENDMAIL_PATH'))" } else { '# TOWNHALL_SENDMAIL_PATH=/usr/lib/sendmail  # optional sendmail override when SMTP_HOST is blank' })
      "ZOOM_CONFIG_ENCRYPTION_KEY=$(Env-Quote $zoomKey)"
      "TOTP_ENCRYPTION_KEY=$(Env-Quote $totpKey)"
      # Preserve a dedicated Mailchimp key if set; never generate
      # one here (would orphan a fallback-encrypted stored key).
      $(if (Old 'MAILCHIMP_CONFIG_ENCRYPTION_KEY') { "MAILCHIMP_CONFIG_ENCRYPTION_KEY=$(Env-Quote (Old 'MAILCHIMP_CONFIG_ENCRYPTION_KEY'))" })
      # Marketplace API key verification overrides (default URL needs
      # no setting). Demo mode is not preserved: reinstall = live.
      $(if (Old 'MARKETPLACE_API_URL') { "MARKETPLACE_API_URL=$(Env-Quote (Old 'MARKETPLACE_API_URL'))" })
      $(if (Old 'MARKETPLACE_API_TIMEOUT_MS') { "MARKETPLACE_API_TIMEOUT_MS=$(Env-Quote (Old 'MARKETPLACE_API_TIMEOUT_MS'))" })
      $(if (Old 'TOWNHALL_PACKAGE_STORAGE_DIR') { "TOWNHALL_PACKAGE_STORAGE_DIR=$(Env-Quote (Old 'TOWNHALL_PACKAGE_STORAGE_DIR'))" })
      'NODE_ENV=production'
    )
    Write-EnvFile (($lines -join "`n") + "`n")
  }
}

# Pass the effective DATABASE_URL explicitly to migrate/seed/settings
# (graphical parity): a stale inherited DATABASE_URL or a Prisma
# client resolving .env elsewhere must not redirect the install.
if ($databaseUrlEffective) { $env:DATABASE_URL = $databaseUrlEffective }

# ------------------------------------------------------- install + migrate
Say 'Installing dependencies'
if (-not (Test-Path package-lock.json)) { throw 'package-lock.json is missing, so packages cannot be installed exactly as tested. Restore it from the TownHall download and re-run.' }
# Dependency lifecycle scripts must not inherit installer secrets.
$savedSecretEnv = @{}
foreach ($k in @('DATABASE_URL','TOWNHALL_DB_PASSWORD','SMTP_PASS','SEED_ADMIN_PASSWORD','SEED_MEMBER_PASSWORD','INSTALLER_TOKEN','ZOOM_CONFIG_ENCRYPTION_KEY','TOTP_ENCRYPTION_KEY','MAILCHIMP_CONFIG_ENCRYPTION_KEY')) {
  $savedSecretEnv[$k] = [Environment]::GetEnvironmentVariable($k)
  [Environment]::SetEnvironmentVariable($k, $null)
}
# Move .env outside the app root for the npm ci as well:
# dependency lifecycle scripts must not read its secrets from
# disk. Restored in the finally, success or failure.
$envStash = $null
if (-not $DryRun -and (Test-Path .env)) {
  $envStash = Join-Path ([IO.Path]::GetTempPath()) ('townhall-env-' + [Guid]::NewGuid().ToString('N'))
  Move-Item -LiteralPath .env -Destination $envStash
}
try { Run @('npm','ci','--include=dev') }
finally {
  if ($envStash -and (Test-Path $envStash)) {
    Move-Item -LiteralPath $envStash -Destination .env -Force
  }
  foreach ($k in $savedSecretEnv.Keys) {
    if ($savedSecretEnv[$k]) { [Environment]::SetEnvironmentVariable($k, $savedSecretEnv[$k]) }
  }
}

Say 'Applying database migrations (prisma migrate deploy)'
Run @('node','scripts/rename-legacy-migrations.mjs')
Run @('npx','prisma','migrate','deploy')

if ($doSeed) {
  Say "Seeding demo data (admin: $AdminEmail)"
  Write-Host 'Note: the demo member password is shared by ALL seeded demo accounts,'
  Write-Host 'including Board and Moderator - change/delete demo accounts before real use.'
  if ($DryRun) { Write-Host '[dry-run] npm run db:seed (SEED_*_PASSWORD set)' }
  else {
    $env:SEED_ADMIN_EMAIL = $AdminEmail
    $env:SEED_ADMIN_PASSWORD = $adminPassword
    $env:SEED_MEMBER_PASSWORD = $memberPassword
    try { Run @('npm','run','db:seed') }
    finally {
      [Environment]::SetEnvironmentVariable('SEED_ADMIN_PASSWORD', $null)
      [Environment]::SetEnvironmentVariable('SEED_MEMBER_PASSWORD', $null)
    }
  }
} elseif ($installMode -eq 'upgrade') {
  Write-Host 'Seed skipped (already installed; use -Seed to re-seed destructively).'
} else {
  Write-Host 'Demo data skipped - creating the admin account + default settings only.'
}

# Shared settings step (same contract as the graphical installer):
# creates the admin + default settings on first install (seeded or
# not); on upgrade it never resets the admin password and layout is
# passed only when explicitly requested. Every contract variable is
# set or unset explicitly so a stale environment cannot leak in.
# Notification From is passed to the settings script only on a first
# install or when explicitly given via parameter/env - an upgrade
# must not overwrite a From address/name customised in
# Admin > Notifications with the .env/default values.
$passMailFrom = $false; $passMailFromName = $false
if ($installMode -eq 'first' -and $MailFrom) {
  $passMailFrom = $true
  if ($MailFromName) { $passMailFromName = $true }
}
if ($explicit.MailFrom -and $MailFrom)         { $passMailFrom = $true }
if ($explicit.MailFromName -and $MailFromName) { $passMailFromName = $true }
Say "Applying install settings (mode: $installMode)"
if ($DryRun) {
  Write-Host "[dry-run] INSTALL_MODE=$installMode node $applyScript"
  $adminNote = $(if ($needAdminCreds) { "$AdminEmail (password ****)" } else { 'unchanged (upgrade)' })
  $hNote = $(if ($HeaderLayout) { $HeaderLayout } else { '<unchanged>' })
  $fNote = $(if ($FooterLayout) { $FooterLayout } else { '<unchanged>' })
  Write-Host "[dry-run]   admin: $adminNote"
  Write-Host "[dry-run]   layout: header=$hNote footer=$fNote"
  if ($passMailFrom -or $passMailFromName) {
    $fromNote = $(if ($passMailFrom) { $MailFrom } else { '<unchanged>' })
    $fromNameNote = $(if ($passMailFromName) { $MailFromName } else { '<unchanged>' })
    Write-Host "[dry-run]   notification From: $fromNote ($fromNameNote)"
  } else {
    Write-Host '[dry-run]   notification From: <unchanged (upgrade; pass -MailFrom/-MailFromName to change it)>'
  }
} else {
  Set-InstallEnv 'INSTALL_MODE' $installMode
  if ($needAdminCreds) {
    Set-InstallEnv 'INSTALL_ADMIN_EMAIL' $AdminEmail
    Set-InstallEnv 'INSTALL_ADMIN_PASSWORD' $adminPassword
  } else {
    # Upgrade: pass no admin vars at all - the existing admin (and
    # password) is left untouched, and a settings-only run cannot
    # fail for want of an admin password.
    Set-InstallEnv 'INSTALL_ADMIN_PASSWORD' ''
    Set-InstallEnv 'INSTALL_ADMIN_EMAIL' ''
    Set-InstallEnv 'INSTALL_ADMIN_NAME' ''
  }
  if ($needAdminCreds) { Set-InstallEnv 'INSTALL_ADMIN_NAME' $AdminName }
  Set-InstallEnv 'INSTALL_ZOOM_ACCOUNT_ID' ''
  Set-InstallEnv 'INSTALL_ZOOM_CLIENT_ID' ''
  Set-InstallEnv 'INSTALL_ZOOM_CLIENT_SECRET' ''
  Set-InstallEnv 'INSTALL_SITE_NAME' $SiteName
  Set-InstallEnv 'INSTALL_COMPANY_NAME' $CompanyName
  Set-InstallEnv 'INSTALL_LOGO_URL' $LogoUrl
  Set-InstallEnv 'INSTALL_FOOTER_LOGO_URL' $FooterLogoUrl
  if ($installMode -eq 'first' -or $explicit.HeaderLayout) {
    Set-InstallEnv 'INSTALL_HEADER_LAYOUT' $HeaderLayout
  } else { Set-InstallEnv 'INSTALL_HEADER_LAYOUT' '' }
  if ($installMode -eq 'first' -or $explicit.FooterLayout) {
    Set-InstallEnv 'INSTALL_FOOTER_LAYOUT' $FooterLayout
  } else { Set-InstallEnv 'INSTALL_FOOTER_LAYOUT' '' }
  if ($passMailFrom) {
    Set-InstallEnv 'INSTALL_NOTIFICATION_FROM_EMAIL' $MailFrom
  } else { Set-InstallEnv 'INSTALL_NOTIFICATION_FROM_EMAIL' '' }
  if ($passMailFromName) {
    Set-InstallEnv 'INSTALL_NOTIFICATION_FROM_NAME' $MailFromName
  } else { Set-InstallEnv 'INSTALL_NOTIFICATION_FROM_NAME' '' }
  try { Run @('node', $applyScript) }
  finally { [Environment]::SetEnvironmentVariable('INSTALL_ADMIN_PASSWORD', $null) }
}

if (-not $SkipBuild) {
  Say 'Building for production'
  $savedSecretEnv = @{}
  foreach ($k in @('DATABASE_URL','TOWNHALL_DB_PASSWORD','SMTP_PASS','SEED_ADMIN_PASSWORD','SEED_MEMBER_PASSWORD','INSTALLER_TOKEN','ZOOM_CONFIG_ENCRYPTION_KEY','TOTP_ENCRYPTION_KEY','MAILCHIMP_CONFIG_ENCRYPTION_KEY')) {
    $savedSecretEnv[$k] = [Environment]::GetEnvironmentVariable($k)
    [Environment]::SetEnvironmentVariable($k, $null)
  }
  try { Run @('npm','run','build') }
  finally {
    foreach ($k in $savedSecretEnv.Keys) {
      if ($savedSecretEnv[$k]) { [Environment]::SetEnvironmentVariable($k, $savedSecretEnv[$k]) }
    }
  }
}

# Success: scrub seed passwords from .env (seeded or not), then write
# both install markers.
Scrub-SeedPasswords
Write-Markers

Say 'Writing deploy\ snippets (nginx, Caddy)'
if ($DryRun) { Write-Host '[dry-run] would write deploy\nginx-townhall.conf, deploy\Caddyfile.example' }
else {
  New-Item -ItemType Directory -Force deploy, public\uploads | Out-Null
  $serverName = $(if ($Domain) { $Domain } else { 'yourdomain.com' })
  @"
# nginx reverse proxy for TownHall (your domain$BasePath, incl. $BasePath/install; no port in the URL)
server {
    listen 80;
    server_name $serverName;
    client_max_body_size 64m;
$(if ($BasePath) { "    location = $BasePath {`n        return 308 $BasePath/`$is_args`$args;`n    }`n    location $BasePath/ {" } else { '    location / {' })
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
$(if ($BasePath) { "    handle $BasePath {`n        reverse_proxy 127.0.0.1:$Port`n    }`n    handle $BasePath/* {`n        reverse_proxy 127.0.0.1:$Port`n    }" } else { "    reverse_proxy 127.0.0.1:$Port" })
    request_body {
        max_size 64MB
    }
}
"@ | Set-Content -Encoding ascii deploy\Caddyfile.example
}

if ($Start) {
  Say "Starting TownHall on port $Port"
  if ($DryRun) { Write-Host "[dry-run] PORT=$Port npm start, then health-check http://127.0.0.1:$Port$BasePath/" }
  else {
    $env:NODE_ENV = 'production'; $env:PORT = $Port
    Start-Process npm -ArgumentList @('start') -RedirectStandardOutput townhall.log -RedirectStandardError townhall.err.log -NoNewWindow
    Health-Check
  }
}

$publicBase = $(if ($AppUrl) { $AppUrl } else { "https://$(if ($Domain) { $Domain } else { 'yourdomain.com' })$BasePath" })
if (-not $AppUrl) {
  Warn "APP_URL is blank: password-reset and notification email links cannot be built safely until you set APP_URL=https://yourdomain.com$BasePath in .env and restart. Set it before inviting members."
} elseif ($AppUrl -like 'http://*') {
  Warn 'APP_URL uses http:// - email links (including password reset) will be sent over plain HTTP. Use https:// before going live.'
}
Say 'TownHall install complete'
Write-Host "  Your site  : $publicBase/"
Write-Host "  Sign in    : $publicBase/login.html"
Write-Host "  Admin panel: $publicBase/admin"
if ($installMode -eq 'upgrade') {
  $oldAdmin = Old 'SEED_ADMIN_EMAIL'
  Write-Host "  Admin login: unchanged (upgrade - sign in with your existing admin account$(if ($oldAdmin) { "; .env records $oldAdmin" }))"
} else {
  Write-Host "  Admin login: $AdminEmail (password you entered/generated)"
}
if ($doSeed) {
  Write-Host '  Demo data  : installed. The demo member password is shared by ALL seeded'
  Write-Host '               demo accounts, including Board and Moderator - change their'
  Write-Host '               passwords or delete the demo accounts before real use.'
}
Write-Host "  Start: `$env:PORT=$Port; npm start   # serves $publicBase/ (no port in the public URL)"
Write-Host ''
Write-Host 'Email / notifications:'
Write-Host "  Notification From: $(if ($MailFrom) { $MailFrom } else { '<not set>' }) ($MailFromName)"
Write-Host '  Set and test the From address in Admin > Notifications after signing in.'
Write-Host '  The From address should be on the same domain as your site'
Write-Host "  (e.g. notifications@$(if ($Domain) { $Domain } else { 'yourdomain.com' })) with SPF/DKIM/DMARC set up"
Write-Host '  for that domain, or receiving servers may reject or spam-folder the mail.'
Write-Host '  With no SMTP host configured, TownHall falls back to sendmail/localhost.'
Write-Host ''
Write-Host '  Keep MySQL/MariaDB off the public internet; back up database + public\uploads together;'
Write-Host '  .env holds secrets - never commit it. Seed password lines have been removed from .env automatically.'
if ($generated.Count) {
  Write-Host "`nGenerated passwords - save these now, shown only once (not kept in .env):"
  $generated | ForEach-Object { Write-Host "  $_" }
}

} finally {
  # Scrub seed passwords from .env on failure too. A dry-run changes
  # nothing; the success path already scrubbed (flag set), and a
  # scrub failure here must not mask the original error.
  if (-not $DryRun -and -not $script:seedPasswordsScrubbed) {
    try { Scrub-SeedPasswords }
    catch { Warn "Could not scrub seed passwords from .env: $($_.Exception.Message)" }
  }
  Release-InstallLock
}
