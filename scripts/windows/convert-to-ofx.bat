@echo off
setlocal enabledelayedexpansion

REM ==============================================================================
REM ekstre2ofx - Windows Right-Click / SendTo Helper
REM Converts given PDF statement(s) into OFX 1.02 format.
REM ==============================================================================

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..\..") do set "PROJECT_DIR=%%~fI"

if "%~1"=="" (
  echo Kullanim: %~nx0 ^<ekstre_dosyasi.pdf^> ...
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo Hata: npm bulunamadi. Lutfen Node.js kurulu oldugundan emin olun.
  pause
  exit /b 1
)

set "FAIL_COUNT=0"

:loop
if "%~1"=="" goto done
set "FILE=%~1"
echo Donusturuluyor: "%~nx1"
call npm --prefix "%PROJECT_DIR%" start -- "%FILE%" --format ofx
if errorlevel 1 (
  set /a FAIL_COUNT+=1
  echo Hata: "%~nx1" islenemedi.
)
shift
goto loop

:done
if %FAIL_COUNT% gtr 0 (
  echo %FAIL_COUNT% dosya donusturulemedi.
  pause
  exit /b %FAIL_COUNT%
)
exit /b 0
