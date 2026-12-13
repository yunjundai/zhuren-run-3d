這裡放連線版遊戲（不放進 git）。產生方式：
  python3 tools/assemble.py <2D 版 index.html> game/src/main_net.js --net
  esbuild 打包成 www/game.js，其他檔案從 game/ 複製，index.html 的開場動畫略過條件加上 net
