param([string]$BriefPath,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
$registry=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'writing-routes.json') -Raw -Encoding UTF8|ConvertFrom-Json
if(!$registry.x.id -or !$registry.xhs.id -or $registry.x.id -eq $registry.xhs.id){throw 'Both fixed conversations must be bound.'}
if($CheckOnly){Write-Output 'Two separate fixed conversations registered';return}
$task=Get-Content -LiteralPath (Join-Path (Split-Path -LiteralPath $BriefPath) 'task.json') -Raw -Encoding UTF8|ConvertFrom-Json
if($task.id -notmatch '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$'){throw 'Missing writing task id'}
& node (Join-Path $PSScriptRoot 'write-task.mjs') send $task.id
exit $LASTEXITCODE
