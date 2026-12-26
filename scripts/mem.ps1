$os = Get-CimInstance Win32_OperatingSystem
"free_MB=" + [int]($os.FreePhysicalMemory/1024)
Get-Process claude,node,chrome,msedge -ErrorAction SilentlyContinue | Group-Object Name | ForEach-Object { $_.Name + " x" + $_.Count + " " + [int](($_.Group | Measure-Object WorkingSet64 -Sum).Sum/1MB) + "MB" }
