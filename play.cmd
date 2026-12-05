@echo off
rem Nutcracker and the Gift Factory: double-click to play on Windows.
rem Installs Node.js if needed, installs the game's packages once, starts the local server
rem and opens the game in your browser. Close this window to stop the game.
setlocal
cd /d "%~dp0"
title Nutcracker and the Gift Factory

call :check_node
if not errorlevel 1 goto packages

echo Node.js 22 or newer is needed. Installing Node.js LTS with winget...
where winget >nul 2>nul
if errorlevel 1 goto no_winget
winget install --id OpenJS.NodeJS.LTS --exact --accept-package-agreements --accept-source-agreements
rem winget does not update PATH in a window that is already open.
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call :check_node
if errorlevel 1 goto node_failed

:packages
if exist "node_modules\.package-lock.json" goto run
echo Installing the game's packages (first run only)...
call npm ci --no-audit --no-fund
if errorlevel 1 goto packages_failed

:run
echo Starting the game. It opens in your browser in a moment.
call npm run dev -- --open
goto end

:check_node
where node >nul 2>nul
if errorlevel 1 exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
exit /b %errorlevel%

:no_winget
echo winget is not available on this computer.
echo Install Node.js LTS from https://nodejs.org and double-click play.cmd again.
start "" https://nodejs.org/en/download
goto fail

:node_failed
echo Node.js could not be installed. Install it from https://nodejs.org and try again.
goto fail

:packages_failed
echo Installing packages failed. Check your internet connection and try again.
goto fail

:fail
pause
exit /b 1

:end
endlocal
