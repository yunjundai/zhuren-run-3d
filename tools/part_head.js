/* ============================================================
   竹仁跑跑 3D
   2D 版的遊戲規則、音效、介面整套搬過來（第 1～11、14、15 章），
   畫面改用 three.js 算 3D（第 12、13 章）。
   這個檔是 tools/assemble.py 組出來的；要改規則請改 2D 版再重新組裝，
   要改 3D 畫面請改 tools/part_view3d.js，頭尾在 part_head.js / part_foot.js。
   ============================================================ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

