# Starts the address-bar click and the pink selection keeper with Windows, and now.   Remove it:  .\install.ps1 -Remove
param([switch]$Remove)
$exe = Join-Path $PSScriptRoot 'SakuraKeys.exe'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Sakura Keys.lnk'
Get-Process SakuraKeys -ErrorAction SilentlyContinue | Stop-Process
if ($Remove) { if (Test-Path $link) { Remove-Item $link }; 'Sakura Keys removed.'; return }
Start-Sleep -Milliseconds 500   # lets Windows release the file
if (-not (Test-Path $exe) -or (Get-Item $exe).LastWriteTime -lt (Get-Item (Join-Path $PSScriptRoot 'SakuraKeys.cs')).LastWriteTime) { & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" -nologo -optimize+ -target:winexe "-out:$exe" (Join-Path $PSScriptRoot 'SakuraKeys.cs') }
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = $exe; $s.WorkingDirectory = $PSScriptRoot; $s.Description = 'Key click in the Chrome address bar, pink selection colour'; $s.Save()
Start-Process $exe
"Running: $([bool](Get-Process SakuraKeys -ErrorAction SilentlyContinue)); starts with Windows: $(Test-Path $link)"
