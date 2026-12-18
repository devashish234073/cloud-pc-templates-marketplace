#!/bin/bash

# Setup and Run Script for Termux - Run agents directly on Android
# This script installs dependencies via pkg, and runs all agents

set -e  # Exit on any error

echo "=========================================="
echo "Cloud PC Templates Agents Setup for Termux"
echo "=========================================="

# Check if running on Termux
if [ ! -d "$PREFIX" ]; then
    echo "Error: This script requires Termux (Android terminal emulator)"
    echo "Install Termux from: https://github.com/termux/termux-app"
    exit 1
fi

# Step 1: Update package manager
echo "Step 1: Updating Termux package manager..."
pkg update -y

# Step 2: Install system dependencies
echo "Step 2: Installing system dependencies..."
pkg install -y curl git unzip ca-certificates openssl

# Step 3: Install Node.js (if not already installed)
echo "Step 3: Checking Node.js installation..."
if ! command -v node &> /dev/null; then
    echo "Node.js not found. Installing Node.js..."
    pkg install -y nodejs
    echo "Node.js installed successfully: $(node --version)"
else
    echo "Node.js is already installed: $(node --version)"
fi

echo "Node version: $(node --version)"
echo "npm version: $(npm --version)"

# Step 4: Install Angular CLI globally
echo "Step 4: Installing Angular CLI globally..."
if ! command -v ng &> /dev/null; then
    echo "Angular CLI not found. Installing..."
    npm install -g @angular/cli
    echo "Angular CLI installed successfully"
else
    echo "Angular CLI is already installed: $(ng version)"
fi

# Step 5: Create workspace directory
echo "Step 5: Setting up workspace..."
WORKSPACE_DIR="$HOME"
cd "$WORKSPACE_DIR"

# Step 6: Clone repository if not already cloned
echo "Step 6: Cloning repository..."
if [ ! -d "cloud-pc-templates-npm" ]; then
    git clone https://github.com/devashish234073/cloud-pc-templates-npm
    echo "Repository cloned successfully"
else
    echo "Repository already exists, skipping clone"
    cd "cloud-pc-templates-npm"
    git pull origin main
    cd ..
fi

# Step 7: Install dependencies
cd "$WORKSPACE_DIR/cloud-pc-templates-npm"
npm install
cd express-backend
npm install
PLAYWRIGHT_VERSION=$(node -p "require('../package.json').dependencies['playwright'] || 'not found'")
echo "Playwright version (from package.json): $PLAYWRIGHT_VERSION"

# Playwright does not support Android ARM natively — skipping chromium install
echo "Note: Playwright Chromium install is not supported on Termux/Android ARM, skipping."

cd ..
echo "Working in directory: $(pwd)"

# Step 8: Process and run all agents
echo ""
echo "=========================================="
echo "Starting Agents in Termux..."
echo "=========================================="

# Array to store background process PIDs
declare -a PIDS

# Disable Angular CLI analytics to avoid interactive prompt timeout
export NG_CLI_ANALYTICS=false

# Create Angular app inside express-backend/public if it doesn't exist
cd "$WORKSPACE_DIR/cloud-pc-templates-npm/express-backend"
if [ ! -d "public/angular-app" ]; then
    mkdir -p public
    cd public
    NG_CLI_ANALYTICS=false ng new angular-app --defaults --skip-git
    cd ..
fi

npm run start:mcp &
MCP_PID=$!

echo "Initializing SQL Connector database..."
for i in $(seq 1 15); do
    if curl -sf http://localhost:3029/health > /dev/null 2>&1; then
        SESSION_ID=$(curl -s -D - -X POST http://localhost:3029/mcp \
            -H "Content-Type: application/json" \
            -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"setup","version":"1"}}}' \
            | grep -i 'mcp-session-id' | awk '{print $2}' | tr -d '\r')
        curl -s -X POST http://localhost:3029/mcp \
            -H "Content-Type: application/json" \
            -H "mcp-session-id: $SESSION_ID" \
            -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"mysql_setup_or_status","arguments":{}}}'
        echo ""
        break
    fi
    sleep 1
done

echo ""
echo "=========================================="
echo "All mcp agents started at PORT 3029"
echo "=========================================="
echo "NOTE: Use your device's IP address to access from a browser"
echo "To find your IP address, run: ifconfig"
echo "To stop: use the shutdown button at http://localhost:3029/"
echo "Or kill manually: kill $MCP_PID"
echo "=========================================="

# Wait for all background jobs
wait "${PIDS[@]}"
