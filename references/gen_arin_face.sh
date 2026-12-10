#!/bin/zsh
# 竹仁跑跑3D：阿仁臉部五官貼圖（Codex CLI 生圖）；已存在就跳過
export PATH=/opt/homebrew/bin:/usr/local/bin:$HOME/.npm-global/bin:$PATH
D=~/Desktop/遊戲設計/竹仁跑跑3D; cd $D
gen() { local out=$1; shift; local p=$1; shift
  [ -f $out ] && { echo "已有 $out"; return; }
  codex exec --skip-git-repo-check -C $D -s workspace-write "\$imagegen $p 存成 $out" "$@" < /dev/null
  ls -l $out; }
gen textures/arin_face_src.png "3D 遊戲角色用的臉部五官貼圖（texture），正方形。只畫五官：兩隻大大的日系動畫眼睛（深棕色虹膜、黑色瞳孔、白色高光、上眼線粗黑、眼白乾淨）、兩道粗黑眉毛（內側往下壓，很有自信的帥氣表情）、小小的鼻子（只畫一個小點或短線）、自信的淺淺微笑嘴巴（一條上揚的線）、兩頰各一小片淡淡的紅暈。五官的樣子完全照 references/arin_head_3d.png 與 references/arin_turnaround_3d.png 裡阿仁的臉。正面、平面、沒有透視與陰影。整張圖的背景是完全均勻、平塗的膚色 #F2C29B（不要漸層、不要臉的輪廓線、不要頭髮、不要耳朵、不要脖子）。五官置中排列：兩眼中心大約在圖片高度 45% 的位置，兩眼中心相距大約圖片寬度的 38%，眉毛在眼睛上方，嘴巴在圖片高度大約 72% 的位置。不要任何文字。" -i references/arin_head_3d.png -i references/arin_turnaround_3d.png
