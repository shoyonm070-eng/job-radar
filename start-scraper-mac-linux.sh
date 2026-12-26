#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js not found! Please install Node.js v20+ from https://nodejs.org"
  exit 1
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp ".env.example" ".env"
  echo "Created .env from .env.example."
  echo "Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env before starting."
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies for the first time..."
  npm install
fi

echo "Starting Standalone Scraper (no browser needed)..."
npm run scraper
