# Dev mode playtest. Opens an Extension Development Host with dev mode on, in its own profile
# (your real VS Code settings are not touched), and a folder of things to try.
#   .\scripts\playtest.ps1            start the playtest
#   .\scripts\playtest.ps1 -Fresh     throw away the playtest profile first (back to the preset sounds)
param([switch]$Fresh)

$root = Split-Path $PSScriptRoot -Parent
$profile = Join-Path $env:TEMP 'typewriter-sounds-playtest'
$vscode = Get-ChildItem (Join-Path $root '.vscode-test') -Recurse -Filter Code.exe -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $vscode) { throw 'Run "npm test" once so a copy of VS Code is downloaded into .vscode-test.' }

Push-Location $root
npm run compile --silent
Pop-Location

if ($Fresh -and (Test-Path $profile)) { Remove-Item $profile -Recurse -Force }
$user = Join-Path $profile 'User'
New-Item -ItemType Directory -Force $user | Out-Null
$settings = Join-Path $user 'settings.json'
if (-not (Test-Path $settings)) {
    @{
        'typewriterSounds.devMode' = $true
        'typewriterSounds.enabled' = $true
        'typewriterSounds.volume' = 0.6
        'workbench.startupEditor' = 'none'
        'security.workspace.trust.enabled' = $false
        'update.mode' = 'none'
        'telemetry.telemetryLevel' = 'off'
        'editor.minimap.enabled' = $false
    } | ConvertTo-Json | Set-Content $settings
}

& $vscode.FullName --user-data-dir $profile --extensions-dir (Join-Path $profile 'extensions') `
    --extensionDevelopmentPath $root --new-window (Join-Path $root 'playtest') (Join-Path $root 'playtest\1-type-something.txt')
