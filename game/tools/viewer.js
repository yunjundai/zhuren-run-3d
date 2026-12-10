// 模型檢查器：正面、背面兩個角度看 glb（不含遊戲邏輯）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(900, 500); document.body.appendChild(r.domElement);
r.setScissorTest(true);
const sc = new THREE.Scene(); sc.background = new THREE.Color('#b5bcc7');
sc.add(new THREE.HemisphereLight('#fff', '#888', 1.6)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(-2, 4, 3); sc.add(d);
const g = new THREE.DataTexture(new Uint8Array([90,90,90,255,175,175,175,255,255,255,255,255]), 3, 1); g.minFilter = g.magFilter = THREE.NearestFilter; g.needsUpdate = true;
const fx = new OutlineEffect(r, { defaultThickness: 0.0045, defaultColor: [0.165, 0.04, 0.024] });
new GLTFLoader().load('../assets/arin.glb', gl => {
  gl.scene.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: g }); o.frustumCulled = false; } });
  sc.add(gl.scene);
  const cams = [[0, 0.75, 2.6], [0, 0.95, -2.6]].map(p => { const c = new THREE.PerspectiveCamera(35, 450 / 500, 0.1, 50); c.position.set(...p); c.lookAt(0, 0.62, 0); return c; });
  cams.forEach((c, i) => { r.setViewport(i * 450, 0, 450, 500); r.setScissor(i * 450, 0, 450, 500); fx.render(sc, c); });
  let n = 0; gl.scene.traverse(o => { if (o.isMesh) n += o.geometry.index.count / 3; });
  document.title = 'done ' + n;
});
