# Keeps the mouse pointer visible while typing.   Windows default again:  .\pointer.ps1 -Hide
param([switch]$Hide)
Add-Type -Name Pointer -Namespace Sakura -MemberDefinition '[DllImport("user32.dll", SetLastError = true)] public static extern bool SystemParametersInfo(uint a, uint b, System.IntPtr v, uint f); [DllImport("user32.dll", EntryPoint = "SystemParametersInfo")] public static extern bool Read(uint a, uint b, ref int v, uint f);'
$value = if ($Hide) { [IntPtr]1 } else { [IntPtr]::Zero }
[void][Sakura.Pointer]::SystemParametersInfo(0x1021, 0, $value, 3)   # SPI_SETMOUSEVANISH, saved for the next sign-in too
$now = 1; [void][Sakura.Pointer]::Read(0x1020, 0, [ref]$now, 0)
"Pointer hides while typing: $([bool]$now)"
