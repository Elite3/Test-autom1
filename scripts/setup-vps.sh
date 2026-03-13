#!/bin/bash
# Script d'installation : Claude Code + Tailscale sur VPS
# Usage : bash setup-vps.sh

set -e

echo "=== Installation Claude Code + Tailscale ==="

# 1. Node.js
if ! command -v node &>/dev/null; then
    echo "[1/4] Installation Node.js..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
else
    echo "[1/4] Node.js déjà installé ($(node -v))"
fi

# 2. Claude Code
if ! command -v claude &>/dev/null; then
    echo "[2/4] Installation Claude Code..."
    npm install -g @anthropic-ai/claude-code
else
    echo "[2/4] Claude Code déjà installé"
fi

# 3. Tailscale
if ! command -v tailscale &>/dev/null; then
    echo "[3/4] Installation Tailscale..."
    curl -fsSL https://tailscale.com/install.sh | sh
else
    echo "[3/4] Tailscale déjà installé"
fi

# 4. tmux
if ! command -v tmux &>/dev/null; then
    echo "[4/4] Installation tmux..."
    sudo apt-get install -y tmux
else
    echo "[4/4] tmux déjà installé"
fi

echo ""
echo "=== Installation terminée ==="
echo ""
echo "Étapes suivantes :"
echo "  1. sudo tailscale up"
echo "  2. tailscale ip -4  (noter l'IP)"
echo "  3. export ANTHROPIC_API_KEY='sk-ant-...'"
echo "  4. tmux new -s claude && claude"
