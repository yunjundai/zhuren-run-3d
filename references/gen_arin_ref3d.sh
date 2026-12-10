#!/bin/zsh
# 竹仁跑跑3D：阿仁 3D 公仔風三視圖與頭部特寫（Codex CLI 生圖），給程式建模對照體積用；已存在就跳過
export PATH=/opt/homebrew/bin:/usr/local/bin:$HOME/.npm-global/bin:$PATH
D=~/Desktop/遊戲設計/竹仁跑跑3D; cd $D
gen() { local out=$1; shift; local p=$1; shift
  [ -f $out ] && { echo "已有 $out"; return; }
  codex exec --skip-git-repo-check -C $D -s workspace-write "\$imagegen $p 存成 $out" "$@" < /dev/null
  ls -l $out; }

LOOK='看起來像精緻的 3D 卡通公仔渲染（toon shading）：平塗顏色、亮面／基本色／暗面三階明暗、深咖啡色外框描邊，霧面材質，沒有寫實紋理與反光。角色外觀、比例、配色完全照 references/arin_turnaround.png 與 references/arin_style_target.png（Q 版頭身比約 1:2.5、刺刺黑髮、湖水綠頭帶與腦後的結和兩條飄帶、白色湖水綠插肩 T 恤、左胸綠色竹葉圓環、湖水綠短褲兩側兩條白條紋、白色球鞋、左手腕黑色手錶）。'

# 1. 3D 全身三視圖
gen references/arin_turnaround_3d.png "3D 建模參考用的角色三視圖。$LOOK 並排三個全身：正面、右側面（臉朝畫面右邊）、背面。三個姿勢完全相同：A 字站姿，雙腳與肩同寬、腳尖朝前，雙臂往下並往外張開約 40 度。正交視角沒有透視，三個等高，頭頂與腳底各在同一條水平線上，間隔相等。球鞋要看得出平平的鞋底、鞋頭與鞋帶。純淺灰色背景，地上沒有影子，畫面裡不要任何文字。" -i references/arin_turnaround.png -i references/arin_style_target.png

# 2. 頭部特寫四視圖（看頭髮怎麼分撮）
gen references/arin_head_3d.png "3D 建模參考用的頭部特寫四視圖。$LOOK 2×2 排列同一顆頭（到脖子為止）：左上正面、右上右側面（臉朝畫面右邊）、左下背面、右下正上方俯視（額頭朝畫面下方）。四個大小一致、正交視角沒有透視。頭髮要清楚分成一撮一撮尖尖的髮束，看得出每撮往哪個方向翹；頭帶繞額頭一圈、腦後打結、兩條飄帶往右後方飄。純淺灰色背景，畫面裡不要任何文字。" -i references/arin_turnaround.png -i references/arin_style_target.png
