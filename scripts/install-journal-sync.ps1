param(
  [string]$DiaryRoot,
  [string]$ExperimentDocument,
  [string]$Identity = "$env:USERPROFILE\.ssh\context-reader-journal-sync"
)
$ErrorActionPreference='Stop'
$taskName='ContextReader-PrivateJournal'
$folder=Join-Path $env:LOCALAPPDATA 'ContextReaderJournal'
$script=Join-Path $folder 'sync-clawbot-journal.py'
if ($ExperimentDocument) {
  $documentPath=(Resolve-Path -LiteralPath $ExperimentDocument).Path
  $DiaryRoot=Split-Path $documentPath
  $taskName='ContextReader-ExperimentLog'
  $script=Join-Path $folder 'sync-clawbot-experiment.py'
}
$source=Join-Path $PSScriptRoot 'sync-clawbot-journal.py'
if (!$DiaryRoot) {
  $task=Get-ScheduledTask -TaskName $taskName -ErrorAction Stop
  if (@($task.Actions).Count -ne 1 -or !$task.Actions[0].Arguments.StartsWith(('"{0}" ' -f $script), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Existing task uses a different installation. Supply -DiaryRoot to configure it explicitly.'
  }
} else {
  $interpreter=(Get-Command python.exe -ErrorAction Stop).Source
  $background=Join-Path (Split-Path $interpreter) 'pythonw.exe'
  if(!(Test-Path -LiteralPath $background)){throw 'A Python installation with pythonw.exe is required.'}
  $rootPath=(Resolve-Path -LiteralPath $DiaryRoot).Path
  $keyPath=(Resolve-Path -LiteralPath $Identity).Path
}
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$staged=Join-Path $folder ("sync-" + [guid]::NewGuid().ToString() + ".tmp")
try {
  Copy-Item -LiteralPath $source -Destination $staged
  if (Test-Path -LiteralPath $script) {
    [IO.File]::Replace($staged,$script,($script+'.previous'))
  } else {
    [IO.File]::Move($staged,$script)
  }
} finally {
  if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged }
}
if ($DiaryRoot) {
  $state=Join-Path $folder 'import-state.json'
  if ($ExperimentDocument) {$state=Join-Path $folder 'experiment-state.json'}
  $arguments=('"{0}" --root "{1}" --identity "{2}" --state "{3}"' -f $script,$rootPath,$keyPath,$state)
  if ($ExperimentDocument) {$arguments+=(' --experiment "{0}"' -f $documentPath)}
  $action=New-ScheduledTaskAction -Execute $background -Argument $arguments
  $trigger=New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(5)) -RepetitionInterval (New-TimeSpan -Minutes 5)
  $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -RunLevel Limited -Force | Out-Null
}
$started=Get-Date
Start-ScheduledTask -TaskName $taskName
Write-Host 'Two-way journal sync installed. Checking the first run...'
for ($i=0; $i -lt 90; $i++) {
  Start-Sleep -Seconds 1
  $task=Get-ScheduledTask -TaskName $taskName
  $info=Get-ScheduledTaskInfo -TaskName $taskName
  if ($task.State -ne 'Running' -and $info.LastRunTime -ge $started.AddSeconds(-2)) {
    if ($info.LastTaskResult -ne 0) { throw ("Sync needs another attempt (task result {0}). Check the network and close the daily Word file." -f $info.LastTaskResult) }
    Write-Host 'Sync completed. The scheduled task will check again every five minutes.'
    return
  }
}
Write-Host 'Installed. The scheduled task will continue checking every five minutes.'
