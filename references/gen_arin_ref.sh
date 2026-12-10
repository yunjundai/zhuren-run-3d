#!/bin/zsh
# 竹仁跑跑3D：阿仁 Q 版建模三視圖與 3D 成品示意圖（Codex CLI 生圖）；已存在就跳過
export PATH=/opt/homebrew/bin:/usr/local/bin:$HOME/.npm-global/bin:$PATH
D=~/Desktop/遊戲設計/竹仁跑跑3D; cd $D
gen() { local out=$1; shift; local p=$1; shift
  [ -f $out ] && { echo "已有 $out"; return; }
  codex exec --skip-git-repo-check -C $D -s workspace-write "\$imagegen $p 存成 $out" "$@" < /dev/null
  ls -l $out; }

ARIN='國小高年級男生「阿仁」，外觀完全照 references/arin_anime_sheet.png 的角色：黑色刺刺短髮、額頭綁湖水綠頭帶（帶尾在腦後往右飄）、自信的眼神；白色插肩運動 T 恤，袖子與圓領是湖水綠色，左胸一個簡單的綠色竹葉圓環圖案（圖案裡不要有字）；湖水綠運動短褲兩側各兩條白色條紋；白色球鞋；左手腕黑色運動手錶。不要背竹竿、不要背帶。'
Q='改畫成 Q 版比例：頭身比約 1:2.5，頭大、眼睛大、身體短、手腳短而圓潤，手是圓圓的拳頭，沒有細小的皺褶與細節。'

# 1. 建模用三視圖
gen references/arin_turnaround.png "3D 建模用角色三視圖設定稿（turnaround）。$ARIN $Q 並排三個全身：正面、右側面（臉朝畫面右邊）、背面。三個姿勢完全相同：A 字站姿，雙腳與肩同寬、腳尖朝前，雙臂自然往下並往外張開約 40 度、手肘微彎，表情平靜微笑。正交視角沒有透視，三個人等高，頭頂與腳底各在同一條水平線上，彼此間隔相等。平塗色塊加清楚的深咖啡色外框，只有一階淡淡的陰影，沒有光澤與漸層。純白背景，畫面裡不要任何文字、箭頭或尺規線。" -i references/arin_anime_sheet.png

# 2. 3D 成品示意圖
gen references/arin_style_target.png "3D 遊戲角色概念渲染圖：$ARIN $Q 看起來像精緻的 3D 卡通公仔（toon shading）：平塗顏色、亮面／基本色／暗面三階明暗、深咖啡色外框描邊，材質霧面、沒有寫實紋理與反光。畫面左邊是同一個角色 3/4 正面站姿、雙手握拳很有精神；右邊是同一個角色的背面跑步姿勢（從背後看，一腳抬起、雙手前後擺動，頭帶帶尾往後飄），兩個大小一致。淺灰藍漸層背景，地上有柔和的圓形影子。畫面裡不要任何文字。" -i references/arin_turnaround.png -i references/arin_anime_sheet.png
