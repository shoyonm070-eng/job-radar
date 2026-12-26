@echo off
title Freelancer Radar — Headless Scraper (No Browser)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found! Please install Node.js v20+ from https://nodejs.org
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created .env from .env.example.
  echo Open .env and add your TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, then re-run this file.
  echo.
)

if not exist "node_modules" (
  echo Installing dependencies for the first time...
  call npm install
  if errorlevel 1 (
    echo npm install failed!
    pause
    exit /b 1
  )
)

echo.
echo Starting Standalone Scraper (no browser needed)...
echo Press Ctrl+C to stop.
echo.
call npm run scraper
pause
