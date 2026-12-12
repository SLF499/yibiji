@echo off
chcp 65001 >nul
cd /d "%~dp0"
title YiBiJi - Phone Access

where node >nul 2>nul
if not errorlevel 1 (
  node serve.js
  goto end
)

where python >nul 2>nul
if not errorlevel 1 (
  echo Node.js not found, falling back to Python...
  python -m http.server 8000 --bind 0.0.0.0
  goto end
)

echo.
echo Neither Node.js nor Python was found.
echo Please install Node.js (https://nodejs.org) and try again.

:end
echo.
echo Server stopped. Press any key to close.
pause >nul
