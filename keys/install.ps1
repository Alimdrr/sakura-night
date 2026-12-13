# Starts the address-bar click with Windows, and now.   Remove it:  .\install.ps1 -Remove
param([switch]$Remove)
$exe = Join-Path $PSScriptRoot 'SakuraKeys.exe'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Sakura Keys.lnk'
Get-Process SakuraKeys -ErrorAction SilentlyContinue | Stop-Process
if ($Remove) { if (Test-Path $link) { Remove-Item $link }; 'Sakura Keys removed.'; return }
if (-not (Test-Path $exe)) { & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" -nologo -optimize+ -target:winexe "-out:$exe" (Join-Path $PSScriptRoot 'SakuraKeys.cs') }
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = $exe; $s.WorkingDirectory = $PSScriptRoot; $s.Description = 'Soft key click in the Chrome address bar'; $s.Save()
Start-Process $exe
"Running: $([bool](Get-Process SakuraKeys -ErrorAction SilentlyContinue)); starts with Windows: $(Test-Path $link)"
