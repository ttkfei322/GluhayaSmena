@echo off
setlocal
pushd "%~dp0" || exit /b 1
if exist WillowsWhisper.exe goto :launch
set "station_csc=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%station_csc%" goto :failed
"%station_csc%" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:WillowsWhisper.ico /out:WillowsWhisper.new.exe /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:Microsoft.Web.WebView2.Core.dll /reference:Microsoft.Web.WebView2.WinForms.dll Source\Desktop.cs
if errorlevel 1 goto :failed
move /y WillowsWhisper.new.exe WillowsWhisper.exe >nul || goto :failed
:launch
start "" "%CD%\WillowsWhisper.exe"
popd
exit /b 0
:failed
echo Could not build the Windows launcher.
echo Extract the entire ZIP into a writable folder and use Windows x64 with .NET Framework 4.
pause
popd
exit /b 1
