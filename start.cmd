@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title EMVS local console

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 24 or newer is required. Install it and run start.cmd again.
  pause
  exit /b 1
)

if not exist "%~dp0tools\launcher\server.mjs" (
  echo [ERROR] tools\launcher\server.mjs is missing. The folder may be incomplete.
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul
    echo [INFO] Created .env from .env.example.
  ) else (
    echo [WARN] .env and .env.example are both missing.
  )
)

set "LAUNCHER_PORT="
if exist ".env" for /f "usebackq tokens=1,* delims==" %%A in (`findstr /b "LAUNCHER_PORT=" ".env" 2^>nul`) do set "LAUNCHER_PORT=%%B"
if not defined LAUNCHER_PORT set "LAUNCHER_PORT=5199"

echo Console: http://127.0.0.1:%LAUNCHER_PORT%
echo Keep this window open. Closing it stops the API, web app and tunnel.
echo Use the buttons on the page to start or stop services.
echo.

set "EMVS_OPEN_BROWSER=1"

node "%~dp0tools\launcher\server.mjs"
set "EXITCODE=%ERRORLEVEL%"

echo.
if "%EXITCODE%"=="0" (
  echo Console closed.
) else (
  echo Console exited with code %EXITCODE%.
  pause
)
endlocal & exit /b %EXITCODE%
