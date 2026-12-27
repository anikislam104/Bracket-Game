@echo off
title Bracket Game
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run the local server. Install it from https://nodejs.org
  pause
  exit /b 1
)
node server.js
pause
