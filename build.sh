#!/bin/bash
set -e

npm run build
chmod +x dist/app.js
npm install -g . --prefix "$HOME/Code"
dashboard
