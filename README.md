# 竹仁跑跑 3D

竹仁跑跑的 3D 版：角色在 Blender 用程式建模、綁骨架、做動作，匯出 glb；網頁用 three.js 即時算 3D。

- 試玩：https://yunjundai.github.io/zhuren-run-3d/
- 2D 版：https://yunjundai.github.io/zhuren-run/

目前是第一階段（M1）試玩：阿仁一個角色、完整 400 公尺操場、背後跟拍鏡頭、竹竿普攻把對手打飛、跑三圈。

人物有兩種精細度：遊戲中用約 1 萬面的 3D 模型（臉是 Codex 畫的五官貼圖）；標題與結算畫面用 Blender 算的高畫質立繪。

## 怎麼玩

| | 電腦 | 手機（打橫） |
|---|---|---|
| 左右移動 | ← → 或 A D | 左半邊按住拖動 |
| 衝刺／放慢 | ↑ ／ ↓ | 拖動往上／往下，或「衝刺」鈕 |
| 左打／右打 | Z ／ C | 「左打」「右打」鈕 |
| 顯示效能 | F | |

## 資料夾

| 資料夾 | 放什麼 |
| --- | --- |
| `blender/` | 共用工具：`zr_toon.py` 卡通材質與描邊、`zr_rig.py` 骨架與蒙皮、`zr_anim.py` 動作、`export_glb.py` 匯出、`render_views.py` 算三視圖 |
| `blender/characters/` | 角色：`arin_build.py` 建模、`arin_rig.py` 骨架與動作、`arin.blend` |
| `references/` | 參考圖與 Codex 生圖腳本 |
| `textures/` | 臉部五官貼圖（`arin_face_src.png` 是 Codex 原圖，`arin_face.png` 是校正後）|
| `tools/face_tex.py` | 整理臉部貼圖：背景校正成膚色、找出兩眼位置 |
| `export/glb/` | 匯出的 glb |
| `game/` | 網頁遊戲：`src/main.js` 原始碼、`game.js` 打包後的檔、`assets/` 模型 |

## 重新產生

1. Blender 5.3：依序執行 `blender/characters/arin_build.py`、`arin_face.py`、`arin_rig.py`，再設定 `SRC='Arin'`、`RIG='Arin_Rig'` 執行 `blender/export_glb.py`
2. 把 `export/glb/arin.glb` 複製到 `game/assets/`
3. 在 `game/` 執行 `npm i three esbuild` 後 `./build.sh`，產生 `game.js`
4. 本機測試要用網頁伺服器（例如 `python3 -m http.server`），直接雙擊 index.html 會讀不到模型
