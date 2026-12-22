#!/usr/bin/env bash
# Instala o Nexo numa VPS Ubuntu/Debian e deixa ele rodando como serviço, com HTTPS pelo Tailscale.
# Uso (como root):  bash instalar-vps.sh
# Pode rodar de novo para atualizar o código ou trocar a senha/chave.
set -euo pipefail

REPO="https://github.com/khi121456/nexo.git"
USUARIO="nexo"
DIR_APP="/home/$USUARIO/nexo"
DIR_TRABALHO="/home/$USUARIO/trabalho"
ENV_FILE="/etc/nexo.env"
PORTA="8787"

[ "$(id -u)" -eq 0 ] || { echo "Rode como root (ou com sudo)."; exit 1; }

echo "==> 1/6 Pacotes do sistema"
apt-get update -y
apt-get install -y curl git ca-certificates

echo "==> 2/6 Node.js 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "==> 3/6 Usuário próprio para o Nexo (ele não roda como root)"
id "$USUARIO" >/dev/null 2>&1 || useradd -m -s /bin/bash "$USUARIO"
mkdir -p "$DIR_TRABALHO"
chown "$USUARIO:$USUARIO" "$DIR_TRABALHO"

echo "==> 4/6 Código do Nexo"
if [ -d "$DIR_APP/.git" ]; then
  sudo -u "$USUARIO" git -C "$DIR_APP" pull --ff-only
else
  sudo -u "$USUARIO" git clone "$REPO" "$DIR_APP"
fi
sudo -u "$USUARIO" bash -c "cd '$DIR_APP' && npm ci --omit=dev"

echo "==> 5/6 Chave da API e senha"
if [ ! -f "$ENV_FILE" ] || [ "${TROCAR_SEGREDOS:-}" = "1" ]; then
  read -r -s -p "Cole sua chave da API da Anthropic (não aparece na tela): " CHAVE; echo
  while :; do
    read -r -s -p "Crie a senha do app (mínimo 8 caracteres): " SENHA; echo
    [ "${#SENHA}" -ge 8 ] && break
    echo "Senha curta demais."
  done
  umask 077
  cat > "$ENV_FILE" <<EOF
ANTHROPIC_API_KEY=$CHAVE
NEXO_SENHA=$SENHA
NEXO_PASTA=$DIR_TRABALHO
PORT=$PORTA
HOST=127.0.0.1
EOF
  chmod 600 "$ENV_FILE"
else
  echo "Já configurado em $ENV_FILE (para trocar: TROCAR_SEGREDOS=1 bash instalar-vps.sh)."
fi

cat > /etc/systemd/system/nexo.service <<EOF
[Unit]
Description=Nexo - assistente de voz com Claude Code
After=network-online.target
Wants=network-online.target

[Service]
User=$USUARIO
WorkingDirectory=$DIR_APP
EnvironmentFile=$ENV_FILE
ExecStart=/usr/bin/env node server.mjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable nexo
systemctl restart nexo
sleep 2
systemctl --no-pager --lines=5 status nexo || true

echo "==> 6/6 HTTPS pelo Tailscale"
if ! command -v tailscale >/dev/null; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
if ! tailscale status >/dev/null 2>&1; then
  echo "Abra o link abaixo e entre na mesma conta do Tailscale que você vai usar no celular:"
  tailscale up
fi
tailscale serve --bg "$PORTA"
echo
echo "Pronto! Endereço para abrir no celular (com o Tailscale ligado nele):"
tailscale serve status | grep -o 'https://[^ ]*' | head -1 || true
echo
echo "Comandos úteis:"
echo "  journalctl -u nexo -f        # ver o que o Nexo está fazendo"
echo "  systemctl restart nexo       # reiniciar"
echo "  bash $DIR_APP/deploy/instalar-vps.sh   # atualizar"
