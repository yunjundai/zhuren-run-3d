#!/bin/zsh
# 竹仁跑跑 連線主機：Mac 用的啟動檔（在 Finder 裡雙擊）
# 電腦有裝 Node.js 就直接用；沒有的話用同資料夾裡的「竹仁跑跑連線主機-mac」（Apple 晶片的 Mac 用）
cd "$(dirname "$0")"
export PATH=/opt/homebrew/bin:/usr/local/bin:$HOME/.npm-global/bin:$PATH
if command -v node >/dev/null 2>&1; then
  exec node zhuren-host.js
fi
B="./竹仁跑跑連線主機-mac"
if [ "$(uname -m)" != "arm64" ]; then
  echo "這台是 Intel 晶片的 Mac：請先到 https://nodejs.org 安裝 Node.js，再雙擊這個檔案一次。"
  read -k 1 "?按任意鍵關閉…"; exit 1
fi
xattr -d com.apple.quarantine "$B" 2>/dev/null
chmod +x "$B"
codesign -v "$B" 2>/dev/null || codesign --force --sign - "$B" 2>/dev/null   # 第一次執行：幫程式加上本機簽章，Mac 才肯執行
exec "$B"
