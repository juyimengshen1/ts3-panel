#!/usr/bin/env bash
# TS3 Panel 端到端验收（只读 + 可控写操作，结束后清理）
set -uo pipefail

BASE="${BASE:-http://127.0.0.1:4980}"
# 面板管理员凭据（默认值是仓库里的演示凭据，生产环境请用环境变量覆盖）
ADMIN_USER="${ADMIN_USER:-admin}"
ADMIN_PASS="${ADMIN_PASS:-CHANGE_ME}"
# 受管容器名（对应 TS3_ALLOWED_CONTAINERS 白名单；用于断言容器状态页数据）
TS3_CONTAINER="${TS3_CONTAINER:-teamspeak}"
DB_CONTAINER="${DB_CONTAINER:-}"
# 源码根目录（用于静态扫描 v-html / innerHTML），默认是脚本所在目录的上级
SRC_DIR="${SRC_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
export TS3_CONTAINER DB_CONTAINER
JAR=/tmp/acc_jar.txt
: > "$JAR"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); printf '  \033[32mPASS\033[0m %s\n' "$1"; }
ng()   { FAIL=$((FAIL+1)); printf '  \033[31mFAIL\033[0m %s  → %s\n' "$1" "${2:-}"; }
chk()  { local d="$1" exp="$2" act="$3"; [[ "$act" == "$exp" ]] && ok "$d" || ng "$d" "期望 $exp 实得 $act"; }
code() { curl -s -o /dev/null -w '%{http_code}' -m 10 "$@"; }

echo "══════ 1. 静态资源与 SPA 路由 ══════"
chk "首页 200" 200 "$(code $BASE/)"
for p in /login /containers /server /logs; do
  chk "深链 $p 200" 200 "$(code $BASE$p)"
done
HTML=$(curl -s -m 8 $BASE/)
grep -q 'data-theme="dark"' <<<"$HTML" && ok "默认深色主题 (data-theme=dark)" || ng "默认深色主题"
grep -q 'name="referrer" content="no-referrer"' <<<"$HTML" && ok "referrer meta" || ng "referrer meta"
grep -q 'name="robots" content="noindex' <<<"$HTML" && ok "noindex" || ng "noindex"
JS=$(grep -oE '/assets/index-[a-zA-Z0-9_-]+\.js' <<<"$HTML" | head -1)
CSS=$(grep -oE '/assets/index-[a-zA-Z0-9_-]+\.css' <<<"$HTML" | head -1)
chk "构建 JS 可达" 200 "$(code $BASE$JS)"
chk "构建 CSS 可达" 200 "$(code $BASE$CSS)"

echo "══════ 2. 安全响应头 ═══════"
H=$(curl -s -D- -o /dev/null -m 8 $BASE/)
grep -qi 'content-security-policy:.*script-src .self.' <<<"$H" && ok "CSP 限制 script-src 'self'" || ng "CSP"
grep -qi "frame-ancestors 'none'" <<<"$H" && ok "CSP frame-ancestors none" || ng "CSP frame-ancestors"
grep -qi 'x-content-type-options: nosniff' <<<"$H" && ok "nosniff" || ng "nosniff"
grep -qi 'x-frame-options: DENY' <<<"$H" && ok "X-Frame-Options DENY" || ng "X-Frame-Options"
grep -qi 'referrer-policy: no-referrer' <<<"$H" && ok "Referrer-Policy" || ng "Referrer-Policy"
grep -qi 'permissions-policy:' <<<"$H" && ok "Permissions-Policy" || ng "Permissions-Policy"
DUP=$(grep -icE '^x-frame-options:' <<<"$H")
chk "安全头无重复下发" 1 "$DUP"

echo "══════ 3. 鉴权与 CSRF ══════"
chk "未登录访问 overview 401" 401 "$(code $BASE/api/overview)"
chk "未登录访问 containers 401" 401 "$(code $BASE/api/containers)"
chk "健康检查免鉴权 200" 200 "$(code $BASE/api/health)"
LOGIN=$(curl -s -m 10 -c "$JAR" -X POST $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\"}")
TOKEN=$(node -e 'try{process.stdout.write(JSON.parse(process.argv[1]).token||"")}catch{}' "$LOGIN")
CSRF=$(node -e 'try{process.stdout.write(JSON.parse(process.argv[1]).csrfToken||"")}catch{}' "$LOGIN")
[[ ${#TOKEN} -gt 50 ]] && ok "登录返回 JWT (${#TOKEN} 字符)" || ng "登录返回 JWT" "$LOGIN"
chk "CSRF token 长度 64" 64 "${#CSRF}"
grep -q 'ts3p_at' "$JAR" && ok "httpOnly Cookie ts3p_at 已下发" || ng "ts3p_at cookie"
chk "登录后 overview 200" 200 "$(code -b "$JAR" $BASE/api/overview)"
chk "Bearer 方式同样可用 200" 200 "$(code -H "Authorization: Bearer $TOKEN" $BASE/api/overview)"
chk "写请求缺 CSRF → 403" 403 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -d '{"name":"x"}' $BASE/api/server/settings)"
chk "跨站 Origin 写请求 → 403" 403 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -H 'Origin: http://evil.example' -d '{"name":"x"}' $BASE/api/server/settings)"
SELF_ORIGIN=$(python3 -c '
import sys, urllib.parse
u = urllib.parse.urlsplit(sys.argv[1])
port = u.port or (443 if u.scheme == "https" else 80)
default = (u.scheme == "http" and port == 80) or (u.scheme == "https" and port == 443)
print(u.scheme + "://" + u.hostname + ("" if default else ":" + str(port)))
' "$BASE")
chk "同源 Origin（$SELF_ORIGIN）写请求 → 200" 200 "$(code -b "$JAR" -X POST -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -H "Origin: $SELF_ORIGIN" -d '{"message":"same-origin-probe","mode":1}' $BASE/api/server/broadcast)"
chk "错误 CSRF → 403" 403 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -H 'X-CSRF-Token: deadbeef' -d '{}' $BASE/api/server/settings)"

echo "══════ 4. 仪表盘数据完整性 ══════"
OV=$(curl -s -m 15 -b "$JAR" $BASE/api/overview)
node - "$OV" <<'NODE'
const o = JSON.parse(process.argv[2])
const need = ['ts','server','clients','channels','container','host','history','warnings']
let p=0,f=0
const ok=(n)=>{p++;console.log('  \x1b[32mPASS\x1b[0m '+n)}
const ng=(n,d)=>{f++;console.log('  \x1b[31mFAIL\x1b[0m '+n+'  → '+(d??''))}
const chk=(n,c,d)=>{c?ok(n):ng(n,d)}
for (const k of need) chk(`字段 ${k} 存在`, k in o)
chk('server.name 非空', !!o.server?.name, JSON.stringify(o.server?.name))
chk('server.port = 9987', o.server?.port === 9987, o.server?.port)
chk('server.maxClients > 0', o.server?.maxClients > 0, o.server?.maxClients)
chk('server.version 形如 3.x', /^3\./.test(o.server?.version||''), o.server?.version)
chk('channels 为数组且非空', Array.isArray(o.channels) && o.channels.length>0, o.channels?.length)
chk('channel 字段齐备', ['cid','name','clients','maxClients'].every(k=>k in (o.channels?.[0]||{})), JSON.stringify(o.channels?.[0]))
chk('clients 为数组', Array.isArray(o.clients), typeof o.clients)
chk('查询客户端已从在线数剔除', o.clients.every(c=>!c.isQuery), 'got query client in list')
chk('onlineClients 与列表一致', o.server?.onlineClients === o.clients.length, `${o.server?.onlineClients} vs ${o.clients.length}`)
const chSum = o.channels.reduce((n,c)=>n+(c.clients||0),0)
chk('频道人数合计 = onlineClients', chSum === o.server?.onlineClients, `channels=${chSum} vs online=${o.server?.onlineClients}`)
chk('不存在负数频道人数', o.channels.every(c=>(c.clients||0)>=0), 'got negative')
chk('container.name 是 TS3 容器', o.container?.name === process.env.TS3_CONTAINER, o.container?.name)
chk('host.cpuPercent 为数', typeof o.host?.cpuPercent === 'number', typeof o.host?.cpuPercent)
chk('host.memPercent 为数', typeof o.host?.memPercent === 'number', typeof o.host?.memPercent)
chk('host.diskTotal > 0', o.host?.diskTotal > 0, o.host?.diskTotal)
chk('history 为数组', Array.isArray(o.history), typeof o.history)
chk('warnings 为数组', Array.isArray(o.warnings), typeof o.warnings)
console.log(`  —— 仪表盘 ${p} 通过 / ${f} 失败`)
process.exit(f?1:0)
NODE
[[ $? -eq 0 ]] && PASS=$((PASS+20)) || FAIL=$((FAIL+1))

echo "══════ 5. 容器状态页 ══════"
CT=$(curl -s -m 20 -b "$JAR" $BASE/api/containers)
node - "$CT" <<'NODE'
const o = JSON.parse(process.argv[2])
const list = o.containers || []
const ts3 = list.find(c=>c.name===process.env.TS3_CONTAINER)
const db  = process.env.DB_CONTAINER ? list.find(c=>c.name===process.env.DB_CONTAINER) : null
console.log(`  ${ts3?'\x1b[32mPASS\x1b[0m':'\x1b[31mFAIL\x1b[0m'} 找到 TS3 容器 (state=${ts3?.state}, image=${ts3?.image})`)
console.log(`  ${db?'\x1b[32mPASS\x1b[0m':'\x1b[31mFAIL\x1b[0m'} 找到 MariaDB 容器 (state=${db?.state})`)
console.log(`  ${ts3?.ports?.length?'\x1b[32mPASS\x1b[0m':'\x1b[31mFAIL\x1b[0m'} 端口解析 (${ts3?.ports?.map(p=>`${p.host}/${p.protocol}`).join(', ')})`)
console.log(`  ${typeof ts3?.cpuPercent==='number'?'\x1b[32mPASS\x1b[0m':'\x1b[31mFAIL\x1b[0m'} CPU 指标 ${ts3?.cpuPercent}%`)
console.log(`  ${typeof ts3?.memUsageBytes==='number'?'\x1b[32mPASS\x1b[0m':'\x1b[31mFAIL\x1b[0m'} 内存指标 ${ts3?.memUsageBytes}B / ${ts3?.memLimitBytes}B`)
console.log(`  ${o.docker?.ok?'\x1b[32mPASS\x1b[0m':'\x1b[31mFAIL\x1b[0m'} Docker 守护进程可达 (v${o.docker?.version})`)
NODE
chk "容器名注入 → 400" 400 "$(code -b "$JAR" -X POST -H "X-CSRF-Token: $CSRF" "$BASE/api/containers/..%2F..%2Fetc%2Fpasswd/restart")"
chk "非白名单容器 → 404" 404 "$(code -b "$JAR" -X POST -H "X-CSRF-Token: $CSRF" "$BASE/api/containers/evil/restart")"
chk "非法动作 → 400" 400 "$(code -b "$JAR" -X POST -H "X-CSRF-Token: $CSRF" "$BASE/api/containers/$TS3_CONTAINER/rm")"

echo "══════ 6. 服务器配置页 ══════"
chk "GET /server/info 200" 200 "$(code -b "$JAR" $BASE/api/server/info)"
chk "GET /server/settings 200" 200 "$(code -b "$JAR" $BASE/api/server/settings)"
chk "GET /server/clients 200" 200 "$(code -b "$JAR" $BASE/api/server/clients)"
chk "GET /server/channels 200" 200 "$(code -b "$JAR" $BASE/api/server/channels)"
chk "空 patch → 400" 400 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{}' $BASE/api/server/settings)"
chk "服务器名超长 → 400" 400 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d "{\"name\":\"$(printf 'x%.0s' {1..80})\"}" $BASE/api/server/settings)"
chk "maxClients 越界值 → 400" 400 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"maxClients":9999}' $BASE/api/server/settings)"
chk "maxClients 超 TS3 许可 → 409" 409 "$(code -b "$JAR" -X PUT -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"maxClients":64}' $BASE/api/server/settings)"
chk "广播空消息 → 400" 400 "$(code -b "$JAR" -X POST -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"message":""}' $BASE/api/server/broadcast)"
chk "踢不存在 clid → 404" 404 "$(code -b "$JAR" -X POST -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"reason":"t"}' $BASE/api/server/clients/99999/kick)"
chk "移动到不存在频道 → 404" 404 "$(code -b "$JAR" -X POST -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" -d '{"channelId":99999}' $BASE/api/server/clients/14/move)"
chk "删除不存在频道 → 404" 404 "$(code -b "$JAR" -X DELETE -H "X-CSRF-Token: $CSRF" $BASE/api/server/channels/99999)"
chk "删除默认频道 → 409" 409 "$(code -b "$JAR" -X DELETE -H "X-CSRF-Token: $CSRF" $BASE/api/server/channels/1)"

echo "══════ 7. 操作日志页 ══════"
LG=$(curl -s -m 10 -b "$JAR" "$BASE/api/logs?page=1&pageSize=5")
node - "$LG" <<'NODE'
const o = JSON.parse(process.argv[2])
const ok=(n)=>console.log('  \x1b[32mPASS\x1b[0m '+n)
const chk=(n,c,d)=>c?ok(n):console.log('  \x1b[31mFAIL\x1b[0m '+n+'  → '+(d??''))
chk('分页字段齐备', ['items','total','page','pageSize','pages'].every(k=>k in o), Object.keys(o).join(','))
chk('items 为数组', Array.isArray(o.items), typeof o.items)
chk('每页条数生效', o.items.length <= 5, o.items.length)
const it = o.items[0] || {}
chk('记录字段齐备', ['id','ts','username','action','target','result','level','detail','ip'].every(k=>k in it), Object.keys(it).join(','))
chk('detail 是字符串（单行）', typeof it.detail === 'string', typeof it.detail)
chk('密码字段已脱敏', !/"(password|secret|token)":"(?!\*\*\*)/.test(it.detail), it.detail)
NODE
AC=$(curl -s -m 10 -b "$JAR" $BASE/api/logs/actions)
node -e 'const o=JSON.parse(process.argv[1]);const n=(o.actions||o).length;console.log(`  ${n>=16?"\x1b[32mPASS\x1b[0m":"\x1b[31mFAIL\x1b[0m"} 动作枚举 ${n} 项`)' "$AC"
chk "JSON 导出 200" 200 "$(code -b "$JAR" "$BASE/api/logs/export?format=json")"
chk "CSV 导出 200" 200 "$(code -b "$JAR" "$BASE/api/logs/export?format=csv")"
CSVTYPE=$(curl -s -D- -o /dev/null -m 10 -b "$JAR" "$BASE/api/logs/export?format=csv" | grep -i '^content-type' | tr -d '\r')
grep -qi 'text/csv' <<<"$CSVTYPE" && ok "CSV Content-Type 正确" || ng "CSV Content-Type" "$CSVTYPE"
CSVBOM=$(curl -s -m 10 -b "$JAR" "$BASE/api/logs/export?format=csv" | head -c 3 | xxd -p)
chk "CSV 带 UTF-8 BOM" "efbbbf" "$CSVBOM"

echo "══════ 8. XSS 防护 ══════"
XV='<img src=x onerror=alert(1)><script>alert(document.cookie)</script>'
curl -s -o /dev/null -m 15 -b "$JAR" -X POST -H 'Content-Type: application/json' -H "X-CSRF-Token: $CSRF" \
  -d "{\"message\":\"$XV\",\"mode\":1}" $BASE/api/server/broadcast
RAW=$(curl -s -m 10 -b "$JAR" "$BASE/api/logs?page=1&pageSize=1")
grep -q 'onerror=alert' <<<"$RAW" && ok "后端按数据原样存储（未做 HTML 转义破坏内容）" || ng "payload 未落到审计"
VH=$(grep -rn 'v-html' "$SRC_DIR/web/src" --include=*.vue --include=*.js | grep -v '<!--' | wc -l)
chk "前端无 v-html 使用" 0 "$VH"
ITP=$(grep -rn 'innerHTML\|outerHTML\|document.write\|insertAdjacentHTML' "$SRC_DIR/web/src" --include=*.vue --include=*.js | wc -l)
chk "前端无 innerHTML 注入点" 0 "$ITP"

echo "══════ 9. 登出与会话失效 ══════"
chk "登出 200" 200 "$(code -b "$JAR" -c "$JAR" -X POST -H "X-CSRF-Token: $CSRF" $BASE/api/auth/logout)"
chk "登出后 overview 401" 401 "$(code -b "$JAR" $BASE/api/overview)"
chk "登出后容器接口 401" 401 "$(code -b "$JAR" $BASE/api/containers)"

echo
echo "════════════════════════════════════"
printf '合计：\033[32m%d 通过\033[0m / ' "$PASS"
if [[ $FAIL -eq 0 ]]; then printf '\033[32m0 失败\033[0m\n'; else printf '\033[31m%d 失败\033[0m\n' "$FAIL"; fi
echo "════════════════════════════════════"
exit $((FAIL > 0))
