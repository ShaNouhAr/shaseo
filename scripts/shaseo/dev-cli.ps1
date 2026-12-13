$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../dev-home.ps1"
$DevEnvironment = Initialize-ShaseoDevEnvironment
& node --import tsx "$PSScriptRoot/../../packages/cli/src/index.ts" @args
exit $LASTEXITCODE
