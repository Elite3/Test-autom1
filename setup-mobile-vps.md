# Accès Claude Code sur VPS via Tailscale (Mobile)

## Architecture

```
Téléphone (app SSH)
      │
      │ Tailscale VPN
      ▼
   VPS Linux
      │
      └── Claude Code (CLI)
```

## 1. Prérequis sur le VPS

### Installer Node.js (si absent)
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
```

### Installer Claude Code
```bash
npm install -g @anthropic-ai/claude-code
```

### Configurer la clé API Anthropic
```bash
export ANTHROPIC_API_KEY="sk-ant-..."
# Pour rendre permanent :
echo 'export ANTHROPIC_API_KEY="sk-ant-..."' >> ~/.bashrc
```

## 2. Tailscale sur le VPS

### Installer Tailscale
```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

### Vérifier l'IP Tailscale du VPS
```bash
tailscale ip -4
# Exemple : 100.64.x.x
```

### Autoriser SSH via Tailscale (UFW)
```bash
sudo ufw allow in on tailscale0 to any port 22
```

## 3. Application SSH sur le téléphone

### iOS
- **Blink Shell** (recommandé) — supporte mosh pour connexions instables
- **Termius** — interface graphique conviviale

### Android
- **Termux** + `pkg install openssh`
- **Termius**
- **JuiceSSH**

## 4. Connexion depuis le téléphone

```bash
# Remplacer par l'IP Tailscale de ton VPS
ssh user@100.64.x.x

# Ou avec une clé SSH (recommandé)
ssh -i ~/.ssh/id_ed25519 user@100.64.x.x
```

## 5. Lancer Claude Code sur le VPS

```bash
# Naviguer vers ton projet
cd /chemin/vers/projet

# Lancer Claude Code
claude
```

## 6. Conseil : utiliser tmux pour les sessions persistantes

Si la connexion se coupe, tmux garde ta session active.

```bash
# Installer tmux
sudo apt install tmux

# Démarrer une session nommée
tmux new -s claude

# Se reconnecter après déconnexion
tmux attach -t claude
```

## Résumé rapide

| Étape | Commande |
|-------|----------|
| IP Tailscale du VPS | `tailscale ip -4` |
| Connexion SSH | `ssh user@<ip-tailscale>` |
| Démarrer session tmux | `tmux new -s claude` |
| Lancer Claude Code | `claude` |
| Reprendre session | `tmux attach -t claude` |
