#!/bin/bash

echo "Starting Healthcare Platform..."
echo

ROOT="$(cd "$(dirname "$0")" && pwd)"

# Auth Service
osascript -e 'tell application "Terminal" to do script "cd \"'"$ROOT"'/services/auth\" && npm run dev"'
sleep 6

# Healthcare Service
osascript -e 'tell application "Terminal" to do script "cd \"'"$ROOT"'/services/healthcare\" && npm run dev"'
sleep 4

# Approvals Service
osascript -e 'tell application "Terminal" to do script "cd \"'"$ROOT"'/services/approvals\" && npm run dev"'
sleep 3

# Notifications Service
osascript -e 'tell application "Terminal" to do script "cd \"'"$ROOT"'/services/notifications\" && npm run dev"'
sleep 3

# AI Service
osascript -e 'tell application "Terminal" to do script "cd \"'"$ROOT"'/services/ai\" && python3 -m uvicorn src.main:app --reload --port 8000"'
sleep 4

# Frontend
osascript -e 'tell application "Terminal" to do script "cd \"'"$ROOT"'/frontend\" && npm run dev"'
sleep 8

open http://localhost:5173

echo "All services started!"