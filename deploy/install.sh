#!/usr/bin/env bash
set -euo pipefail

# TS3 Panel 幂等安装/更新脚本：依赖 → 前端构建 → systemd → 健康检查。
# 用法：bash deploy/install.sh   （需在项目根目录或任意位置执行均可，路径自适应）

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER_DIR="$ROOT/server"
WEB_DIR="$ROOT/web"
SERVICE_NAME="ts3-panel.service"
SERVICE_SRC="$ROOT/deploy/$SERVICE_NAME"
SERVICE_DST="/etc/systemd/system/$SERVICE_NAME"

# Node 可执行文件：优先用环境变量，其次 PATH 里的 node，最后回落到常见安装位置
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
[[ -z "$NODE_BIN" ]] && NODE_BIN="/usr/local/bin/node"

# 运行服务的用户名/组与项目绝对路径（供 systemd unit 模板替换）
SERVICE_USER="${SERVICE_USER:-$(id -un)}"
SERVICE_GROUP="${SERVICE_GROUP:-$(id -gn)}"

if [[ ! -f "$SERVER_DIR/package.json" || ! -f "$WEB_DIR/package.json" ]]; then
  echo "[install] 缺少 server/package.json 或 web/package.json" >&2
  exit 1
fi
if [[ ! -f "$SERVER_DIR/runtime.conf" ]]; then
  echo "[install] 缺少 $SERVER_DIR/runtime.conf（运行时配置，格式同 dotenv）" >&2
  exit 1
fi
if [[ ! -x "$NODE_BIN" ]]; then
  echo "[install] 找不到 Node：$NODE_BIN（可用 NODE_BIN=/path/to/node 指定）" >&2
  exit 1
fi

mkdir -p "$SERVER_DIR/data" "$ROOT/deploy"

echo "[install] 安装后端依赖"
cd "$SERVER_DIR"
if [[ -f package-lock.json ]]; then npm ci; else npm install; fi

echo "[install] 安装前端依赖并构建"
cd "$WEB_DIR"
if [[ -f package-lock.json ]]; then npm ci; else npm install; fi
npm run build

echo "[install] 安装 systemd unit"
# unit 模板里的 @SERVICE_USER@ / @PROJECT_ROOT@ / @NODE_BIN@ 占位符按当前环境替换，
# 这样仓库里的示例 unit 不绑定任何特定用户名或绝对路径。
RENDERED_UNIT="$(mktemp)"
trap 'rm -f "$RENDERED_UNIT"' EXIT
sed -e "s|@SERVICE_USER@|$SERVICE_USER|g" \
    -e "s|@SERVICE_GROUP@|$SERVICE_GROUP|g" \
    -e "s|@PROJECT_ROOT@|$ROOT|g" \
    -e "s|@NODE_BIN@|$NODE_BIN|g" \
    "$SERVICE_SRC" > "$RENDERED_UNIT"
sudo -n install -m 0644 "$RENDERED_UNIT" "$SERVICE_DST"
sudo -n systemctl daemon-reload
sudo -n systemctl enable --now "$SERVICE_NAME"
sudo -n systemctl restart "$SERVICE_NAME"

NGINX_SRC="$ROOT/deploy/nginx-ts3-panel.conf"
NGINX_DST="/etc/nginx/sites-available/ts3-panel"
if command -v nginx >/dev/null 2>&1 && [[ -f "$NGINX_SRC" ]]; then
  echo "[install] 安装 nginx 站点（127.0.0.1:4980 → 127.0.0.1:8090）"
  sudo -n install -m 0644 "$NGINX_SRC" "$NGINX_DST"
  sudo -n ln -sfn "$NGINX_DST" /etc/nginx/sites-enabled/ts3-panel
  if sudo -n nginx -t; then
    sudo -n systemctl reload nginx
  else
    echo "[install] nginx 配置校验失败，已保留旧配置运行" >&2
  fi
fi

echo "[install] 等待健康检查"
for _ in $(seq 1 30); do
  if curl -fsS --max-time 2 http://127.0.0.1:8090/api/health; then
    echo
    echo "[install] 完成：systemd=$SERVICE_NAME"
    echo "[install]   后端   http://127.0.0.1:8090（仅回环）"
    echo "[install]   面板   http://127.0.0.1:4980（仅回环，不映射公网）"
    echo "[install]   访问   ssh -N -L 4980:127.0.0.1:4980 <user>@<your-server> 然后开 http://127.0.0.1:4980/"
    exit 0
  fi
  sleep 1
done

echo "[install] 健康检查超时，请查看：sudo journalctl -u $SERVICE_NAME -n 100 --no-pager" >&2
exit 1
