$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$electronPath = node -p "require('electron')" | Select-Object -Last 1
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $electronPath)) {
    throw 'Electron is missing. Run npm install first.'
}

$runtime = Split-Path -LiteralPath $electronPath
$target = Join-Path $project 'dist\Study Browser'
$appFiles = Join-Path $target 'resources\app'
$modules = Join-Path $appFiles 'node_modules\@mozilla'
if ($args -contains '--app-only') {
    if (-not (Test-Path -LiteralPath (Join-Path $target 'Study Browser.exe'))) { throw 'Run a full package first.' }
} else {
New-Item -ItemType Directory -Path $target -Force | Out-Null

foreach ($item in Get-ChildItem -LiteralPath $runtime -Force) {
    $name = switch ($item.Name) {
        'electron.exe' { 'Study Browser.exe' }
        'electron_wer.dll' { 'Study Browser_wer.dll' }
        default { $item.Name }
    }
    if ($item.PSIsContainer) {
        Copy-Item -LiteralPath $item.FullName -Destination $target -Recurse -Force
    } else {
        Copy-Item -LiteralPath $item.FullName -Destination (Join-Path $target $name) -Force
    }
}

New-Item -ItemType Directory -Path $modules -Force | Out-Null
$appRoot = (Resolve-Path -LiteralPath $appFiles).ProviderPath
foreach ($relative in @('node_modules\cesium', 'workbench-frame.html', 'workbench-frame.js', 'physics.js', 'physics-practice.js', 'workbench-view.js')) {
    $legacy = Join-Path $appRoot $relative
    if (-not (Test-Path -LiteralPath $legacy)) { continue }
    $item = Get-Item -LiteralPath $legacy -Force
    if (-not $item.FullName.StartsWith($appRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or
        ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected path for an obsolete app file: $legacy"
    }
    Remove-Item -LiteralPath $item.FullName -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $project 'node_modules\@mozilla\readability') -Destination $modules -Recurse -Force
}
foreach ($name in @('coverage.cjs','socratic.js','socratic.css','algorithm-design.cjs','algorithm-board.js','algorithm-board.css','science.js','balance.js','science-board.js','graph-board.js','workshop.js','workshop.css','simulation.js','simulation-plan.cjs','simulation-board.js','simulation.css')) {
    Copy-Item -LiteralPath (Join-Path $project $name) -Destination $appFiles -Force
}
foreach ($name in @('package.json', 'main.cjs', 'preload.cjs', 'study.cjs', 'compiler.cjs', 'languages.js', 'providers.cjs', 'text-lab.cjs', 'lab-design.cjs', 'lab-checks.js', 'lab-tools.js', 'lesson-path.js', 'lesson-practice.js', 'lab-boards.js', 'lab-view.js', 'capture.js', 'index.html', 'style.css', 'ui.js', 'quiz-engine.js', 'THIRD-PARTY-NOTICES.txt')) {
    Copy-Item -LiteralPath (Join-Path $project $name) -Destination $appFiles -Force
}
Write-Output (Join-Path $target 'Study Browser.exe')
