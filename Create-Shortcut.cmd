@echo off
setlocal
set "SHIFT_GAME_DIR=%~dp0"
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $exe=Join-Path $env:SHIFT_GAME_DIR 'WillowsWhisper.exe'; if (!(Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Extract the entire game archive before running this file.' }; $name='Willow''s Whisper'; $desktop=[Environment]::GetFolderPath('DesktopDirectory'); $file=Join-Path $desktop ($name+'.lnk'); $link=(New-Object -ComObject WScript.Shell).CreateShortcut($file); $link.TargetPath=$exe; $link.WorkingDirectory=$env:SHIFT_GAME_DIR; $link.IconLocation=$exe+',0'; $link.Description=$name; $link.Save(); Write-Host $file"
if errorlevel 1 pause
