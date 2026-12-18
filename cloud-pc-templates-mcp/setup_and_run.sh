#!/bin/bash

# Setup and Run Script - Equivalent to Dockerfile without Docker
# This script installs dependencies, clones the repository, and runs all agents

set -e  # Exit on any error

echo "=========================================="
echo "Cloud PC Templates Agents Setup"
echo "=========================================="

# Check if running on Ubuntu/Debian
if ! command -v apt-get &> /dev/null; then
    echo "Error: This script requires apt-get (Ubuntu/Debian-based system)"
    exit 1
fi

if [ ! -d "cloud-pc-templates-marketplace" ]; then
    # Step 1: Update package manager
    echo "Step 1: Updating package manager..."
    sudo apt-get update

    # Step 2: Install system dependencies
    echo "Step 2: Installing system dependencies..."
    sudo apt-get install -y curl git unzip ca-certificates
fi
# Step 3: Install the current Node.js LTS version
echo "Step 3: Checking Node.js LTS installation..."

if ! command -v node &> /dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
    echo "Installing Node.js 24.x LTS..."
    curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
    sudo apt-get install -y nodejs
    echo "Node.js LTS installed successfully"
else
    echo "Node.js is already installed: $(node --version)"
fi

echo "Node version: $(node --version)"
echo "npm version: $(npm --version)"

# Step 4: Install Angular CLI globally
echo "Step 4: Installing Angular CLI globally..."
if ! command -v ng &> /dev/null; then
    echo "Angular CLI not found. Installing..."
    npm install -g @angular/cli || sudo -E npm install -g @angular/cli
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

# Step 7: Navigate to JS-AGENTS directory
cd "$WORKSPACE_DIR/cloud-pc-templates-npm"
npm install
cd express-backend
npm install
PLAYWRIGHT_VERSION=$(node -p "require('../package.json').dependencies['playwright'] || 'not found'")
echo "Playwright version (from package.json): $PLAYWRIGHT_VERSION"
npx playwright install chromium
LATEST_CHROMIUM=$(find $HOME/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium-*' 2>/dev/null | sort -V | tail -1)
find $HOME/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium-*' 2>/dev/null | sort -V | head -n -1 | while read -r dir; do
    echo "Older Playwright chromium detected: $dir — deleting..."
    rm -rf "$dir"
done
find $HOME/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium_headless_shell-*' 2>/dev/null | sort -V | head -n -1 | while read -r dir; do
    echo "Older Playwright chromium_headless_shell detected: $dir — deleting..."
    rm -rf "$dir"
done
CHROMIUM_DIR=$(find $HOME/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium-*' 2>/dev/null | sort -V | tail -1)
CHROMIUM_BIN=$(find "$CHROMIUM_DIR" -name 'chrome' -type f 2>/dev/null | head -1)
CHROMIUM_VERSION=$("$CHROMIUM_BIN" --version 2>/dev/null || echo 'unknown')
echo "Chromium version: $CHROMIUM_VERSION"
echo "Chromium folder: $CHROMIUM_DIR"
cd ..
echo "Working in directory: $(pwd)"

# Step 8: Process and run all agents
echo ""
echo "=========================================="
echo "Starting Agents..."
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

# Step 10: Wait for all background processes
echo ""
echo "=========================================="
echo "All mcp agents started at PORT 3029"
echo "=========================================="
echo "To stop: use the shutdown button at http://localhost:3029/"
echo "PID: $MCP_PID"
echo "=========================================="

# Wait for all background jobs
wait "${PIDS[@]}"
