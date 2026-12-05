<#
.SYNOPSIS
    GlassBox autopilot finish: run the checks, commit, push the branch, print the PR link.

.DESCRIPTION
    Refuses to commit on main. Runs typecheck, lint, tests, and build when a
    package.json exists. Never merges, never approves, never force-pushes.

.PARAMETER Message
    Conventional commit message, e.g. "feat(kernel): add round robin scheduler".

.PARAMETER TaskId
    Task ID, e.g. K-004 or U-001. Added to the commit body.

.PARAMETER Role
    ui or kernel. Optional; used only in the report.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/ai-finish.ps1 -Message "feat(ui): add app shell" -TaskId "U-001" -Role ui
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Message,

    [Parameter(Mandatory = $true)]
    [string]$TaskId,

    [ValidateSet('ui', 'kernel', '')]
    [string]$Role = ''
)

$ErrorActionPreference = 'Stop'

function Stop-Autopilot {
    param([string]$Reason)
    Write-Output "AUTOPILOT_BLOCKED: $Reason"
    exit 1
}

# 1. Never commit on main.
$branch = git branch --show-current
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($branch)) {
    Stop-Autopilot 'cannot read the current branch.'
}
if ($branch -eq 'main') {
    Stop-Autopilot 'refusing to commit on main; create a task branch first.'
}

# 2. Run the checks when the scaffold exists.
if (Test-Path 'package.json') {
    foreach ($step in @('typecheck', 'lint', 'test', 'build')) {
        Write-Output "Running npm $step ..."
        if ($step -eq 'test') {
            npm test
        }
        else {
            npm run $step
        }
        if ($LASTEXITCODE -ne 0) {
            Stop-Autopilot "npm $step failed; fix it before finishing."
        }
    }
}
else {
    Write-Output 'No package.json yet; skipping npm checks (docs-only change).'
}

# 3. Stage and commit.
git add -A
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'git add failed.'
}

$staged = git diff --cached --name-only
if (-not $staged) {
    Stop-Autopilot 'nothing to commit.'
}

git commit -m $Message -m "Task: $TaskId"
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'git commit failed.'
}

# 4. Push the branch.
git push -u origin HEAD
if ($LASTEXITCODE -ne 0) {
    Stop-Autopilot 'git push failed; pull or rebase the branch and retry.'
}

# 5. Print the compare link. The human opens it and fills the template.
$head = git rev-parse --short HEAD
$remote = (git remote get-url origin).Trim()
$slug = $remote -replace '^git@github\.com:', '' -replace '^https://github\.com/', '' -replace '\.git$', ''
$compare = "https://github.com/$slug/compare/main...$branch?expand=1"
$roleLabel = $Role
if ([string]::IsNullOrWhiteSpace($roleLabel)) {
    $roleLabel = 'unspecified'
}

Write-Output 'AUTOPILOT_PUSHED'
Write-Output "  task:   $TaskId"
Write-Output "  role:   $roleLabel"
Write-Output "  branch: $branch"
Write-Output "  commit: $head"
Write-Output "  PR:     $compare"
Write-Output 'Do not merge. Request review from the other owner and stop.'
