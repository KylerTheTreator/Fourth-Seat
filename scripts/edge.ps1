Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { '{0} | {1} | {2}MB | {3}' -f $_.ProcessId, $_.CreationDate.ToString('HH:mm:ss'), [int]($_.WorkingSetSize/1MB), ($_.CommandLine.Substring(0, [Math]::Min(300, $_.CommandLine.Length))) }
Get-Date -Format HH:mm:ss
