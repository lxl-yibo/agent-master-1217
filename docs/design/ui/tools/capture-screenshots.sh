#!/usr/bin/env bash
# 辰光 Agent 控制台 — 原型高清截图
# 使用本机 Chrome/Edge 无头模式，按 2 倍像素密度截取整页长图，输出到 ../png/
#
# 流程：先在临时副本里注入一段测量脚本，用 --dump-dom 读取页面滚动高度，
# 再以 1440 × 页面高度（最小 1000）的视口截图，保证长页面底部不被裁切。
#
# 用法：
#   bash tools/capture-screenshots.sh               # 截取全部页面
#   bash tools/capture-screenshots.sh 01-login.html # 只截取指定页面

set -uo pipefail

UI_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$UI_DIR/png"
WIDTH=1440
SCALE=2
BUDGET=3000   # 虚拟时间预算（ms），保证脚本渲染与入场动效完成
MEASURE_FILE="$UI_DIR/.measure-height.tmp.html"

BROWSER=""
for candidate in \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  "/c/Program Files/Microsoft/Edge/Application/msedge.exe" \
  "google-chrome" "chromium" "chromium-browser"; do
  if command -v "$candidate" >/dev/null 2>&1 || [ -x "$candidate" ]; then
    BROWSER="$candidate"
    break
  fi
done

if [ -z "$BROWSER" ]; then
  echo "未找到 Chrome 或 Edge，无法截图。" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"

if [ "$#" -gt 0 ]; then
  PAGES=("$@")
else
  PAGES=()
  while IFS= read -r f; do
    PAGES+=("$(basename "$f")")
  done < <(ls -1 "$UI_DIR"/[0-9][0-9]-*.html | sort)
fi

# 把 MSYS 风格的 /d/... 路径转成 Windows 路径；优先用 cygpath，失败时回退 sed
to_win() {
  local out=""
  if command -v cygpath >/dev/null 2>&1; then
    out="$(cygpath -w "$1" 2>/dev/null)"
  fi
  if [ -z "$out" ]; then
    out="$(printf '%s' "$1" | sed -e 's|^/\([a-z]\)/|\1:/|' -e 's|/|\\|g' 2>/dev/null)"
  fi
  printf '%s' "$out"
}

trap 'rm -f "$MEASURE_FILE"' EXIT

# 测量页面内容高度（与截图同宽，隐藏滚动条以免宽度偏差）；失败时输出空串
measure_height() {
  local page="$1" dom h
  sed 's|</body>|<script>addEventListener("load",function(){document.documentElement.setAttribute("data-h",document.documentElement.scrollHeight)});</script></body>|' \
    "$UI_DIR/$page" > "$MEASURE_FILE"
  dom="$("$BROWSER" --headless=old --disable-gpu --hide-scrollbars --no-first-run \
    --disable-extensions --window-size="$WIDTH,1000" --virtual-time-budget="$BUDGET" \
    --dump-dom "file:///$(to_win "$MEASURE_FILE")" 2>/dev/null)"
  h="$(printf '%s' "$dom" | grep -o 'data-h="[0-9]*"' | head -1 | grep -o '[0-9]*')"
  case "$h" in
    ''|*[!0-9]*) h="" ;;
  esac
  printf '%s' "$h"
}

status=0
for page in "${PAGES[@]}"; do
  name="${page%.html}.png"
  dst="$(to_win "$OUT_DIR/$name")"
  src="file:///$(to_win "$UI_DIR/$page")"

  if [ "$src" = "file:///" ] || [ -z "$dst" ]; then
    printf '  ✗ %s（路径转换失败，请检查 cygpath / sed）\n' "$name"
    status=1
    continue
  fi

  height="$(measure_height "$page")"
  if [ -z "$height" ]; then
    printf '  ! %s 页面高度测量失败，回退 1000px\n' "$page"
    height=1000
    status=1
  elif [ "$height" -lt 1000 ]; then
    height=1000   # 短页面保底 1000px 视口（与 1440×1000 基线一致）
  fi

  rm -f "$OUT_DIR/$name"
  "$BROWSER" --headless=old --disable-gpu --hide-scrollbars --no-first-run \
    --disable-extensions --force-device-scale-factor="$SCALE" \
    --window-size="$WIDTH,$height" --virtual-time-budget="$BUDGET" \
    --screenshot="$dst" "$src" >/dev/null 2>&1

  if [ -f "$OUT_DIR/$name" ]; then
    printf '  ✓ %s（%s×%s）\n' "$name" "$((WIDTH * SCALE))" "$((height * SCALE))"
  else
    printf '  ✗ %s（截图失败）\n' "$name"
    status=1
  fi
done

echo "输出目录：$OUT_DIR"
exit "$status"
