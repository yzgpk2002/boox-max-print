$ErrorActionPreference='Stop'
& (Join-Path $PSScriptRoot 'start-images.ps1')
for($i=0;$i -lt 30;$i++){
    try{
        $health=Invoke-RestMethod 'http://127.0.0.1:8631/health' -TimeoutSec 1
        if($health.name -eq 'BOOX Max'){Write-Output 'BOOX Max printer ready.';return}
    }catch{}
    Start-Sleep -Milliseconds 300
}
throw 'Open BOOX Max Images and check its printer status.'
