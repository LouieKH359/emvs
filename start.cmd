@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [错误] 未找到 Node.js。请先安装 Node.js 24 或更高版本，然后重新运行 start.cmd。
  pause
  exit /b 1
)

if not exist "%~dp0tools\launcher\server.mjs" (
  echo [错误] 找不到 tools\launcher\server.mjs，仓库文件可能不完整。
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul
    echo [提示] 已根据 .env.example 创建 .env。
  ) else (
    echo [警告] 未找到 .env 和 .env.example，部分配置可能缺失。
  )
)

set "LAUNCHER_PORT="
if exist ".env" for /f "usebackq tokens=1,* delims==" %%A in (`findstr /b "LAUNCHER_PORT=" ".env" 2^>nul`) do set "LAUNCHER_PORT=%%B"
if not defined LAUNCHER_PORT set "LAUNCHER_PORT=5199"

echo 控制台已在 http://127.0.0.1:%LAUNCHER_PORT%；关闭本窗口会同时结束它启动的接口、网页和隧道；MySQL 容器保持运行。
echo 启动 MySQL / API / 网页 / 隧道请使用网页上的按钮。
echo.

rem 让 server.mjs 在监听成功后再打开浏览器；这里不再用 start/powershell 拼长命令行。
set "EMVS_OPEN_BROWSER=1"

node "%~dp0tools\launcher\server.mjs"
set "EXITCODE=%ERRORLEVEL%"

echo.
if "%EXITCODE%"=="0" (
  echo 控制台已退出。
) else (
  echo 控制台已退出（退出码 %EXITCODE%）。
)
endlocal & exit /b %EXITCODE%
