#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if curl --silent --fail --max-time 2 http://127.0.0.1:8791/manifest.webmanifest | grep -q 'PrepOS'; then
  open 'http://127.0.0.1:8791/'
  exit 0
fi
for runtime in python3 /opt/homebrew/bin/python3.12 /opt/homebrew/bin/python3 /usr/local/bin/python3 "$HOME/.pyenv/shims/python3"; do
  if "$runtime" -c 'import sys,sqlite3; assert sys.version_info >= (3,10); sqlite3.connect(":memory:").execute("SELECT json_valid(1)")' >/dev/null 2>&1; then
    echo '正在启动 PrepOS。使用期间请保留这个窗口，按 Control + C 停止服务。'
    exec "$runtime" server.py --open
  fi
done
echo '暂未找到合适的 Python 3.10+，先打开本机练习模式。'
open "$PWD/index.html"
