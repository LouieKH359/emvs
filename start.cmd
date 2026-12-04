@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title EMVS 本機控制台

where node >nul 2>&1
if errorlevel 1 (
  echo [錯誤] 未找到 Node.js。請先安裝 Node.js 24 或更高版本，然後重新運行 start.cmd。
  pause
  exit /b 1
)

if not exist "%~dp0tools\launcher\server.mjs" (
  echo [錯誤] 找不到 tools\launcher\server.mjs，倉庫文件可能不完整。
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul
    echo [提示] 已根據 .env.example 創建 .env。
  ) else (
    echo [警告] 未找到 .env 和 .env.example，部分配置可能缺失。
  )
)

set "LAUNCHER_PORT="
if exist ".env" for /f "usebackq tokens=1,* delims==" %%A in (`findstr /b "LAUNCHER_PORT=" ".env" 2^>nul`) do set "LAUNCHER_PORT=%%B"
if not defined LAUNCHER_PORT set "LAUNCHER_PORT=5199"

echo 控制枱已在 http://127.0.0.1:%LAUNCHER_PORT%；關閉本窗口會同時結束它啓動的接口、網頁和隧道；MySQL 容器保持運行。
echo 啓動 MySQL / API / 網頁 / 隧道請使用網頁上的按鈕。
echo.

rem 讓 server.mjs 在監聽成功後再打開瀏覽器；這裡不再用 start/powershell 拼長命令行。
set "EMVS_OPEN_BROWSER=1"

node "%~dp0tools\launcher\server.mjs"
set "EXITCODE=%ERRORLEVEL%"

echo.
if "%EXITCODE%"=="0" (
  echo 控制台已退出。
) else (
  echo 控制台已退出（退出碼 %EXITCODE%）。
  rem 出錯時留住窗口，讓人看到錯誤；正常關閉則直接結束。
  pause
)
endlocal & exit /b %EXITCODE%
