<#
.SYNOPSIS
    GlassBox autopilot start: safety gate, then sync to the latest main.

.DESCRIPTION
    Refuses to continue when the working tree is dirty or the repository is not
    on a clean main. Never stashes, resets, or discards work.

.PARAMETER Role
    ui or kernel. Optional; used only in the report.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/ai-start.ps1 -Role ui
#>
[CmdletBinding()]
param(
    [ValidateSet('ui', 'kernel', '')]
    [string]$Role = ''
)

$ErrorActionPreference = 'Stop'

function Stop-Autopilot {
    param([string]$Reason)
    Write-Output "AUTOPILOT_BLOCKED: $Reason"
    exit 1
}

# 1. Must be a git repository.
$inside = git rev-parse --is-inside-work-tree 2>$null
if ($LASTEXITCODE -ne 0 -or $inside -ne 'true') {
    Stop-Autopilot 'not inside a git repository.'
}

# 2. Working tree must be clean.
$dirty = git status --porcelain
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'git status failed.'
}
if ($dirty) {
    Write-Output 'AUTOPILOT_BLOCKED: working tree is not clean.'
    Write-Output $dirty
    exit 1
}

# 3. Sync main.
git fetch origin
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'git fetch origin failed.'
}

git checkout main
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'could not switch to main.'
}

git pull --rebase origin main
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'git pull --rebase origin main failed; resolve it or report it, do not force.'
}

# 4. Report.
$head = git rev-parse --short HEAD
$branch = git branch --show-current
$name = git config user.name
$roleLabel = $Role
if ([string]::IsNullOrWhiteSpace($roleLabel)) {
    $roleLabel = 'infer from the task board'
}

Write-Output 'AUTOPILOT_READY'
Write-Output "  role:     $roleLabel"
Write-Output "  git user: $name"
Write-Output "  branch:   $branch"
Write-Output "  head:     $head"
Write-Output 'Next: follow docs/AUTOPILOT.md section 4.'
