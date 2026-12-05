param(
  [Parameter(Mandatory=$true)][string]$DiaryRoot,
  [string]$Identity = "$env:USERPROFILE\.ssh\context-reader-journal-sync"
)
$ErrorActionPreference='Stop'
$interpreter=(Get-Command python.exe -ErrorAction Stop).Source
$background=Join-Path (Split-Path $interpreter) 'pythonw.exe'
if(!(Test-Path -LiteralPath $background)){throw 'A Python installation with pythonw.exe is required.'}
$rootPath=(Resolve-Path -LiteralPath $DiaryRoot).Path
$keyPath=(Resolve-Path -LiteralPath $Identity).Path
$folder=Join-Path $env:LOCALAPPDATA 'ContextReaderJournal'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'sync-clawbot-journal.py') -Destination $folder -Force
$script=Join-Path $folder 'sync-clawbot-journal.py'
$state=Join-Path $folder 'import-state.json'
$action=New-ScheduledTaskAction -Execute $background -Argument ('"{0}" --root "{1}" --identity "{2}" --state "{3}"' -f $script,$rootPath,$keyPath,$state)
$trigger=New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(5)) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName 'ContextReader-PrivateJournal' -Action $action -Trigger $trigger -Settings $settings -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -RunLevel Limited -Force | Select-Object TaskName,State
