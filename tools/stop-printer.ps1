$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$exe=Join-Path $projectRoot 'dist\BooxImages.exe'
$sender=Get-Process BooxImages -ErrorAction SilentlyContinue | Where-Object Path -eq $exe
if($sender -and [version](Get-Item $exe).VersionInfo.FileVersion -ge [version]'0.6.0.0'){
    Start-Process -FilePath $exe -ArgumentList '--exit' -WindowStyle Hidden -Wait
    foreach($app in $sender){if(!$app.WaitForExit(10000)){throw 'Exit the sender using its tray menu.'}}
    Write-Output 'BOOX Max Images closed. Its printer stops after accepted jobs finish.'
    return
}
$pidFile = Join-Path $projectRoot 'logs\printer.pid'
if (!(Test-Path -LiteralPath $pidFile)) { Write-Output 'No BOOX printer process recorded.'; exit 0 }
$printerProcessId = [int](Get-Content -LiteralPath $pidFile)
$process = Get-CimInstance Win32_Process -Filter "ProcessId = $printerProcessId"
if (!$process) { Write-Output 'BOOX printer is already stopped.'; exit 0 }
$expected = Join-Path $projectRoot 'desktop\server.mjs'
if ($process.Name -ne 'node.exe' -or !$process.CommandLine.Contains($expected)) { throw 'PID no longer belongs to BOOX printer; no process was stopped.' }
Stop-Process -Id $printerProcessId
Remove-Item -LiteralPath $pidFile
Write-Output 'BOOX Max printer stopped. The installed printer queue remains available.'
