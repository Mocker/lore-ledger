#!/bin/bash
cd "$(dirname "$0")" || exit 1
if [ ! -d "node_modules" ]; then
  echo "First-time setup: installing LoreLedger dependencies..."
  npm install
fi
npm run build
echo "Starting LoreLedger in your browser..."
node dist/src/cli/index.js serve
