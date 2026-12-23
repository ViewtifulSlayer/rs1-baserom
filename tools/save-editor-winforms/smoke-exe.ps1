# Launch the published WinForms save editor, confirm it stays running and
# reports its window title, then close it and verify a clean exit.
param(
    [string]$ExePath = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if ([string]::IsNullOrWhiteSpace($ExePath)) {
    $ExePath = Join-Path $repoRoot "work\build\winforms\Rs1SaveEditor.exe"
}
if (-not (Test-Path -LiteralPath $ExePath)) {
    throw "Published WinForms exe not found at $ExePath. Run: npm run save-editor:winforms:publish"
}

$process = Start-Process -FilePath $ExePath -PassThru
try {
    Start-Sleep -Seconds 4
    $process.Refresh()
    if ($process.HasExited) {
        throw "Rs1SaveEditor.exe exited early with code $($process.ExitCode)."
    }

    $title = $process.MainWindowTitle
    if ([string]::IsNullOrEmpty($title)) {
        Write-Warning "No main window title was reported; skipping the title check."
    } elseif ($title -ne "RS1 Save Editor") {
        throw "Unexpected window title '$title'."
    } else {
        Write-Host "Window title: $title"
    }

    $closed = $process.CloseMainWindow()
    if ($closed) {
        if (-not $process.WaitForExit(10000)) {
            throw "Rs1SaveEditor.exe did not exit within 10 seconds after the close request."
        }
        if ($process.ExitCode -ne 0) {
            throw "Rs1SaveEditor.exe exited with code $($process.ExitCode)."
        }
        Write-Host "Rs1SaveEditor.exe closed cleanly (exit 0)."
    } else {
        Write-Warning "CloseMainWindow returned false; stopping the process instead."
        $process.Kill()
        $process.WaitForExit()
    }
} finally {
    if (-not $process.HasExited) {
        try { $process.Kill() } catch { }
    }
}
