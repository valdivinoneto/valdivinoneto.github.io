{
'use strict';
const PI = Math.PI;
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- paleta ---------- */
const BG = 0x101010;
/* paleta Severance/Braun: creme, azul Lumon e um único laranja */
const SEV = { cream:0xe6e2d8, creamDark:0xcfcabe, blue:0x2e4c70, blueDeep:0x1f344f };
const COL = {
  frame:0x343436,      // gabinete grafite
  frameEdge:0x3d3d40,
  back:0xd7d4cd, side:0xe4e1da, floor:0xf3f1ec, ceil:0xcbc8c1,
  plastic:0xf1efea,    // corpo do gancho
  joint:0xc9c7c2,
  orange:0xe8622a,     // único acento
  ctrl:0xdbd8d2, ring:0x4b4b4e, slot:0x1d1d1f,
  metal:0xb9bab8
};

const stage = document.getElementById('stage');
const track = document.getElementById('track');
const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
renderer.setClearColor(0x000000, 0);   // transparente: o hero fica por baixo e a máquina sobe por cima
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = null;
const camera = new THREE.PerspectiveCamera(13, 1, 0.1, 120);

/* ---------- luz ---------- */
scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c6, 0.5));
scene.add(new THREE.AmbientLight(0xffffff, 0.1));
const sun = new THREE.DirectionalLight(0xfff6ec, 0.42);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left:-1.1, right:1.1, top:0.9, bottom:-2.2, near:0.5, far:12 });
sun.shadow.bias = -0.0005;
sun.shadow.radius = 6;
scene.add(sun); scene.add(sun.target);

/* ---------- utilitários ---------- */
const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color:c, roughness:0.6, metalness:0 }, o || {}));
/* pintura acetinada com verniz: base fosca e uma camada brilhante que reflete os painéis de luz do estúdio */
const ENV_MATS = [];   // só estes materiais refletem o estúdio; o interior da vitrine continua com a luz de antes
const P = (c, o) => { const m = new THREE.MeshPhysicalMaterial(Object.assign({ color:c, roughness:0.5, metalness:0.1, clearcoat:0.6, clearcoatRoughness:0.1 }, o || {})); ENV_MATS.push(m); return m; };
function mk(g, m, cast, recv){ const x = new THREE.Mesh(g, m); x.castShadow = cast !== false; x.receiveShadow = recv !== false; return x; }
function rrPath(p, w, h, r, cx, cy){
  const x = (cx || 0) - w/2, y = (cy || 0) - h/2; r = Math.min(r, w/2, h/2);
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}
function extrude(shape, d, b, seg){
  return new THREE.ExtrudeGeometry(shape, { depth:Math.max(0.0005, d - 2*b), bevelEnabled:b > 0, bevelThickness:b, bevelSize:b, bevelSegments:seg || 4, curveSegments:18 });
}
function rbox(w, h, d, r, b){
  b = b == null ? Math.min(r, d/2) * 0.7 : b;
  const g = extrude(rrPath(new THREE.Shape(), w - 2*b, h - 2*b, Math.max(0.001, r - b)), d, b);
  g.center(); return g;
}
function canvasTex(w, h){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  return { c, ctx:c.getContext('2d'), t };
}
function link(a, b, r, mat){
  const d = b.clone().sub(a), len = d.length();
  const m = mk(new THREE.CylinderGeometry(r, r, len, 16), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/* ---------- medidas (largura da moldura = 1) ----------
   tiradas do wireframe: moldura 1747px, laterais 125, faixa superior 93, vitrine 1518 × 1231 */
const F = {
  w:1, side:0.072, top:0.053, r:0.066, depth:0.05,
  bottom:-2.8,               // o gabinete continua para baixo, além da tela
  chamberD:0.3,             // profundidade da vitrine
};
F.ow = F.w - 2*F.side;        // largura da abertura
F.oh = 0.95;                  // altura da abertura (mais alta que no wireframe, para dar respiro)
F.oy0 = -F.top; F.oy1 = -F.top - F.oh;   // topo e base da abertura
F.ctrlY = F.oy1 - 0.108;      // centro dos controles
const machine = new THREE.Group(); scene.add(machine);
const LOOK = { mode:'classic' };   // referências para a versão alternativa (Tech/Transparente)
/* A máquina inteira inclina na direção da câmera: equivale a olhar de cima para um gabinete
   em pé. Aparece o tampo, a moldura ganha perspectiva e o teto da vitrine nunca fica à vista. */
const TILT0 = 34 * PI/180;   // no topo da página: bem de cima
const TILT1 = 22 * PI/180;   // no fim da rolagem: linhas mais paralelas
const TILT = TILT0;
const CHAMBER_D = 0.62;
machine.rotation.x = TILT0;

/* ---------- moldura frontal ---------- */
(function frame(){
  const X0 = F.w/2, R0 = F.r, s = new THREE.Shape();
  s.moveTo(-X0, F.bottom); s.lineTo(X0, F.bottom); s.lineTo(X0, -R0); s.quadraticCurveTo(X0, 0, X0 - R0, 0);
  s.lineTo(-X0 + R0, 0); s.quadraticCurveTo(-X0, 0, -X0, -R0); s.lineTo(-X0, F.bottom);
  const hole = rrPath(new THREE.Path(), F.ow, F.oh, 0.014, 0, (F.oy0 + F.oy1)/2);
  s.holes.push(hole);
  const plate = mk(extrude(s, F.depth, 0.008, 5), P(COL.frame, { roughness:0.46 }));
  plate.position.z = -F.depth; machine.add(plate);
  /* gabinete: o mesmo contorno, estendido para trás (dá o tampo e a profundidade) */
  const bodyD = F.depth + CHAMBER_D + 0.03;
  /* o vão por dentro do gabinete é um pouco maior que a abertura, para as paredes claras da vitrine ficarem à vista */
  const X = F.w/2, R = F.r, sb = new THREE.Shape();
  sb.moveTo(-X, F.bottom); sb.lineTo(X, F.bottom); sb.lineTo(X, -R); sb.quadraticCurveTo(X, 0, X - R, 0);
  sb.lineTo(-X + R, 0); sb.quadraticCurveTo(-X, 0, -X, -R); sb.lineTo(-X, F.bottom);
  sb.holes.push(rrPath(new THREE.Path(), F.ow + 0.05, F.oh + 0.05, 0.01, 0, (F.oy0 + F.oy1)/2));
  const body = mk(extrude(sb, bodyD - F.depth, 0.012, 4), P(COL.frame, { roughness:0.52, clearcoat:0.45 }));
  body.position.z = -bodyD; machine.add(body);
  Object.assign(LOOK, { plate, body, bodyD });
  /* grelha perfurada no tampo */
  const gt = canvasTex(64, 64), gx = gt.ctx;
  gx.clearRect(0, 0, 64, 64); gx.fillStyle = 'rgba(12,12,13,.85)'; gx.beginPath(); gx.arc(32, 32, 9, 0, PI*2); gx.fill();
  gt.t.wrapS = gt.t.wrapT = THREE.RepeatWrapping;
  const gw = 0.52, gd = Math.min(0.32, CHAMBER_D * 0.55); gt.t.repeat.set(gw/0.022, gd/0.022); gt.t.needsUpdate = true;
  const grille = mk(new THREE.PlaneGeometry(gw, gd), new THREE.MeshStandardMaterial({ map:gt.t, transparent:true, roughness:0.8, depthWrite:false }), false, false);
  grille.rotation.x = -PI/2; grille.position.set(0, 0.0135, -bodyD/2 - 0.01); machine.add(grille);
  LOOK.grille = grille;
})();

/* ---------- vitrine vista de cima ----------
   A vitrine é uma caixa inclinada na direção da câmera (girada pela aresta de baixo do vidro).
   Tudo que passaria à frente do vidro é recortado pelo plano do vidro, então a moldura fica
   de frente, como no wireframe, mas o interior é visto de cima: o piso vira uma bandeja. */
const GLASS_Z = -F.depth + 0.008;
const MI = M;
const chamber = { hw:F.ow/2, D:CHAMBER_D, H:F.oh };
const inside = new THREE.Group();
inside.position.set(0, F.oy1, -F.depth);
machine.add(inside);

(function vitrine(){
  const { hw, D, H } = chamber;
  /* painel perfurado ao fundo, como um alto-falante Braun */
  const pt = canvasTex(128, 128), x = pt.ctx;
  x.fillStyle = '#d9d6cf'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(70,66,60,.38)'; x.beginPath(); x.arc(64, 64, 11, 0, PI*2); x.fill();
  x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(64, 68, 11, 0.15*PI, 0.85*PI); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.4)'; x.stroke();
  pt.t.wrapS = pt.t.wrapT = THREE.RepeatWrapping; pt.t.repeat.set(hw*2/0.045, H/0.045); pt.t.needsUpdate = true;
  const back = mk(new THREE.PlaneGeometry(hw*2, H), MI(0xffffff, { map:pt.t, roughness:0.85 }), false, false);
  back.position.set(0, H/2, -D); inside.add(back);
  [-1, 1].forEach(s => {
    const wall = mk(new THREE.PlaneGeometry(D, H), MI(0xd3d0c9, { roughness:0.9 }), false, true);
    wall.rotation.y = -s*PI/2; wall.position.set(s*(hw - 0.001), H/2, -D/2); inside.add(wall);
  });
  const ceil = mk(new THREE.PlaneGeometry(hw*2, D), MI(0xc6c3bc), false, false);
  ceil.rotation.x = PI/2; ceil.position.set(0, H - 0.001, -D/2); inside.add(ceil);
  LOOK.ceil = ceil;
  const base = mk(new THREE.PlaneGeometry(hw*2, D), MI(0xcfccc5), false, true);
  base.rotation.x = -PI/2; base.position.set(0, 0.001, -D/2); inside.add(base);

  /* bandeja branca com borda */
  const tw = hw*2 - 0.05, td = D - 0.05, tray = new THREE.Group(); tray.position.set(0, 0, -D/2 - 0.005); inside.add(tray);
  const plate = mk(rbox(tw, 0.018, td, 0.02, 0.005), MI(0xf3f1ec, { roughness:0.5 })); plate.position.y = 0.009; tray.add(plate);
  const rimMat = MI(0xf7f5f0, { roughness:0.45 });
  [[tw, 0.012, 0, -td/2], [tw, 0.012, 0, td/2], [0.012, td, -tw/2, 0], [0.012, td, tw/2, 0]].forEach(([w, d, rx, rz]) => {
    const r = mk(rbox(w, 0.03, d, 0.006, 0.003), rimMat); r.position.set(rx, 0.024, rz); tray.add(r);
  });
  chamber.floorY = 0.018;

  /* luz: barra no teto e ponto de luz */
  const strip = mk(new THREE.BoxGeometry(hw*2 - 0.08, 0.006, 0.02), new THREE.MeshBasicMaterial({ color:0xfffbf2 }), false, false);
  strip.position.set(0, H - 0.004, -D + 0.08); inside.add(strip);
  const lamp = new THREE.PointLight(0xfff4e6, 0.5 * 0.35, 1.8, 2); lamp.position.set(0, H - 0.08, -D/2); inside.add(lamp);
  /* sombras internas: um spot no teto da vitrine projeta a garra e as cápsulas na cama de pastilhas
     (o ponto de luz acima ficou mais fraco para o total de luz continuar o mesmo) */
  const spot = new THREE.SpotLight(0xfff6ea, 0.75, 1.6, 0.78, 0.7, 1.2);
  spot.position.set(0.05, H - 0.03, -D/2 + 0.06); spot.target.position.set(0, 0, -D/2); inside.add(spot); inside.add(spot.target);
  spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.002;
  Object.assign(spot.shadow.camera, { near:0.05, far:2.2 });
  Object.assign(LOOK, { lamp, strip });

  /* vidro com reflexo discreto (fora do grupo inclinado) */
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(F.ow, F.oh), new THREE.MeshStandardMaterial({ color:0xeef3f5, transparent:true, opacity:0.05, roughness:0.05, depthWrite:false }));
  glass.position.set(0, (F.oy0 + F.oy1)/2, GLASS_Z + 0.001); glass.renderOrder = 3; machine.add(glass);
  chamber.glass = glass;   // área ativa da mira pelo mouse
  const rt = canvasTex(512, 256), rx = rt.ctx, rg = rx.createLinearGradient(0, 0, 512, 256);
  rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.56, 'rgba(255,255,255,0)');
  rg.addColorStop(0.63, 'rgba(255,255,255,.5)'); rg.addColorStop(0.7, 'rgba(255,255,255,.06)');
  rg.addColorStop(0.75, 'rgba(255,255,255,.26)'); rg.addColorStop(0.79, 'rgba(255,255,255,0)');
  rx.fillStyle = rg; rx.fillRect(0, 0, 512, 256); rt.t.needsUpdate = true;
  const refl = new THREE.Mesh(new THREE.PlaneGeometry(F.ow, F.oh), new THREE.MeshBasicMaterial({ map:rt.t, transparent:true, opacity:0.16, depthWrite:false }));
  refl.position.set(0, (F.oy0 + F.oy1)/2, GLASS_Z + 0.002); refl.renderOrder = 4; machine.add(refl);
  LOOK.refl = refl;
})();

/* ---------- projetos: 5 cápsulas com objetos-símbolo ---------- */
const PROJECTS = [
  { id:'primeiros-passos', title:'Jornada de primeiros passos', company:'MB', obj:'steps', base:0xd8cdb9, hl:'mb · onboarding journey' },
  { id:'facelift-home', title:'Home & Products tab facelift', company:'MB', obj:'house', base:0xb7c0ae, hl:'mb · one job per space' },
  { id:'phoenix-invest', title:'Plataforma de investimento', company:'Phoenix Energy', obj:'dashboard', base:0x8f9ba6, hl:'phoenix energy · investment platform' },
  { id:'acerto-cadastro', title:'Cadastro otimizado', company:'Acerto', obj:'clipboard', base:0x3a3a3d, hl:'acerto · faster sign-up' },
  { id:'acerto-ds', title:'Design system', company:'Acerto', obj:'blocks', base:0xefebe4, hl:'acerto · design system' }
];
/* buraco de saída: canto da frente à direita (coordenadas do interior da vitrine) */
const CHUTE = { x0:0.16, x1:0.395, z0:-0.285, z1:-0.04 };
const CAP_R = 0.092;
const projects = [];
const BED_TOP = 0.062;   // altura média da cama de pastilhas

/* objetos-símbolo: miniaturas foscas, um detalhe laranja cada */
const OBJ = (() => {
  const W = MI(0xf1efea, { roughness:0.55 }), G = MI(0x3a3a3d, { roughness:0.6 }), O = MI(COL.orange, { roughness:0.5 }), L = MI(0xcfccc5, { roughness:0.6 });
  const steps = () => { const g = new THREE.Group();
    [[0.015, O], [0.03, W], [0.045, W]].forEach(([h, m], i) => { const b = mk(rbox(0.07, h, 0.024, 0.003, 0.0015), m); b.position.set(0, h/2, 0.026 - i*0.024); g.add(b); });
    g.position.set(0, -0.024, 0); g.rotation.y = 0.5; return g; };
  const house = () => { const g = new THREE.Group();
    const body = mk(rbox(0.062, 0.044, 0.05, 0.004, 0.002), W); body.position.y = 0.022; g.add(body);
    const tri = new THREE.Shape(); tri.moveTo(-0.039, 0); tri.lineTo(0.039, 0); tri.lineTo(0, 0.03); tri.closePath();
    const roof = mk(extrude(tri, 0.058, 0.002, 2), G); roof.position.set(0, 0.044, -0.029); g.add(roof);
    const door = mk(rbox(0.014, 0.024, 0.004, 0.002, 0.001), O); door.position.set(0, 0.012, 0.026); g.add(door);
    const win = mk(rbox(0.012, 0.012, 0.003, 0.002, 0.001), L); win.position.set(0.018, 0.026, 0.0255); g.add(win);
    g.position.y = -0.03; g.rotation.y = -0.45; return g; };
  const dashboard = () => { const g = new THREE.Group();
    /* painel de acompanhamento: tela com barras subindo e uma linha de tendência */
    const scr = new THREE.Group(); scr.rotation.x = -0.35; g.add(scr);
    const panel = mk(rbox(0.088, 0.062, 0.008, 0.006, 0.002), G); panel.position.y = 0.031; scr.add(panel);
    [0.012, 0.019, 0.016, 0.028, 0.038].forEach((h, i) => {
      const bar = mk(new THREE.BoxGeometry(0.009, h, 0.004), i === 4 ? O : W); bar.position.set(-0.03 + i*0.015, 0.012 + h/2, 0.005); scr.add(bar);
    });
    const pts = [[-0.035, 0.03], [-0.02, 0.036], [-0.005, 0.033], [0.01, 0.043], [0.032, 0.054]].map(([x, y]) => new THREE.Vector3(x, y, 0.0065));
    const line = mk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0014, 6), O); scr.add(line);
    const foot = mk(rbox(0.05, 0.006, 0.03, 0.003, 0.0015), L); foot.position.set(0, 0.003, 0.01); g.add(foot);
    g.position.y = -0.03; g.rotation.y = 0.35; return g; };
  const clipboard = () => { const g = new THREE.Group(); g.rotation.x = -0.5;
    const board = mk(rbox(0.06, 0.078, 0.006, 0.005, 0.002), W); board.position.y = 0.039; g.add(board);
    const clip = mk(rbox(0.026, 0.012, 0.01, 0.003, 0.0015), G); clip.position.set(0, 0.078, 0.003); g.add(clip);
    [0.05, 0.04].forEach(y => { const l = mk(new THREE.BoxGeometry(0.034, 0.0035, 0.002), L); l.position.set(0.004, y, 0.0035); g.add(l); });
    const ck = new THREE.Shape(); ck.moveTo(-0.012, 0.0); ck.lineTo(-0.004, -0.009); ck.lineTo(0.014, 0.011); ck.lineTo(0.0105, 0.014); ck.lineTo(-0.004, -0.002); ck.lineTo(-0.0085, 0.003); ck.closePath();
    const check = mk(extrude(ck, 0.004, 0.001, 1), O); check.position.set(-0.004, 0.02, 0.003); g.add(check);
    const w = new THREE.Group(); w.add(g); w.position.y = -0.028; w.rotation.y = -0.3; return w; };
  const blocks = () => { const g = new THREE.Group(), s = 0.03;
    [[-0.017, 0, 0, W], [0.017, 0, 0, G], [0, 0, -0.03, W], [0, s, -0.015, O]].forEach(([x, y, z, m]) => { const b = mk(rbox(s, s, s, 0.005, 0.002), m); b.position.set(x, y + s/2, z + 0.015); g.add(b); });
    g.position.y = -0.03; g.rotation.y = 0.6; return g; };
  return { steps, house, dashboard, clipboard, blocks };
})();

/* ambiente simples (cubemap pintado) só para os reflexos do acrílico das cápsulas */
const GLASS_ENV = (() => {
  const face = (top, bottom, win) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, top); g.addColorStop(1, bottom); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    if(win){ x.fillStyle = 'rgba(255,255,255,.95)'; x.fillRect(14, 10, 36, 22); } return c; };
  const t = new THREE.CubeTexture([face('#d9d6d0', '#5a5753'), face('#d9d6d0', '#5a5753', true), face('#ffffff', '#f4f1ea'), face('#2a2826', '#141312'), face('#e6e2da', '#6a665f', true), face('#d0ccc4', '#55524d')]);
  t.needsUpdate = true; return t;
})();
/* brilho falso na cápsula */
const SHINE = (() => { const t = canvasTex(64, 64), x = t.ctx, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.5, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); t.t.needsUpdate = true; return t.t; })();
function makeCapsule(p){
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color:0xf4f8fb, transparent:true, opacity:0.12, roughness:0.08, metalness:0, depthWrite:false, side:THREE.DoubleSide });
  const domeGeo = new THREE.SphereGeometry(CAP_R, 48, 24, 0, PI*2, 0, PI/2);
  const top = new THREE.Mesh(domeGeo, shell); top.renderOrder = 6; g.add(top);
  /* reflexo do acrílico: soma só os brilhos (bordas acendem como vidro) */
  const glint = new THREE.Mesh(domeGeo, new THREE.MeshStandardMaterial({ color:0x000000, envMap:GLASS_ENV, envMapIntensity:1.6, roughness:0.06, metalness:0, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false }));
  glint.renderOrder = 7; g.add(glint);
  const bot = mk(new THREE.SphereGeometry(CAP_R * 0.995, 48, 24, 0, PI*2, PI/2, PI/2), MI(p.base, { roughness:0.45 })); g.add(bot);
  const inner = mk(new THREE.CircleGeometry(CAP_R * 0.99, 48), MI(new THREE.Color(p.base).multiplyScalar(0.82).getHex(), { roughness:0.6 }), false, true);
  inner.rotation.x = -PI/2; inner.position.y = 0.0005; g.add(inner);
  const seam = mk(new THREE.TorusGeometry(CAP_R * 1.003, 0.0035, 10, 64), MI(0xf7f5f0, { roughness:0.35 }), false, false); seam.rotation.x = PI/2; g.add(seam);
  /* objeto encaixado dentro da cúpula: centrado, apoiado no fundo e com escala limitada
     para que nenhum canto encoste no acrílico */
  const obj = OBJ[p.obj](), holder = new THREE.Group(); holder.add(obj); g.add(holder);
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj), c = bb.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
  obj.updateMatrixWorld(true); bb.setFromObject(obj);
  let far = 0; const v = new THREE.Vector3();
  for(const x of [bb.min.x, bb.max.x]) for(const y of [bb.min.y, bb.max.y]) for(const z of [bb.min.z, bb.max.z]) far = Math.max(far, v.set(x, y + 0.006, z).length());
  holder.scale.setScalar(Math.min(1.35, (CAP_R * 0.84) / far)); holder.position.y = 0.006;
  const shine = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.035), new THREE.MeshBasicMaterial({ map:SHINE, transparent:true, opacity:0.55, depthWrite:false }));
  shine.position.set(-0.032, 0.062, 0.05); shine.rotation.set(-0.5, -0.5, 0.4); shine.renderOrder = 7; g.add(shine);
  /* brilho de seleção (aparece quando o gancho está em cima) */
  /* contorno luminoso em volta da esfera inteira (efeito fresnel: acende nas bordas) */
  const sel = new THREE.Mesh(new THREE.SphereGeometry(CAP_R * 1.09, 48, 32), new THREE.ShaderMaterial({
    uniforms:{ uColor:{ value:new THREE.Color(0xffb27a) }, uOp:{ value:0 } },
    vertexShader:'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader:'uniform vec3 uColor; uniform float uOp; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0); float a = smoothstep(0.2, 0.95, f) * uOp; gl_FragColor = vec4(uColor * a, a); }',
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending
  }));
  sel.renderOrder = 8; g.add(sel);
  g.userData.sel = sel;
  return g;
}

/* cama de pastilhas coloridas (instanciadas) */
(function bed(){
  const { D } = chamber, y0 = chamber.floorY;
  const colors = [0xf2a7c3, 0xee8fb4, 0x8fb8e8, 0x6fa0e0, 0x9fd8b0, 0x7cc79a, 0xf4f2ee, 0xe9e6df, 0xb7a3e6, 0x9d86dc].map(c => new THREE.Color(c));
  const x0 = -0.39, x1 = 0.39, z0 = -D + 0.035, z1 = -0.045, step = 0.034;
  const items = [];
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647, (sd - 1) / 2147483646);
  for(let layer = 0; layer < 2; layer++){
    for(let z = z0; z <= z1; z += step * 0.88){
      for(let x = x0; x <= x1; x += step){
        const px = x + (rnd() - 0.5) * 0.02 + (layer ? step/2 : 0), pz = z + (rnd() - 0.5) * 0.02;
        if(px > CHUTE.x0 - 0.02 && pz > CHUTE.z0 - 0.02) continue;     // deixa o buraco livre
        if(px < x0 - 0.005 || px > x1 + 0.005) continue;
        const mound = 0.012 * Math.cos(px * 3.2) * Math.cos((pz + D/2) * 4);
        items.push([px, y0 + 0.016 + layer * 0.02 + mound + rnd() * 0.006, pz]);
      }
    }
  }
  const geo = new THREE.SphereGeometry(0.019, 14, 10);
  const mesh = new THREE.InstancedMesh(geo, MI(0xffffff, { roughness:0.4 }), items.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(rnd() * PI, rnd() * PI, rnd() * PI); q.setFromEuler(e);
    const r = 0.8 + rnd() * 0.35; sc.set(r, r * 0.62, r);
    m4.compose(new THREE.Vector3(it[0], it[1], it[2]), q, sc); mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, colors[Math.floor(rnd() * colors.length)]);
  });
  mesh.castShadow = true; mesh.receiveShadow = true; inside.add(mesh);
})();

/* buraco de saída: poço escuro + cerquinha de acrílico */
(function chute(){
  const { x0, x1, z0, z1 } = CHUTE, cw = x1 - x0, cd = z1 - z0, cx = (x0 + x1)/2, cz = (z0 + z1)/2, y = chamber.floorY;
  const pit = mk(new THREE.PlaneGeometry(cw, cd), MI(0x141416, { roughness:1 }), false, false);
  pit.rotation.x = -PI/2; pit.position.set(cx, y + 0.002, cz); inside.add(pit);
  const lipM = MI(0x2c2c2f, { roughness:0.6 });
  [[cw, 0.006, cx, z0], [0.006, cd, x0, cz]].forEach(([w, d, px, pz]) => { const l = mk(new THREE.BoxGeometry(w, 0.01, d), lipM); l.position.set(px, y + 0.005, pz); inside.add(l); });
  const fh = 0.1, acr = new THREE.MeshStandardMaterial({ color:0xeaf3f7, transparent:true, opacity:0.22, roughness:0.1, depthWrite:false, side:THREE.DoubleSide });
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(cw, fh), acr); f1.position.set(cx, y + fh/2, z0); f1.renderOrder = 5; inside.add(f1);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(cd, fh), acr); f2.rotation.y = PI/2; f2.position.set(x0, y + fh/2, cz); f2.renderOrder = 5; inside.add(f2);
  const edge = MI(0xffffff, { roughness:0.3, transparent:true, opacity:0.8 });
  const e1 = mk(new THREE.BoxGeometry(cw, 0.005, 0.005), edge, false, false); e1.position.set(cx, y + fh, z0); inside.add(e1);
  const e2 = mk(new THREE.BoxGeometry(0.005, 0.005, cd), edge, false, false); e2.position.set(x0, y + fh, cz); inside.add(e2);
  const post = mk(new THREE.BoxGeometry(0.006, fh, 0.006), edge, false, false); post.position.set(x0, y + fh/2, z0); inside.add(post);
})();

/* 5 cápsulas: 3 ao fundo, 2 à frente (o 6º lugar é o buraco) */
(function capsules(){
  const { D } = chamber;
  const slots = [[-0.265, -D + 0.16], [0, -D + 0.17], [0.265, -D + 0.16], [-0.25, -0.17], [0.0, -0.165]];
  const spin = [0.3, -0.2, 0.15, -0.35, 0.25];
  PROJECTS.forEach((p, i) => {
    const g = makeCapsule(p);
    g.position.set(slots[i][0], chamber.floorY + BED_TOP - 0.01 + CAP_R * 0.55, slots[i][1]);
    g.rotation.set((i % 2 ? 0.08 : -0.06), spin[i], (i % 2 ? -0.07 : 0.09));
    g.userData.project = p; inside.add(g); projects.push(g);
  });
})();

/* ---------- gancho clássico ---------- */
/* Geometria da pegada (calculada para a garra a 1,45× e esferas de raio 0,092):
   - GRIP: dedos fecham abaixo do "equador" com ~2 mm de folga, sem atravessar o acrílico;
   - OPEN: abertura na descida que não toca a esfera alvo nem invade as vizinhas;
   - GRIP_Y: centro da esfera em relação à cabeça do gancho quando agarrada. */
const CLAW_S = 1.45, ANG_GRIP = -0.11, ANG_OPEN = 0.15, GRIP_Y = 0.3965, TIP_REACH = 0.447;
const claw = { x:0, z:0, drop:0, open:0.42, sway:0, parts:{} };   // open: 0 = agarrado, 1 = aberto; ~0.42 = repouso
(function crane(){
  const { hw, D, H } = chamber;
  const plastic = MI(COL.plastic, { roughness:0.32 }), joint = MI(COL.joint, { roughness:0.4, metalness:0.2 });
  const metal = MI(COL.metal, { roughness:0.4, metalness:0.3 }), orange = MI(COL.orange, { roughness:0.55 });

  [-1, 1].forEach(s => { const r = mk(new THREE.BoxGeometry(0.012, 0.012, D - 0.04), metal); r.position.set(s*(hw - 0.02), H - 0.012, -D/2); inside.add(r); });
  const bridge = new THREE.Group(); inside.add(bridge);
  bridge.add(mk(new THREE.BoxGeometry(hw*2 - 0.04, 0.01, 0.022), metal));
  const carriage = new THREE.Group(); bridge.add(carriage);
  const cbox = mk(rbox(0.06, 0.028, 0.05, 0.01), metal); cbox.position.y = -0.018; carriage.add(cbox);

  const pivot = new THREE.Group(); pivot.position.y = -0.032; carriage.add(pivot);
  const cable = mk(new THREE.CylinderGeometry(0.0032, 0.0032, 1, 10), orange); pivot.add(cable);
  const head = new THREE.Group(); head.scale.setScalar(CLAW_S); pivot.add(head);

  const cap = mk(new THREE.CylinderGeometry(0.016, 0.024, 0.012, 40), plastic); cap.position.y = -0.002; head.add(cap);
  const body = mk(new THREE.CylinderGeometry(0.03, 0.028, 0.125, 48), plastic); body.position.y = -0.07; head.add(body);
  [-0.022, -0.06, -0.098].forEach(y => { const t = mk(new THREE.TorusGeometry(0.0305, 0.0032, 10, 48), plastic); t.rotation.x = PI/2; t.position.y = y; head.add(t); });
  const neck = mk(new THREE.CylinderGeometry(0.005, 0.005, 0.045, 12), metal); neck.position.y = -0.155; head.add(neck);
  const spider = mk(new THREE.CylinderGeometry(0.019, 0.016, 0.016, 32), plastic); spider.position.y = -0.178; head.add(spider);
  const nub = mk(new THREE.SphereGeometry(0.011, 20, 14), orange); nub.scale.y = 1.35; nub.position.y = -0.192; head.add(nub);

  const A = new THREE.Vector3(0.03, -0.112, 0), K = new THREE.Vector3(0.074, -0.176, 0), Hh = new THREE.Vector3(0.017, -0.178, 0);
  const fingerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.074, -0.176, 0), new THREE.Vector3(0.088, -0.205, 0),
    new THREE.Vector3(0.097, -0.243, 0), new THREE.Vector3(0.094, -0.272, 0)
  ]);
  const fingerGeo = new THREE.TubeGeometry(fingerCurve, 40, 0.0058, 12);
  const tipGeo = new THREE.CylinderGeometry(0.0085, 0.0118, 0.036, 20);
  const tipEnd = new THREE.SphereGeometry(0.0118, 20, 12, 0, PI*2, PI/2, PI/2);
  const pinGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 0.016, 18);
  const arms = [];
  [-PI/6, -5*PI/6, PI/2].forEach(theta => {
    const yaw = new THREE.Group(); yaw.rotation.y = theta; head.add(yaw);
    const arm = new THREE.Group(); arm.position.copy(A); yaw.add(arm);
    const local = v => v.clone().sub(A);
    arm.add(link(local(A), local(K), 0.0052, plastic));
    const finger = mk(fingerGeo, plastic); finger.position.copy(local(new THREE.Vector3())); arm.add(finger);
    const tip = mk(tipGeo, orange); tip.position.copy(local(new THREE.Vector3(0.093, -0.29, 0))); tip.rotation.z = -0.08; arm.add(tip);
    const te = mk(tipEnd, orange); te.position.copy(local(new THREE.Vector3(0.0915, -0.308, 0))); arm.add(te);
    [A, K].forEach(p => { const pin = mk(pinGeo, joint); pin.rotation.x = PI/2; pin.position.copy(local(p)); arm.add(pin); });
    const lower = link(Hh, K, 0.0042, plastic); yaw.add(lower);
    const hpin = mk(pinGeo, joint); hpin.rotation.x = PI/2; hpin.position.copy(Hh); yaw.add(hpin);
    arms.push({ arm, lower, yaw });
  });
  Object.assign(claw.parts, { bridge, carriage, pivot, cable, head, arms, A, K, H:Hh });
})();
const _k = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
function poseClaw(){
  const p = claw.parts, { hw, D, H } = chamber;
  /* limites: com a garra a 1,45× os dedos não podem encostar nas paredes */
  const x = Math.max(-hw + 0.14, Math.min(hw - 0.14, claw.x));
  const z = Math.max(-D + 0.15, Math.min(-0.14, -D/2 + claw.z));
  p.bridge.position.set(0, H - 0.02, z);
  p.carriage.position.x = x;
  claw.cx = x; claw.cz = z;
  const rest = 0.17, maxLen = (H - 0.05) - (chamber.floorY + 0.29);
  const len = claw.len != null ? claw.len : rest + (maxLen - rest) * claw.drop;
  claw.rest = rest;
  p.cable.scale.y = len; p.cable.position.y = -len/2;
  p.head.position.y = -len;
  const sw = game.busy ? 0 : 1;
  p.pivot.rotation.z = (claw.sway * 0.5 - swing.x * 0.9) * sw; p.pivot.rotation.x = (claw.sway * 0.3 + swing.z * 0.9) * sw;
  const ang = ANG_GRIP + (ANG_OPEN - ANG_GRIP) * claw.open;   // positivo abre (gira o dedo para fora)
  p.arms.forEach(a => {
    a.arm.rotation.z = ang;
    _k.copy(p.K).sub(p.A).applyAxisAngle(Z, ang).add(p.A);
    const d = _k.clone().sub(p.H), len2 = d.length();
    a.lower.position.copy(p.H).add(_k).multiplyScalar(0.5);
    a.lower.scale.y = len2 / p.K.distanceTo(p.H);
    a.lower.quaternion.setFromUnitVectors(UP, d.normalize());
  });
}

/* ---------- controles: botão e moedeiro ---------- */
const controls = {};
/* Plataforma de controle: um console mais largo que o gabinete, que sai da frente logo abaixo
   da vitrine com o tampo inclinado na direção de quem joga (vista lateral do wireframe).
   Quebra a linha contínua da frente e põe os controles num plano próprio. */
const CONSOLE = { top:F.oy1 - 0.05, tilt:30 * PI/180, L:0.26, T:0.34, back:0.14, w:F.w + 0.07 };
(function panel(){
  const C = CONSOLE;
  const consoleG = new THREE.Group(); consoleG.position.set(0, C.top, 0); consoleG.rotation.x = C.tilt; machine.add(consoleG);
  const box = mk(rbox(C.w, C.T, C.L + C.back, 0.045, 0.012), P(0xcbc3b1, { roughness:0.62, clearcoat:0.1, clearcoatRoughness:0.3, envMapIntensity:0.25 }));
  box.position.set(0, -C.T/2, (C.L - C.back)/2); consoleG.add(box);
  Object.assign(LOOK, { consoleBox:box, consoleG });
  /* friso fino na aresta da frente do tampo */
  const seam = mk(new THREE.BoxGeometry(C.w - 0.09, 0.002, 0.002), M(SEV.creamDark), false, false);
  seam.position.set(0, -0.012, C.L + 0.0005); consoleG.add(seam); LOOK.seam = seam;
  /* superfície do tampo: os controles são montados "de frente" e girados para deitar nele */
  const deck = new THREE.Group(); deck.position.set(0, 0.0005, C.L * 0.52); deck.rotation.x = -PI/2; consoleG.add(deck);
  const Z = 0;                           // tampo creme: todos os controles nascem dele
  const cream = o => P(0xb3aa97, Object.assign({ roughness:0.5, clearcoat:0.12, clearcoatRoughness:0.25, envMapIntensity:0.3 }, o || {}));
  const graphite = o => P(0x343436, Object.assign({ roughness:0.4, clearcoat:0.7, clearcoatRoughness:0.08 }, o || {}));
  const disc = (r, h, mat) => { const m = mk(new THREE.CylinderGeometry(r, r, h, 72), mat); m.rotation.x = PI/2; return m; };
  /* texto impresso (minúsculas, Helvetica), em azul claro sobre a placa ou cinza sobre o creme */
  function printed(text, x, y, w, color, parent, z){
    const t = canvasTex(512, 96), c = t.ctx;
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '500 54px "Helvetica Neue", Helvetica, Arial, sans-serif'; c.fillText(text, 256, 50); t.t.needsUpdate = true;
    const m = mk(new THREE.PlaneGeometry(w, w * 96/512), new THREE.MeshBasicMaterial({ map:t.t, transparent:true, depthWrite:false }), false, false);
    m.position.set(x, y, z == null ? Z + 0.0004 : z); (parent || deck).add(m); return m;
  }
  const dotGlow = (() => { const t = canvasTex(64, 64), x = t.ctx, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); t.t.needsUpdate = true; return t.t; })();

  /* manopla: anel creme, poço azul-escuro, base creme, haste fina de metal e bola creme */
  const btn = new THREE.Group(); btn.position.set(-0.35, 0, Z); deck.add(btn);
  const ring = disc(0.07, 0.008, cream()); ring.position.z = 0.003; btn.add(ring);
  const well = disc(0.056, 0.009, M(0x2a2a2c, { roughness:0.75 })); well.position.z = 0.0036; btn.add(well);
  const baseDome = mk(new THREE.SphereGeometry(0.022, 48, 16, 0, PI*2, 0, PI/2), graphite()); baseDome.rotation.x = PI/2; baseDome.scale.set(1, 0.5, 1); baseDome.position.z = 0.008; btn.add(baseDome);
  const stick = new THREE.Group(); stick.position.z = 0.012; btn.add(stick);
  const shaft = mk(new THREE.CylinderGeometry(0.0055, 0.006, 0.07, 20), P(0x9aa0a8, { roughness:0.28, metalness:0.7, clearcoat:0 }));
  shaft.rotation.x = PI/2; shaft.position.z = 0.035; stick.add(shaft);
  const ball = mk(new THREE.SphereGeometry(0.03, 48, 32), graphite({ roughness:0.3, clearcoat:0.9, clearcoatRoughness:0.05 }));
  ball.position.z = 0.08; stick.add(ball);
  const joyHit = new THREE.Mesh(new THREE.CircleGeometry(0.075, 32), new THREE.MeshBasicMaterial({ visible:false }));
  joyHit.position.z = 0.02; btn.add(joyHit);
  /* quatro pontos de direção na placa: o do fundo é laranja (aponta para a vitrine) */
  const dirLeds = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([ux, uy]) => {
    const idle = new THREE.Color(uy === 1 ? 0xd2652f : 0xa9a497);
    const m = new THREE.MeshBasicMaterial({ color:idle.clone() });
    const d = mk(new THREE.CircleGeometry(0.0058, 24), m, false, false); d.position.set(ux*0.087, uy*0.087, 0.0005); btn.add(d);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.032), new THREE.MeshBasicMaterial({ map:dotGlow, color:COL.orange, transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending }));
    gl.position.set(d.position.x, d.position.y, 0.001); btn.add(gl);
    return { m, gl, ux, uy, idle };
  });
  printed('move', -0.35, -0.1, 0.1, '#7d796f');
  Object.assign(controls, { stick, ball, joyHit, joy:btn, dirLeds });

  /* botão de pegar: redondo, grande, embutido num anel creme; o único laranja do console */
  const db = new THREE.Group(); db.position.set(-0.178, 0, Z); deck.add(db);
  const dbRing = disc(0.055, 0.008, cream()); dbRing.position.z = 0.003; db.add(dbRing);
  const dbWell = disc(0.045, 0.009, M(0x2a2a2c, { roughness:0.8 })); dbWell.position.z = 0.0036; db.add(dbWell);
  const dbCap = new THREE.Group(); dbCap.position.z = 0.007; db.add(dbCap);
  const dbMat = M(COL.orange, { roughness:0.4, emissive:COL.orange, emissiveIntensity:0 });
  const dbC = disc(0.041, 0.014, dbMat); dbCap.add(dbC);
  const dR = 0.13, da = Math.asin(0.041/dR);
  const dbDome = mk(new THREE.SphereGeometry(dR, 72, 12, 0, PI*2, 0, da), dbMat); dbDome.rotation.x = PI/2; dbDome.position.z = 0.007 - dR*Math.cos(da); dbCap.add(dbDome);
  const dropHit = new THREE.Mesh(new THREE.CircleGeometry(0.062, 32), new THREE.MeshBasicMaterial({ visible:false })); dropHit.position.z = 0.02; db.add(dropHit);
  printed('grab', -0.178, -0.1, 0.1, '#7d796f');
  Object.assign(controls, { dropCap:dbCap, dropMat:dbMat, dropHit });

  /* tela estreita, recuada no tampo */
  const mod = new THREE.Group(); mod.position.set(0.075, 0.004, Z); deck.add(mod);
  const sw = 0.29, sh = 0.078;
  const bez = mk(rbox(sw + 0.022, sh + 0.022, 0.006, 0.016, 0.002), graphite({ roughness:0.5, clearcoat:0.4 }), false, false); bez.position.z = 0.002; mod.add(bez);
  const st = canvasTex(768, 206);
  const screen = mk(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map:st.t }), false, false);
  screen.position.z = 0.0052; mod.add(screen);
  const sg = canvasTex(256, 96), sgx = sg.ctx, sgg = sgx.createLinearGradient(0, 0, 256, 96);
  sgg.addColorStop(0, 'rgba(255,255,255,.14)'); sgg.addColorStop(0.42, 'rgba(255,255,255,.03)'); sgg.addColorStop(0.5, 'rgba(255,255,255,0)'); sgg.addColorStop(1, 'rgba(255,255,255,0)');
  sgx.fillStyle = sgg; sgx.fillRect(0, 0, 256, 96); sg.t.needsUpdate = true;
  const sglass = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map:sg.t, transparent:true, depthWrite:false }));
  sglass.position.z = 0.0055; mod.add(sglass);
  Object.assign(controls, { screenTex:st });

  /* moedeiro integrado: módulo creme com fenda vertical e led embaixo */
  const coin = new THREE.Group(); coin.position.set(0.345, 0, Z); deck.add(coin);
  const SZ = 0.0006, slotY = 0.022;
  const lip = mk(new THREE.ShapeGeometry(rrPath(new THREE.Shape(), 0.026, 0.076, 0.013)), graphite({ roughness:0.45 }), false, false);
  lip.position.set(0, slotY, SZ + 0.0003); coin.add(lip);
  const slot = mk(new THREE.ShapeGeometry(rrPath(new THREE.Shape(), 0.016, 0.064, 0.008)), M(0x1a1a1c, { roughness:1 }), false, false);
  slot.position.set(0, slotY, SZ + 0.0006); coin.add(slot);
  const ledMat = new THREE.MeshBasicMaterial({ color:0xff4b3e });
  const led = mk(new THREE.ShapeGeometry(rrPath(new THREE.Shape(), 0.0065, 0.016, 0.0032)), ledMat, false, false);
  led.position.set(0, -0.032, SZ + 0.0006); coin.add(led);
  const ledGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.04), new THREE.MeshBasicMaterial({ map:dotGlow, color:0xff4b3e, transparent:true, opacity:0.55, depthWrite:false, blending:THREE.AdditiveBlending }));
  ledGlow.position.set(0, -0.032, SZ + 0.0009); coin.add(ledGlow);
  printed('insert coin', 0, -0.1, 0.1, '#7d796f', coin, SZ + 0.0004);
  const glowT = canvasTex(128, 128), gx2 = glowT.ctx;
  const gg = gx2.createRadialGradient(64, 64, 0, 64, 64, 64);
  gg.addColorStop(0, 'rgba(255,238,205,1)'); gg.addColorStop(0.42, 'rgba(255,224,178,.45)'); gg.addColorStop(1, 'rgba(255,220,170,0)');
  gx2.fillStyle = gg; gx2.fillRect(0, 0, 128, 128); glowT.t.needsUpdate = true;
  const slotGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.12), new THREE.MeshBasicMaterial({ map:glowT.t, transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending }));
  slotGlow.position.set(0, slotY, SZ + 0.0008); slotGlow.renderOrder = 5; coin.add(slotGlow);
  const hitMat = new THREE.MeshBasicMaterial({ visible:false });
  const pillHit = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.2), hitMat); pillHit.position.z = SZ + 0.001; coin.add(pillHit);
  const slotHit = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.1), hitMat); slotHit.position.set(0, slotY, SZ + 0.0015); coin.add(slotHit);
  /* sombra da moeda estacionada no tampo: mancha suave, um pouco deslocada pela luz que vem da esquerda */
  const shT = canvasTex(128, 128), shx = shT.ctx, shg = shx.createRadialGradient(64, 64, 0, 64, 64, 64);
  shg.addColorStop(0, 'rgba(0,0,0,.9)'); shg.addColorStop(0.45, 'rgba(0,0,0,.5)'); shg.addColorStop(1, 'rgba(0,0,0,0)');
  shx.fillStyle = shg; shx.fillRect(0, 0, 128, 128); shT.t.needsUpdate = true;
  const coinShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 0.05), new THREE.MeshBasicMaterial({ map:shT.t, color:0x2a2418, transparent:true, opacity:0, depthWrite:false }));
  coinShadow.position.set(0.008, slotY + 0.058, SZ + 0.0002); coinShadow.renderOrder = 2; coin.add(coinShadow);
  Object.assign(controls, { coin, slot, led, ledMat, ledGlow, slotGlow, pillHit, slotHit, coinShadow });
})();




/* ---------- sala: parede ao fundo ----------
   Uma parede atrás da máquina, paralela às costas do gabinete. Recebe a sombra da máquina e a luz
   (roxa na versão Tech), com um foco mais claro atrás dela e as bordas caindo para o escuro.
   O topo some em degradê para o hero continuar visível acima da máquina. */
(function room(){
  const W = 6, H = 5.2, top = 0.75;
  const ct = canvasTex(512, 512), cx = ct.ctx;
  const g = cx.createRadialGradient(256, 200, 10, 256, 230, 300);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#fafafa'); g.addColorStop(0.75, '#f0f0f0'); g.addColorStop(1, '#ececec');
  cx.fillStyle = g; cx.fillRect(0, 0, 512, 512); ct.t.needsUpdate = true;
  const at = canvasTex(8, 256), ax = at.ctx, ag = ax.createLinearGradient(0, 0, 0, 256);
  ag.addColorStop(0, '#000'); ag.addColorStop(0.3, '#000'); ag.addColorStop(0.55, '#fff'); ag.addColorStop(1, '#fff');
  ax.fillStyle = ag; ax.fillRect(0, 0, 8, 256); at.t.needsUpdate = true;
  const wall = mk(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map:ct.t, color:0x2a2a2a, emissive:0xffffff, emissiveMap:ct.t, emissiveIntensity:0.9, alphaMap:at.t, transparent:true, roughness:0.95, metalness:0, depthWrite:false }), false, true);
  wall.position.set(0, top - H/2, -LOOK.bodyD - 0.32); wall.renderOrder = -2;
  machine.add(wall); LOOK.wall = wall;
})();

/* ---------- estúdio para reflexos ----------
   Uma sala escura com painéis de luz, como softboxes de fotografia, vira o mapa de ambiente da cena.
   Ela não aparece na tela: só nos reflexos. Os painéis ficam no espaço do mundo e a máquina inclina
   com o scroll (34° → 22°), então as faixas de luz deslizam pelo tampo, pela moldura e pelo console
   enquanto ela sobe. Para o efeito ficar mais evidente, os painéis também correm com o scroll e o
   ambiente é recalculado quando o scroll muda (só então, e no máximo a cada quadro). */
const STUDIO = (() => {
  const es = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14), new THREE.MeshBasicMaterial({ color:0x0c0c0e, side:THREE.BackSide }));
  es.add(room);
  const glow = (w, h, k, tint) => {
    const c = new THREE.Color(tint || 0xffffff).multiplyScalar(k);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color:c, side:THREE.DoubleSide }));
    es.add(m); return m;
  };
  /* softbox principal no alto, à frente: desenha a faixa no tampo e no topo do console */
  const top = glow(4.6, 0.55, 9, 0xfff6ee);
  /* faixa estreita e forte que varre a máquina com o scroll */
  const sweep = glow(0.22, 6, 14, 0xffffff);
  /* faixa vertical à esquerda (luz-chave) e contraluz mais fria à direita, atrás */
  const left = glow(0.45, 5, 7, 0xfff3e8);
  const right = glow(0.35, 4.5, 4, 0xdfe6ff);
  const pm = new THREE.PMREMGenerator(renderer);
  let rt = null, lastT = -1;
  function place(t){
    top.position.set(-0.6 + 1.6*t, 3.2 - 0.8*t, 2.2 - 1.2*t); top.lookAt(0, -0.6, 0);
    sweep.position.set(-2.6 + 5.2*t, 0.6, 3); sweep.lookAt(0, -0.6, 0);
    left.position.set(-3, 0.2 - 1.4*t, 2.4); left.lookAt(0, -0.6, 0);
    right.position.set(3.2, 1.2 - 0.8*t, -1.8); right.lookAt(0, -0.6, 0);
  }
  function update(t){
    t = Math.round(t * 60) / 60;          // passos pequenos: o reflexo anda suave sem recalcular à toa
    if(t === lastT) return;
    lastT = t; place(t);
    const next = pm.fromScene(es, 0.02);
    ENV_MATS.forEach(m => { const first = !m.envMap; m.envMap = next.texture; if(first) m.needsUpdate = true; });
    if(rt) rt.dispose(); rt = next;
  }
  return { update };
})();
STUDIO.update(0);

/* ---------- página ↔ cena ----------
   A largura da moldura em px define a escala: 1 unidade = W px. A câmera desce com o scroll
   na mesma velocidade da página, então a moldura rola como um elemento HTML, mas o interior
   da vitrine muda de perspectiva de verdade. */
const FOV0 = 13;   // lente longa: câmera mais distante, perspectiva mais achatada (linhas mais paralelas)
const view = { W:880, k:1/880, frameTopPx:0, vh:800, scrollMax:0, D:2, cy0:0, cy1:0, zoom1:1, cyPlay:0, zoomPlay:1, play:0 };
/* Enquadramento final: zoom de lente (as linhas continuam paralelas) até
   - a base dos controles ficar a MARGIN px do rodapé, sem cortar;
   - a máquina chegar a no máximo 88% da largura da tela;
   - pelo menos ~70% da vitrine continuar à vista. */
const END_MARGIN = 28;
const SCROLL_SLOW = 1.6;
function layout(){
  const vw = innerWidth, vh = innerHeight;
  const gutter = vw < 700 ? 16 : 48;
  view.W = Math.min(vw - gutter*2, 880);
  view.k = 1 / view.W;
  view.vh = vh;
  renderer.setSize(vw, vh, false);
  camera.aspect = vw / vh;
  camera.updateProjectionMatrix();
  view.D = (vh * view.k / 2) / Math.tan(FOV0 * PI/360);

  /* o tampo aparece acima da borda da moldura: abre espaço para ele abaixo do nome */
  const lidPx = (F.depth + CHAMBER_D + 0.03) * Math.sin(TILT0) * view.W;
  /* o tampo começa a ~68% da primeira tela, abaixo da frase */
  view.frameTopPx = Math.round(vh * 0.68 + lidPx);
  view.cy0 = -(vh/2 - view.frameTopPx) * view.k;

  /* zoom final */
  const keepH = 0.154 + 0.7 * F.oh * Math.cos(TILT1);
  const z1 = Math.min(0.88 * vw / view.W, (vh - END_MARGIN) / (view.W * keepH), 1.7);
  view.zoom1 = Math.max(1, z1);
  /* base dos controles, já inclinada a 22°, e onde ela cai na tela */
  const C = CONSOLE, yb = C.top - C.L * Math.sin(C.tilt) - 0.015, zl = C.L * Math.cos(C.tilt);
  const Yw = yb * Math.cos(TILT1) - zl * Math.sin(TILT1), Zw = yb * Math.sin(TILT1) + zl * Math.cos(TILT1);
  view.cy1 = Yw + (vh/2 - END_MARGIN) * (view.D - Zw) / (view.D * view.W * view.zoom1);

  /* enquadramento de jogo (depois da ficha): a câmera recua até caber a vitrine inteira,
     do topo da abertura até a frente do console */
  const yt = F.oy0 + 0.02, Yt = yt * Math.cos(TILT1), Zt = yt * Math.sin(TILT1);
  const sT = view.D / (view.D - Zt), sB = view.D / (view.D - Zw), sM = (sT + sB) / 2;
  const TOP_MARGIN = 20;
  const zp = (vh - TOP_MARGIN - END_MARGIN) / ((Yt - Yw) * view.W * sM);
  view.zoomPlay = Math.min(view.zoom1, Math.max(0.6, zp));
  view.cyPlay = Yw + (vh/2 - END_MARGIN) / (view.W * view.zoomPlay * sB);
  /* a descida acompanha a página 1:1 no começo: o tamanho da rolagem sai da distância percorrida */
  /* SCROLL_SLOW: quanto de rolagem cada pixel de movimento da máquina pede.
     1 = acompanha a página 1:1; valores maiores deixam a subida mais lenta. */
  view.scrollMax = Math.max(0, Math.round((view.cy0 - view.cy1) / view.k * SCROLL_SLOW));
  track.style.height = (vh + view.scrollMax) + 'px';
}
function placeCamera(force){
  const sy = force != null ? force * view.scrollMax : Math.min(view.scrollMax, Math.max(0, window.scrollY || 0));
  const t = view.scrollMax > 0 ? sy / view.scrollMax : 1, e = t * t * (3 - 2 * t);
  /* a inclinação diminui com a rolagem (34° → 22°), com curva suave */
  machine.rotation.x = TILT0 + (TILT1 - TILT0) * e;
  if(force == null){
    STUDIO.update(e);
    /* o reflexo diagonal do vidro da vitrine desliza junto */
    LOOK.refl.material.map.offset.x = 0.28 - 0.5 * e;
  }
  /* zoom de lente junto com a descida */
  let zoom = 1 + (view.zoom1 - 1) * e;
  /* modo jogo: mistura suave para o enquadramento que mostra a vitrine inteira */
  /* só vale perto do fim da rolagem: subindo a página, o enquadramento de jogo se desfaz
     e a câmera volta ao caminho do scroll (o crédito continua guardado) */
  const near = Math.min(1, Math.max(0, (t - 0.75) / 0.25)), nearE = near * near * (3 - 2 * near);
  const pp = view.play * nearE, pe = pp * pp * (3 - 2 * pp);
  zoom += (view.zoomPlay - zoom) * pe;
  const fov = 2 * Math.atan(Math.tan(FOV0 * PI/360) / zoom) * 180 / PI;
  if(Math.abs(camera.fov - fov) > 1e-4){ camera.fov = fov; camera.updateProjectionMatrix(); }
  let cy = view.scrollMax > 0 ? view.cy0 + (view.cy1 - view.cy0) * t : view.cy1;
  cy += (view.cyPlay - cy) * pe;
  camera.position.set(0, cy, view.D);
  camera.lookAt(0, cy, 0);
  sun.target.position.set(0, -0.9, 0);
  sun.position.set(-1.1, 0.9, 2.6);
}

/* ---------- encaixe automático na posição final ----------
   Ao parar de rolar descendo, depois de ~40% do percurso da máquina, a página desliza
   até o fim. Não acontece subindo, e é cancelado se a pessoa interagir no meio. */
const SNAP_AT = 0.4, SNAP_IDLE = 140, SNAP_MS = 720;
const snap = { lastY:0, dir:0, timer:0, anim:0 };
function cancelSnap(){ if(snap.anim){ cancelAnimationFrame(snap.anim); snap.anim = 0; } }
function snapTo(target){
  const from = window.scrollY, dist = target - from;
  if(Math.abs(dist) < 2) return;
  if(reduceMotion){ window.scrollTo(0, target); return; }
  const t0 = performance.now();
  const step = now => {
    const t = Math.min(1, (now - t0) / SNAP_MS), e = 1 - Math.pow(1 - t, 3);
    window.scrollTo(0, from + dist * e);
    snap.anim = t < 1 ? requestAnimationFrame(step) : 0;
  };
  snap.anim = requestAnimationFrame(step);
}
addEventListener('scroll', () => {
  const y = window.scrollY;
  if(y !== snap.lastY){ if(!snap.anim) snap.dir = y > snap.lastY ? 1 : -1; snap.lastY = y; }
  clearTimeout(snap.timer);
  if(snap.anim) return;
  snap.timer = setTimeout(() => {
    const max = view.scrollMax, p = max > 0 ? window.scrollY / max : 1;
    if(snap.dir > 0 && p >= SNAP_AT && p < 0.995) snapTo(max);
  }, SNAP_IDLE);
}, { passive:true });
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(ev => addEventListener(ev, cancelSnap, { passive:true }));

/* ---------- interação: moeda ---------- */
const game = { busy:false, credits:0, hoverPill:false, hoverSlot:false, inserting:false, glow:0, coinOn:false };

/* Moeda personalizada (Portfolio Coin): frente com o retrato, verso com "$1VN".
   Um pouco maior que a fenda: ela está mais perto de quem joga do que a máquina. */
const COIN_R = 0.037, COIN_T = 0.006;
/* moeda estacionada: centrada na fenda, logo acima dela (sem cobrir), flutuando sobre o tampo */
const COIN_PARK = { up:0.07, lift:0.036 };
const FACE_FRONT = 'img/coin/front.jpg';
const FACE_BACK = 'img/coin/back.jpg';
const coinObj = (() => {
  const load = src => { const t = new THREE.TextureLoader().load(src); t.anisotropy = 8; return t; };
  const front = load(FACE_FRONT), back = load(FACE_BACK);
  /* serrilha da borda */
  const et = canvasTex(256, 16), ex = et.ctx;
  ex.fillStyle = '#7a6247'; ex.fillRect(0, 0, 256, 16);
  ex.fillStyle = '#4a3a2a'; for(let i = 0; i < 256; i += 4) ex.fillRect(i, 0, 2, 16);
  et.t.wrapS = THREE.RepeatWrapping; et.t.repeat.set(14, 1); et.t.needsUpdate = true;
  const faceMat = map => new THREE.MeshStandardMaterial({ map, emissive:0xffffff, emissiveMap:map, emissiveIntensity:0.22, roughness:0.42, metalness:0.3 });
  const edge = new THREE.MeshStandardMaterial({ map:et.t, color:0xd8c3a0, roughness:0.35, metalness:0.55 });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(COIN_R, COIN_R, COIN_T, 96, 1), [edge, faceMat(front), faceMat(back)]);
  mesh.rotation.x = PI/2;                       // face da frente voltada para a câmera
  const spin = new THREE.Group(); spin.add(mesh);
  const g = new THREE.Group(); g.add(spin); g.visible = false; scene.add(g);
  return { g, spin, mesh, front, back };
})();
/* textura das tampas do cilindro: endireita a imagem */
[coinObj.front, coinObj.back].forEach(t => { t.center.set(0.5, 0.5); t.rotation = PI/2; });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const _sq = new THREE.Quaternion(), _slot = new THREE.Vector3(), _n = new THREE.Vector3(), _plane = new THREE.Plane(), _hit = new THREE.Vector3();
const coinTarget = new THREE.Vector3();
function slotPose(){
  controls.slotHit.getWorldPosition(_slot);
  controls.slotHit.getWorldQuaternion(_sq);
  _n.set(0, 0, 1).applyQuaternion(_sq);
}
function pointerToWorld(ev, out){
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  slotPose();
  _plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, _slot.z + 0.12));
  if(ray.ray.intersectPlane(_plane, _hit)) out.copy(_hit);
}
function pick(ev){
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects([controls.pillHit, controls.slotHit], false);
  return { pill:hits.length > 0, slot:hits.some(h => h.object === controls.slotHit) };
}
function setCursor(){
  document.documentElement.style.cursor = game.hoverSlot ? 'pointer' : '';
}
/* a moeda fica estacionada ao lado da fenda: clicar nela ou na fenda insere */
const coinReady = () => game.credits === 0 && !game.inserting && !game.busy && !game.modal && coinObj.g.visible;
function pickCoin(ev){
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return coinObj.g.visible && ray.intersectObject(coinObj.mesh, false).length > 0;
}
addEventListener('pointermove', ev => {
  const h = pick(ev), c = pickCoin(ev);
  game.hoverPill = h.pill || c;
  game.hoverSlot = (h.slot || c) && coinReady();
  setCursor();
}, { passive:true });
/* no celular a moeda e a fenda ficam com poucos pixels: aceita o toque dentro de um raio em volta delas
   (alvo de ~44 px no toque, como pedem as diretrizes de acessibilidade) */
const _sp = new THREE.Vector3();
function nearCoinOrSlot(ev){
  const R = (ev.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches) ? 30 : 10;
  const near = obj => { obj.getWorldPosition(_sp); _sp.project(camera);
    return Math.hypot((_sp.x + 1) / 2 * innerWidth - ev.clientX, (1 - _sp.y) / 2 * innerHeight - ev.clientY) <= R; };
  return (coinObj.g.visible && near(coinObj.mesh)) || near(controls.slotHit);
}
/* toque/clique na moeda: detectado por pointerdown + pointerup, e não por 'click'.
   No Safari do iPhone o 'click' não chega ao window quando o toque cai no canvas
   (elemento sem nada "clicável"), então a moeda nunca era inserida no celular. */
const coinTap = { id:null, x:0, y:0, t:0 };
addEventListener('pointerdown', ev => {
  if(!ev.isPrimary) return;
  coinTap.id = ev.pointerId; coinTap.x = ev.clientX; coinTap.y = ev.clientY; coinTap.t = performance.now();
}, { passive:true });
addEventListener('pointercancel', () => { coinTap.id = null; }, { passive:true });
addEventListener('pointerup', ev => {
  if(ev.pointerId !== coinTap.id) return;
  coinTap.id = null;
  /* só conta como toque se o dedo quase não andou (senão é rolagem) */
  if(Math.hypot(ev.clientX - coinTap.x, ev.clientY - coinTap.y) > 12 || performance.now() - coinTap.t > 800) return;
  if(!coinReady()) return;
  const c = pickCoin(ev), h = pick(ev);
  if(!c && !h.slot && !nearCoinOrSlot(ev)) return;
  /* ainda lá em cima: primeiro leva a página até a máquina */
  if(coinTrip.t < 0.8){ snapTo(view.scrollMax); return; }
  insertCoin();
}, { passive:true });
function setLed(on){
  const c = on ? 0x3ddc84 : 0xff4b3e;
  controls.ledMat.color.setHex(c); controls.ledGlow.material.color.setHex(c);
}
function insertCoin(){
  game.inserting = true; game.coinOn = false; setCursor();
  const g = coinObj.g, sp = coinObj.spin;
  g.visible = true;
  const p0 = g.position.clone(), q0 = g.quaternion.clone(), s0 = g.scale.x;
  /* gira até ficar de lado, alinhada com a fenda vertical */
  const a0 = sp.rotation.y, a1 = Math.ceil((a0 - PI/2) / PI) * PI + PI/2 + PI;
  const t0 = performance.now(), dur = reduceMotion ? 1 : 900;
  const step = now => {
    const t = Math.min(1, (now - t0) / dur);
    slotPose();
    const q1 = _sq;
    const a = Math.min(1, t / 0.6), e1 = 1 - Math.pow(1 - a, 3);
    const b = Math.max(0, (t - 0.6) / 0.4), e2 = b * b;
    const front = _slot.clone().addScaledVector(_n, 0.045);
    g.position.lerpVectors(p0, front, e1).addScaledVector(_n, -0.07 * e2);
    g.quaternion.copy(q0).slerp(q1, e1);
    g.scale.setScalar(s0 + (0.68 - s0) * e1);   // encolhe ao se afastar: cabe na fenda
    sp.rotation.y = a0 + (a1 - a0) * e1;
    if(t < 1){ requestAnimationFrame(step); return; }
    g.visible = false;
    game.credits = 1; game.inserting = false;
    setLed(true); setCursor();
    window.dispatchEvent(new CustomEvent('claw:credit', { detail:{ credits:game.credits } }));
  };
  requestAnimationFrame(step);
}

/* ---------- interação: manopla ----------
   Clica, segura e arrasta. A distância do arraste vira a inclinação (até ~24°) e a
   velocidade do gancho, como um joystick de verdade. Solta: volta ao centro com mola. */
const JOY = { range:70, maxTilt:24 * PI/180, speed:0.42 };
const joy = { drag:false, sx:0, sy:0, dx:0, dy:0, tx:0, ty:0, vx:0, vz:0, hover:false };
const swing = { x:0, z:0, vx:0, vz:0 };
function pickJoy(ev){
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects([controls.joyHit, controls.ball], false).length > 0;
}
function joyCursor(){
  if(joy.drag) document.documentElement.style.cursor = 'grabbing';
  else if(joy.hover && game.credits > 0 && !game.busy) document.documentElement.style.cursor = 'grab';
  else if(dropHover && canDrop()) document.documentElement.style.cursor = 'pointer';
  else if(aim.on && canDrop()) document.documentElement.style.cursor = 'crosshair';
  else if(!game.coinOn && !game.hoverSlot) document.documentElement.style.cursor = '';
}
addEventListener('pointerdown', ev => {
  if(game.credits < 1 || game.busy || !pickJoy(ev)) return;
  joy.drag = true; joy.sx = ev.clientX; joy.sy = ev.clientY; joy.dx = joy.dy = 0;
  cancelSnap(); ev.preventDefault(); joyCursor();
});
addEventListener('pointermove', ev => {
  if(joy.drag){
    const dx = ev.clientX - joy.sx, dy = ev.clientY - joy.sy, len = Math.hypot(dx, dy), k = len > JOY.range ? JOY.range / len : 1;
    joy.dx = dx * k / JOY.range; joy.dy = dy * k / JOY.range;      // -1..1
  } else {
    joy.hover = pickJoy(ev);
    dropHover = pickDrop(ev);
  }
  joyCursor();
}, { passive:true });
const endDrag = () => { if(!joy.drag) return; joy.drag = false; joy.dx = joy.dy = 0; joyCursor(); };
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag); addEventListener('blur', endDrag);
/* no celular, o arraste da manopla não rola a página */
addEventListener('touchmove', ev => { if(joy.drag) ev.preventDefault(); }, { passive:false });

/* ---------- painel: telinha e leds da manopla ---------- */
const SCREEN = { key:'', blink:true, prizeUntil:0, prize:'' };
const LED_ON = new THREE.Color(0xff8a4c);
function drawFlip(f, v){
  const { ctx:x, c, t } = f.t; x.clearRect(0, 0, c.width, c.height);
  x.fillStyle = '#2a2a2a'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '500 96px "Helvetica Neue", Helvetica, Arial, sans-serif'; x.fillText(String(v).padStart(2, '0'), 64, 84); t.needsUpdate = true;
}
function updateFlips(now){
  const left = projects.filter(g => g.visible && g.parent === inside).length;
  [game.credits, left].forEach((v, i) => {
    const f = controls.flips[i];
    if(f.val === null){ f.val = v; drawFlip(f, v); return; }
    if(v !== f.val && !f.anim){ f.next = v; f.anim = now; }
    if(f.anim){
      const p = Math.min(1, (now - f.anim) / (reduceMotion ? 1 : 280));
      if(p >= 0.5 && f.next !== null){ drawFlip(f, f.next); f.val = f.next; f.next = null; }
      f.face.scale.y = Math.max(0.02, Math.abs(Math.cos(p * PI)));
      if(p >= 1){ f.anim = 0; f.face.scale.y = 1; }
    }
  });
}
window.addEventListener('claw:prize', ev => { SCREEN.prize = (ev.detail.project.title || '').toLowerCase(); SCREEN.prizeUntil = performance.now() + 4200; });
function screenLines(now){
  const left = projects.filter(g => g.visible && g.parent === inside).length;
  if(now < SCREEN.prizeUntil) return ['you got', SCREEN.prize];
  if(game.busy) return ['grabbing', '. . .'];
  if(game.inserting) return ['coin accepted', 'good luck'];
  if(left === 0) return ['all prizes collected', 'thanks for playing'];
  if(game.credits > 0){
    if(view.play > 0.9){
      /* projeto em destaque sob a garra: título e um destaque curto */
      if(tipCur){ const pr = tipCur.userData.project; return [pr.title.toLowerCase(), pr.hl || pr.company.toLowerCase()]; }
      return ['move the claw over a project', 'good luck'];
    }
    return ['1 credit', 'ready'];
  }
  return ['insert coin to grab a project', 'good luck'];
}
function drawScreen(lines, cursor){
  const { c, ctx:x, t } = controls.screenTex, W = c.width, H = c.height;
  const bg = x.createRadialGradient(W/2, H/2, 20, W/2, H/2, W*0.62);
  bg.addColorStop(0, '#16261b'); bg.addColorStop(1, '#0a120d');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.fillStyle = '#5ff08a'; x.shadowColor = 'rgba(95,240,138,.75)'; x.shadowBlur = 14;
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  x.font = '600 52px "SFMono-Regular", Menlo, Consolas, "Courier New", monospace';
  const fit = (str, max) => { let f = 52; while(x.measureText(str).width > max && f > 26){ f -= 2; x.font = '600 ' + f + 'px "SFMono-Regular", Menlo, Consolas, "Courier New", monospace'; } };
  fit(lines[0], W - 72); x.fillText(lines[0], 36, 86);
  x.font = '500 40px "SFMono-Regular", Menlo, Consolas, "Courier New", monospace';
  let l2 = lines[1]; while(x.measureText(l2).width > W - 96 && l2.length > 4) l2 = l2.slice(0, -2) + '…';
  x.globalAlpha = 0.8; x.fillText(l2, 36, 160); x.globalAlpha = 1;
  if(cursor){ const w2 = x.measureText(l2).width; x.fillRect(36 + w2 + 8, 154, 24, 6); }
  x.shadowBlur = 0;
  /* linhas de varredura */
  x.fillStyle = 'rgba(0,0,0,.22)'; for(let y = 0; y < H; y += 4) x.fillRect(0, y, W, 1.6);
  t.needsUpdate = true;
}
function updatePanel(now){
  const lines = screenLines(now), blink = reduceMotion ? true : Math.floor(now / 520) % 2 === 0;
  const key = lines.join('|') + (blink ? '1' : '0');
  if(key !== SCREEN.key){ SCREEN.key = key; drawScreen(lines, blink); }
  if(controls.flips) updateFlips(now);
  /* leds de direção: N quando a manopla vai para o fundo, L/O para os lados */
  controls.dirLeds.forEach(d => {
    const v = Math.max(0, d.ux * joy.tx + d.uy * -joy.ty), on = Math.min(1, Math.max(0, (v - 0.12) / 0.5));
    d.m.color.copy(d.idle).lerp(LED_ON, on);
    d.gl.material.opacity = on * 0.85;
  });
}

let lastT = performance.now();
function updateJoy(now){
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  /* a manopla espelha o gancho:
     - mira pelo mouse: o comando é a direção até o ponto mirado (a manopla inclina para lá);
     - durante a pegada automática: inclina conforme o gancho anda (até o buraco, por ex.) */
  if(game.busy){
    const vx = (claw.x - (joy.px ?? claw.x)) / Math.max(dt, 1e-3), vz = (claw.z - (joy.pz ?? claw.z)) / Math.max(dt, 1e-3);
    joy.dx = Math.max(-1, Math.min(1, vx / 0.5)); joy.dy = Math.max(-1, Math.min(1, vz / 0.5));
  } else if(!joy.drag && aim.on && game.credits > 0 && !game.modal){
    joy.dx = Math.max(-1, Math.min(1, (aim.x - claw.x) / 0.07));
    joy.dy = Math.max(-1, Math.min(1, (aim.z - claw.z) / 0.07));
  } else if(!joy.drag){ joy.dx = joy.dy = 0; }
  joy.px = claw.x; joy.pz = claw.z;
  /* inclinação da manopla: segue o comando; ao soltar, mola com leve rebote */
  const k = joy.drag ? 0.35 : 0.18;
  joy.tx += (joy.dx - joy.tx) * k; joy.ty += (joy.dy - joy.ty) * k;
  controls.stick.rotation.set(joy.ty * JOY.maxTilt, joy.tx * JOY.maxTilt, 0);   // arrastar p/ cima inclina p/ o fundo
  /* velocidade do gancho proporcional à inclinação (com zona morta pequena) */
  const dz = v => (game.busy || Math.abs(v) < 0.08) ? 0 : v;
  const tvx = dz(joy.tx) * JOY.speed, tvz = dz(joy.ty) * JOY.speed;
  joy.vx += (tvx - joy.vx) * Math.min(1, dt * 8); joy.vz += (tvz - joy.vz) * Math.min(1, dt * 8);
  const { hw, D } = chamber;
  const ox = claw.x, oz = claw.z;
  claw.x = Math.max(-hw + 0.14, Math.min(hw - 0.14, claw.x + joy.vx * dt));
  claw.z = Math.max(-D/2 + 0.15, Math.min(D/2 - 0.14, claw.z + joy.vz * dt));
  const ax = (claw.x - ox) / Math.max(dt, 1e-3), az = (claw.z - oz) / Math.max(dt, 1e-3);
  /* pêndulo: o gancho atrasa um pouco em relação ao carro e balança ao parar */
  swing.vx += (-ax * 0.9 - swing.x * 18) * dt; swing.vx *= Math.pow(0.12, dt); swing.x += swing.vx * dt;
  swing.vz += (-az * 0.9 - swing.z * 18) * dt; swing.vz *= Math.pow(0.12, dt); swing.z += swing.vz * dt;
}

/* ---------- botão: descer, pegar, levar ao buraco ---------- */
let dropHover = false;
function pickDrop(ev){
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObject(controls.dropHit, false).length > 0;
}
const canDrop = () => game.credits > 0 && !game.busy && !game.modal && view.play > 0.9;
addEventListener('pointerdown', ev => { if(canDrop() && pickDrop(ev)){ ev.preventDefault(); cancelSnap(); runDrop(); } });

/* ---------- mira pelo mouse ----------
   Depois da ficha, apontar dentro da vitrine leva o gancho até lá; clicar faz descer.
   O ponto mirado é calculado num plano na altura do centro das esferas. */
const aim = { on:false, x:0, z:0, used:false };
const hintEl = document.getElementById('hint');
const _ap = new THREE.Plane(), _apN = new THREE.Vector3(), _apP = new THREE.Vector3(), _apH = new THREE.Vector3();
function aimAt(ev){
  if(!(game.credits > 0) || view.play < 0.9 || game.modal) return null;
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if(ray.intersectObjects([controls.joyHit, controls.ball, controls.dropHit, controls.pillHit], false).length) return null;
  inside.updateMatrixWorld();
  _apP.set(0, chamber.floorY + 0.11, 0); inside.localToWorld(_apP);
  _apN.set(0, 1, 0).transformDirection(inside.matrixWorld);
  _ap.setFromNormalAndCoplanarPoint(_apN, _apP);
  /* ativa em toda a abertura do vidro */
  if(!ray.intersectObject(chamber.glass, false).length) return null;
  const { hw, D } = chamber;
  /* no alto da vitrine a linha de visão passa por trás do fundo: usa o painel do fundo
     para achar o x e prende o gancho na borda de trás */
  let hit = ray.ray.intersectPlane(_ap, _apH);
  if(hit){ inside.worldToLocal(_apH); }
  if(!hit || _apH.z < -D){
    _apP.set(0, 0, -D); inside.localToWorld(_apP);
    _apN.set(0, 0, 1).transformDirection(inside.matrixWorld);
    _ap.setFromNormalAndCoplanarPoint(_apN, _apP);
    if(!ray.ray.intersectPlane(_ap, _apH)) return null;
    inside.worldToLocal(_apH); _apH.z = -D;
  }
  _apH.x = Math.max(-hw, Math.min(hw, _apH.x)); _apH.z = Math.max(-D, Math.min(0, _apH.z));
  return { lx:_apH.x, lz:_apH.z,
    x:Math.max(-hw + 0.14, Math.min(hw - 0.14, _apH.x)),
    z:Math.max(-D/2 + 0.15, Math.min(D/2 - 0.14, _apH.z + D/2)) };
}
addEventListener('pointermove', ev => {
  if(joy.drag || ev.pointerType === 'touch') return;
  const a = aimAt(ev);
  aim.on = !!a; if(a){ aim.x = a.x; aim.z = a.z; }
  joyCursor();
}, { passive:true });
addEventListener('pointerleave', () => { aim.on = false; });
document.addEventListener('mouseleave', () => { aim.on = false; });
addEventListener('pointerdown', ev => {
  if(!canDrop() || joy.drag || pickDrop(ev) || pickJoy(ev)) return;
  const a = aimAt(ev); if(!a) return;
  ev.preventDefault(); cancelSnap();
  /* alvo: a esfera mais perto do ponto clicado (mesmo que o gancho ainda esteja a caminho) */
  let best = null, bd = 0.1;
  projects.forEach(g => { if(!g.visible || g.parent !== inside) return; const d = Math.hypot(g.position.x - a.lx, g.position.z - a.lz); if(d < bd){ bd = d; best = g; } });
  aim.on = false;
  runDrop(best, { x:a.x, z:a.z });
});
/* atalho de teclado: espaço desce o gancho durante o jogo */
const topNav = document.getElementById('topnav');
/* textos do hero copiáveis: o canvas fica por cima deles (a máquina sobe cobrindo o texto),
   então, com o ponteiro sobre um texto que a máquina não está cobrindo, o canvas deixa o clique passar */
{ const stageEl = document.getElementById('stage');
  const texts = [document.querySelector('.hero h1>span[aria-hidden]:not(.coin-spot)'), document.querySelector('.hero p')];
  const tray = new THREE.Raycaster(), tv = new THREE.Vector2();
  addEventListener('pointermove', ev => {
    if(ev.buttons) return;                       // arrastando (selecionando): mantém como está
    let over = false;
    if(!game.modal && view.play < 0.05) for(const el of texts){
      const r = el.getBoundingClientRect();
      if(ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom){ over = true; break; }
    }
    if(over){
      tv.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
      tray.setFromCamera(tv, camera);
      over = !tray.intersectObject(machine, true).some(h => h.object.visible && h.object.material && !h.object.material.transparent);
    }
    stageEl.style.pointerEvents = over ? 'none' : '';
  }, { capture:true, passive:true });
}
/* navegação: Work desce até a máquina; About volta ao topo; Contact ainda sem destino */
document.getElementById('nav-work').addEventListener('click', ev => { ev.preventDefault(); scrollTo({ top:document.documentElement.scrollHeight, behavior:reduceMotion ? 'auto' : 'smooth' }); });
document.getElementById('nav-about').addEventListener('click', ev => { ev.preventDefault(); scrollTo({ top:0, behavior:reduceMotion ? 'auto' : 'smooth' }); });
document.getElementById('nav-contact').addEventListener('click', ev => ev.preventDefault());
addEventListener('keydown', ev => { if(ev.code === 'Space' && !game.modal && canDrop()){ ev.preventDefault(); runDrop(keyTarget || undefined); keyTarget = null; aim.on = false; } });
/* teclado: Enter leva até a máquina e insere a moeda; ← e → levam o gancho de cápsula em cápsula */
let keyPick = -1, keyTarget = null;   // cápsula escolhida pelas setas; o mouse ou o toque desfazem a escolha
['pointerdown', 'pointermove'].forEach(t => addEventListener(t, () => { keyTarget = null; }, { passive:true }));
addEventListener('keydown', ev => {
  if(game.modal || ev.repeat || ev.target.closest('button') || (ev.target.closest('a') && !topNav.classList.contains('off'))) return;
  if(ev.key === 'Enter' && coinReady()){
    ev.preventDefault();
    if(coinTrip.t < 0.8) snapTo(view.scrollMax); else insertCoin();
    return;
  }
  const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
  if(!step || !canDrop()) return;
  const left = projects.filter(g => g.visible && g.parent === inside).sort((a, b) => a.position.x - b.position.x);
  if(!left.length) return;
  ev.preventDefault();
  keyPick = keyPick < 0 ? (step > 0 ? 0 : left.length - 1) : (keyPick + step + left.length) % left.length;
  const g = left[keyPick % left.length];
  keyTarget = g; aim.on = true; aim.x = g.position.x; aim.z = g.position.z + chamber.D / 2;
});


const wait = ms => new Promise(r => setTimeout(r, reduceMotion ? 0 : ms));
function tween(ms, fn, ease){
  ease = ease || (t => t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2) / 2);
  return new Promise(res => {
    if(reduceMotion){ fn(1); res(); return; }
    const t0 = performance.now();
    const step = now => { const t = Math.min(1, (now - t0) / ms); fn(ease(t)); t < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  });
}
const lerp = (a, b, t) => a + (b - a) * t;
/* altura da cabeça do gancho (em coordenadas da vitrine) para um dado comprimento de cabo */
const headTop = () => chamber.H - 0.02 - 0.032;
async function runDrop(forced, aimAt){
  game.busy = true; aim.used = true; joy.dx = joy.dy = 0; swing.x = swing.z = swing.vx = swing.vz = 0;
  const target = forced !== undefined ? forced : tipCur;   // esfera sob o gancho (pode ser nenhuma)
  tipEl.classList.remove('on'); tipCur = null;
  /* aperta o botão */
  tween(120, t => { controls.dropCap.position.z = 0.007 - 0.006 * t; controls.dropMat.emissiveIntensity = 0.5 * t; });
  const L0 = claw.rest, o0 = claw.open, x0 = claw.x, z0 = claw.z;
  claw.len = L0;
  /* abre as garras e centraliza sobre a esfera (o gancho "corrige" a mira) */
  const tx = target ? target.position.x : (aimAt ? aimAt.x : x0), tz = target ? target.position.z + chamber.D / 2 : (aimAt ? aimAt.z : z0);
  await tween(380, t => { claw.open = lerp(o0, 1, t); claw.x = lerp(x0, tx, t); claw.z = lerp(z0, tz, t); });
  tween(160, t => { controls.dropCap.position.z = 0.001 + 0.006 * t; controls.dropMat.emissiveIntensity = 0.5 * (1 - t); });
  /* desce: cabeça até a altura em que os dedos envolvem a esfera (ou encostam na cama) */
  const headY = target ? target.position.y + GRIP_Y : chamber.floorY + BED_TOP + TIP_REACH;
  const L1 = headTop() - headY;
  await tween(1150, t => { claw.len = lerp(L0, L1, t); }, t => 1 - Math.pow(1 - t, 2.2));
  await wait(140);
  /* fecha: até encostar na esfera, ou até cruzar os dedos se veio vazio */
  await tween(420, t => { claw.open = lerp(1, target ? 0 : -0.73, t); });
  if(target){ claw.parts.head.attach(target); }
  await wait(160);
  /* sobe devagar no começo, como um guincho com carga */
  await tween(1100, t => { claw.len = lerp(L1, L0, t); }, t => t * t * (3 - 2 * t));
  if(target){
    /* leva até o buraco */
    const xa = claw.x, za = claw.z, xc = (CHUTE.x0 + CHUTE.x1) / 2, zc = (CHUTE.z0 + CHUTE.z1) / 2 + chamber.D / 2;
    await tween(1300, t => { claw.x = lerp(xa, xc, t); claw.z = lerp(za, zc, t); });
    await wait(350);
    /* solta: a esfera cai reta dentro do buraco, acelerando */
    inside.attach(target);
    tween(300, t => { claw.open = lerp(0, 1, t); });
    const y0 = target.position.y, r0 = target.rotation.z;
    await tween(620, t => { target.position.y = lerp(y0, chamber.floorY - 0.3, t); target.rotation.z = r0 + 0.8 * t; }, t => t * t);
    target.visible = false;
    window.dispatchEvent(new CustomEvent('claw:prize', { detail:{ project:target.userData.project } }));
  }
  const oe = claw.open;
  await tween(320, t => { claw.open = lerp(oe, 0.42, t); });
  claw.len = null; claw.drop = 0;
  /* a ficha foi usada */
  game.credits = 0; setLed(false); game.busy = false; joyCursor();
}

/* ---------- pista: qual projeto está sob o gancho ---------- */
const tipEl = document.getElementById('tip'), tipT = document.getElementById('tip-t'), tipC = document.getElementById('tip-c');
let tipCur = null;
const _tp = new THREE.Vector3();
function updateTip(){
  let best = null, bd = 0.085;
  if(game.credits > 0 && view.play > 0.9 && !game.busy){
    /* só esferas que ainda estão na vitrine (as já pegas não contam) */
    projects.forEach(g => { if(!g.visible || g.parent !== inside) return; const d = Math.hypot(g.position.x - claw.cx, g.position.z - claw.cz); if(d < bd){ bd = d; best = g; } });
  }
  projects.forEach(g => { const u = g.userData.sel.material.uniforms.uOp, want = g === best ? 2.4 : 0; u.value += (want - u.value) * 0.2; });
  if(best !== tipCur){
    tipCur = best;
    if(best){ tipT.textContent = best.userData.project.title; tipC.textContent = '· ' + best.userData.project.company; }
    tipEl.classList.toggle('on', !!best);
  }
  if(tipCur){
    /* ancorado no topo da esfera mirada */
    tipCur.updateMatrixWorld(); _tp.set(0, CAP_R * 1.02, 0).applyMatrix4(tipCur.matrixWorld).project(camera);
    tipEl.style.left = ((_tp.x + 1) / 2 * innerWidth) + 'px';
    tipEl.style.top = ((1 - _tp.y) / 2 * innerHeight) + 'px';
  }
}

/* ---------- prêmios pegos ---------- */
/* miniaturas: cada cápsula renderizada uma vez num renderer pequeno à parte */
const thumbs = {};
(function makeThumbs(){
  try{
    const r = new THREE.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:true });
    r.setPixelRatio(2); r.setSize(120, 120); r.setClearColor(0x000000, 0);
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 0.9));
    const dl = new THREE.DirectionalLight(0xffffff, 0.6); dl.position.set(-1, 2, 2); sc.add(dl);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 10);
    cam.position.set(0, 0.2, 0.42); cam.lookAt(0, 0.0, 0);
    projects.forEach(g => {
      const c = g.clone(); c.position.set(0, 0, 0); c.rotation.set(0, g.rotation.y, 0); c.visible = true;
      c.traverse(o => { if(o.material && o.material.uniforms && o.material.uniforms.uOp) o.visible = false; });
      sc.add(c); r.render(sc, cam); thumbs[g.userData.project.id] = r.domElement.toDataURL('image/png'); sc.remove(c);
    });
    r.dispose();
  }catch(e){}
})();
const prizesEl = document.getElementById('prizes'), prizesL = document.getElementById('prizes-l'), prizesH = document.getElementById('prizes-h');
const STORE = 'claw-prizes-v2';
let collected = [];
try{ collected = JSON.parse(localStorage.getItem(STORE) || '[]').filter(id => PROJECTS.some(p => p.id === id)); }catch(e){}
function saveCollected(){ try{ localStorage.setItem(STORE, JSON.stringify(collected)); }catch(e){} }
function renderPrizes(newId){
  prizesL.innerHTML = collected.map(id => {
    const p = PROJECTS.find(q => q.id === id);
    return '<li' + (id === newId ? ' class="new"' : '') + ' data-id="' + id + '"><button type="button" aria-label="Rever ' + p.title.replace(/"/g, '&quot;') + ' · ' + p.company + '"><img src="' + (thumbs[id] || '') + '" alt=""></button></li>';
  }).join('');
}
/* quem já pegou volta e encontra a vitrine sem essas esferas */
projects.forEach(g => { if(collected.includes(g.userData.project.id)) g.visible = false; });
renderPrizes();
prizesL.addEventListener('pointerover', ev => {
  const li = ev.target.closest('li'); if(!li) return;
  const p = PROJECTS.find(q => q.id === li.dataset.id); prizesH.textContent = p.title + ' · ' + p.company;
});
prizesL.addEventListener('pointerout', ev => { if(!ev.relatedTarget || !prizesL.contains(ev.relatedTarget)) prizesH.textContent = 'your prizes'; });
['pointerdown', 'click'].forEach(t => prizesEl.addEventListener(t, ev => ev.stopPropagation()));
prizesL.addEventListener('click', ev => {
  const li = ev.target.closest('li'); if(!li) return;
  /* o modal do projeto escuta este evento (próxima etapa) */
  window.dispatchEvent(new CustomEvent('claw:open', { detail:{ project:PROJECTS.find(q => q.id === li.dataset.id) } }));
});
/* ao cair no buraco, a miniatura voa do buraco até a fileira de prêmios */
window.addEventListener('claw:prize', ev => {
  const p = ev.detail.project; if(collected.includes(p.id)) return;
  const v = new THREE.Vector3((CHUTE.x0 + CHUTE.x1) / 2, chamber.floorY, (CHUTE.z0 + CHUTE.z1) / 2);
  inside.localToWorld(v); v.project(camera);
  collected.push(p.id); saveCollected();
  const fly = document.createElement('img'); fly.className = 'fly'; fly.src = thumbs[p.id] || ''; fly.alt = '';
  fly.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; fly.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
  document.body.appendChild(fly);
  prizesEl.classList.add('on');
  renderPrizes(p.id);
  const li = prizesL.querySelector('[data-id="' + p.id + '"]'); li.style.visibility = 'hidden';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const r = li.getBoundingClientRect();
    fly.style.left = (r.left + r.width / 2) + 'px'; fly.style.top = (r.top + r.height * 0.55) + 'px'; fly.style.width = r.width + 'px';
  }));
  setTimeout(() => { li.style.visibility = ''; li.classList.add('new'); fly.remove(); }, reduceMotion ? 0 : 720);
});

/* ---------- modal do projeto ----------
   Conteúdo de cada projeto: substitua pelos textos e imagens reais.
   shots: lista de imagens (src) — enquanto vazia, aparecem molduras de exemplo. */
const CONTENT = {
  /* estudo de caso completo: meta, lead, facts e body (seções e imagens intercaladas) */
  'primeiros-passos': { year:'2025', role:'Product Designer', team:'Produto, Engenharia, Dados', summary:['Case study coming soon.'],
    shots:[ 'img/jp/cover.jpg', { src:'img/jp/still-gifts.jpg', anim:'jp-gifts' }, { src:'img/jp/still-journey.jpg', anim:'jp-journey' } ] },
  'facelift-home': {
    meta:'Mercado Bitcoin · 2026',
    lead:'A redesign of the Mercado Bitcoin app’s Home and Products tab that gives every space on the screen one clear job, so the right action shows up at the right moment for each client.',
    facts:[['Role', 'Senior Product Designer'], ['Timeline', 'Sep – Nov 2026 · 3 months'], ['Team', 'Engagement squad, with PM'], ['Status', 'In development']],
    body:[
      { shot:'img/facelift-1.jpg' },
      { k:'01 · Context', h:'A Home built by stacking',
        text:['Mercado Bitcoin is a crypto-first investment platform. Besides crypto, the app offers fixed income, passive income, credit, Pix payments, a card and MB One, an advisory service.',
              'Over time the Home grew by stacking: every new demand became a new card. Spaces had no defined role, critical notices competed with marketing, and the items that convert the most were pushed further down the scroll.',
              'The facelift worked within the current tech architecture, bringing forward concepts from the long-term app rebuild so we could validate UX and UI hypotheses early instead of waiting for it.'],
        sub:'Pains we mapped',
        cards:[['Unclear hierarchy', 'Regulatory and account notices fighting for space with campaigns.'],
               ['Too many shortcuts', 'Nine entry points, several of them repeating each other.'],
               ['Campaigns mixed with offers', 'A single campaign could take over up to six spaces at once.'],
               ['Hidden crypto prices', 'Prices only showed up after scrolling past the first fold.'],
               ['Products competing for space', 'Reordering cards kept changing the layout, but not the results.'],
               ['MB One with no distinction', 'Advised clients didn’t see themselves, or their advisor, on the Home.']] },
      { shot:{ src:'img/facelift-5.jpg', bg:'img/facelift-5-bg.jpg', anim:'dark' }, cap:'Header states, wealth widgets and the crypto market on the first fold.' },
      { k:'02 · Goal', h:'One job per space',
        text:['Make the Home simpler and cleaner: the entry point to every journey, highlighting the ideal action for each moment of the client’s life. And turn the Products tab into an active place to explore products and campaigns.'],
        sub:'Design principles',
        rows:[['Header', 'Only what is critical, or the MB One identity. No campaigns, no product offers.'],
              ['Shortcuts', 'Four fixed actions: Pix, Invest, Deposit and Withdraw.'],
              ['Wealth', 'Investments separated from the account balance, with pending items inside the widget.'],
              ['Campaigns', 'The ad unit only appears when there is an active campaign, with its own look.'],
              ['Crypto market', 'Prices on the first fold, with each asset’s benefits shown right on the card.'],
              ['For you', 'Offers chosen by the client’s profile instead of products fighting for order.'],
              ['Products tab', 'Search, categories, campaigns and curated showcases to explore.']],
        note:['How we measure it', 'We measure the quality of each click, not the volume. Every decision in the project was grounded in data, and I keep owning the KPI follow-up as the new Home is built.'] },
      { shot:{ src:'img/facelift-6.jpg', bg:'img/facelift-6-bg.jpg', anim:'light' }, cap:'Three investment scenarios, each with a different mix of product widgets in “For you”.' },
      { k:'03 · My role', h:'Leading the upstream',
        text:['As Senior Product Designer I led the upstream end to end, from discovery to validation. Stakeholder alignment was shared with the PM.'],
        rows:[['Discovery', 'Mapped the pains from a component inventory, click and conversion data, campaign analysis, customer feedback and internal stakeholders.'],
              ['Concepts', 'Framed “if… then…” hypotheses, each tied to a pain and to a design concept, for both Retail and MB One clients.'],
              ['Usability testing', 'Planned in-person usability tests with more than 16 users across two Design Days.'],
              ['Product Review', 'Built and presented the case and the proposed decisions to leadership at the executive Product Review.'],
              ['Handoff', 'Turned the concepts into components on MB’s design system: product widgets with scenarios, header notices, crypto cards, shortcuts and loading and error states, with specs for every microinteraction.'],
              ['Follow-up', 'Owning the KPIs while the new Home is in development.']],
        note:['What testing showed', 'Most participants found the new Home cleaner and simpler than the current app, read investments and account balance as separate things, and saw “For you” as tailored to their profile.'] },
      { shot:'img/facelift-3.jpg' },
      { shot:'img/facelift-4.jpg' },
      { shot:'img/facelift-2.jpg' }
    ] },
  'phoenix-invest': { year:'', role:'Product Designer', team:'', summary:['Case study coming soon.'], shots:[] },
  'acerto-cadastro': { year:'', role:'Product Designer', team:'', summary:['Case study coming soon.'], shots:[] },
  'acerto-ds': { year:'', role:'Product Designer', team:'', summary:['Case study coming soon.'], shots:[] }
};
/* ---------- shots animados (telas do app MB) ----------
   Os celulares dos shots 5 e 6 ganham as telas inteiras exportadas do Figma (Home - Produtos)
   e quatro animações do projeto: rolagem com a barra fixa, tags do card cripto alternando,
   cashback subindo no card de saldo e o carrossel de avisos no header.
   Tudo em coordenadas da tela do app (360 × 800) e escalado para o celular do shot. */
const MB = {
  phones: { dark:[238, 999, 1759], light:[238, 1000, 1761] }, top:208, pw:561, ph:1246, iw:2560, ih:1664,
  screens: {
    dark:  [ { img:'d1', h:1717, cc:816, saldo:478, amt:547 }, { img:'d2', h:1705, cc:804, saldo:466, amt:535, car:true, still:true }, { img:'d3', h:1593, cc:692, saldo:354, amt:423, hs:'car_dark', hsBg:'#0c0c14', hsMax:148 } ],
    light: [ { img:'l1', h:1593, cc:692, saldo:354, amt:423, para:906 }, { img:'l2', h:1617, cc:716, saldo:378, amt:447, para:930 }, { img:'l3', h:1749, cc:848, saldo:510, amt:579, para:1062 } ]
  },
  live: [], raf:0, ro:null, io:null, t0:0
};
function mbShotHTML(theme, src, alt){
  const xs = MB.phones[theme];
  const ph = xs.map((x, i) => {
    const s = MB.screens[theme][i], tabs = 'img/mb/tab_' + theme + '.jpg';
    const tagsIn = (l, t) => '<div class="mb-tags" style="left:' + l + 'px;top:' + t + 'px"><div class="strip"><b>10% Cashback</b><b>24h de taxa zero</b><b>10% Cashback</b></div></div>';
    const tags = s.hs ? '<div class="mb-hs" style="top:' + s.cc + 'px;background:' + s.hsBg + '"><div class="row"><img src="img/mb/' + s.hs + '.png" alt="">' + tagsIn(44, 16) + '</div></div>'
                      : tagsIn(60, s.cc + 16);
    const cb = '<div class="mb-cb" style="left:16px;top:' + s.saldo + 'px;width:156px;height:170px"><div class="box" style="top:' + (s.amt + 10 - 26 - s.saldo) + 'px"><i>Cashback de ontem</i><strong>+ R$ 12,40</strong></div></div>';
    const car = s.car ? '<div class="mb-car"><div class="trk">' + [1, 2, 3].map((n, k) => '<img src="img/mb/n' + n + '.png" alt="" style="left:' + (k * 312) + 'px">').join('') + '</div></div>' : '';
    return '<div class="mbphone" style="left:' + (x / MB.iw * 100) + '%;top:' + (MB.top / MB.ih * 100) + '%;width:' + (MB.pw / MB.iw * 100) + '%;height:' + (MB.ph / MB.ih * 100) + '%">'
      + '<div class="vp"><div class="scr"><img src="img/mb/' + s.img + '.jpg" alt="" decoding="async">' + tags + (s.still ? '' : cb) + car + '</div>'
      + '<img class="tab" src="' + tabs + '" alt=""></div></div>';
  }).join('');
  return '<div class="shot mbshot ' + theme + '" role="img" aria-label="' + alt + ' (animação)"><img class="mbbg" src="' + esc(src) + '" alt="" decoding="async">' + ph + '</div>';
}
const mbEase = { io:t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2, out:t => 1 - Math.pow(1 - t, 3), in:t => t*t*t };
const mbSeg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
function mbStart(root){
  jpStart(root);
  root.querySelectorAll('.mbshot').forEach(el => {
    const theme = el.classList.contains('dark') ? 'dark' : 'light';
    const phones = [...el.querySelectorAll('.mbphone')].map((p, i) => {
      const s = MB.screens[theme][i];
      return { el:p, vp:p.querySelector('.vp'), scr:p.querySelector('.scr'), strip:p.querySelector('.mb-tags .strip'), box:p.querySelector('.mb-cb .box'),
               trk:p.querySelector('.mb-car .trk'), notes:[...p.querySelectorAll('.mb-car img')], hs:p.querySelector('.mb-hs .row'), s, off:i * 1.3,
               s1:Math.max(0, Math.min(s.h - 712, s.cc - 330)), smax:s.h - 712, boxTop:s.amt + 10 - 26 - s.saldo };
    });
    MB.live.push({ el, phones, vis:false });
  });
  if(!MB.live.length) return;
  MB.ro = new ResizeObserver(mbLayout); MB.live.forEach(l => MB.ro.observe(l.el));
  MB.io = new IntersectionObserver(es => { es.forEach(e => { const l = MB.live.find(q => q.el === e.target); if(l) l.vis = e.isIntersecting; }); mbKick(); }, { root:mCard, rootMargin:'100px' });
  MB.live.forEach(l => MB.io.observe(l.el));
  mbLayout(); MB.t0 = performance.now();
}
function mbStop(){
  jpStop();
  cancelAnimationFrame(MB.raf); MB.raf = 0;
  if(MB.ro) MB.ro.disconnect(); if(MB.io) MB.io.disconnect();
  MB.ro = MB.io = null; MB.live = [];
}
function mbLayout(){ MB.live.forEach(l => l.phones.forEach(p => { p.vp.style.transform = 'scale(' + (p.el.clientWidth / 360) + ')'; })); }
function mbKick(){ if(!MB.raf && MB.live.some(l => l.vis)) MB.raf = requestAnimationFrame(mbFrame); }
const MB_CAR = [16, -280, -576], MB_SEQ = [0, 1, 2, 1];
function mbFrame(now){
  MB.raf = 0;
  if(!MB.live.some(l => l.vis)) return;
  const T = (now - MB.t0) / 1000;
  MB.live.forEach(l => { if(l.vis) l.phones.forEach(p => {
    const t = ((T - p.off) % 14 + 14) % 14;
    /* rolagem: topo → mercado cripto → fim → topo, com a barra de navegação fixa */
    let y = 0;
    if(p.s.still) y = 0;
    else if(p.s.para){
      /* vai direto para "Para você", fica alguns segundos e volta ao topo */
      const yp = Math.min(p.smax, p.s.para - 120);
      if(t < 4.6) y = 0;
      else if(t < 6.2) y = yp * mbEase.io(mbSeg(t, 4.6, 6.2));
      else if(t < 10.6) y = yp;
      else y = yp * (1 - mbEase.io(mbSeg(t, 10.6, 12.2)));
    }
    else if(p.hs){
      /* desce até o mercado cripto, rola os cards para o lado, volta e sobe */
      if(t < 4.6) y = 0;
      else if(t < 6.2) y = p.s1 * mbEase.io(mbSeg(t, 4.6, 6.2));
      else if(t < 11.6) y = p.s1;
      else y = p.s1 * (1 - mbEase.io(mbSeg(t, 11.6, 13.2)));
      let x = 0;
      if(t >= 6.6 && t < 8.2) x = p.s.hsMax * mbEase.io(mbSeg(t, 6.6, 8.2));
      else if(t >= 8.2 && t < 9.6) x = p.s.hsMax;
      else if(t >= 9.6 && t < 11) x = p.s.hsMax * (1 - mbEase.io(mbSeg(t, 9.6, 11)));
      p.hs.style.transform = 'translate3d(' + (-x).toFixed(2) + 'px,0,0)';
    }
    else if(t < 4.6) y = 0;
    else if(t < 6.2) y = p.s1 * mbEase.io(mbSeg(t, 4.6, 6.2));
    else if(t < 10) y = p.s1;
    else if(t < 11.6) y = p.s1 + (p.smax - p.s1) * mbEase.io(mbSeg(t, 10, 11.6));
    else if(t < 12.4) y = p.smax;
    else y = p.smax * (1 - mbEase.io(mbSeg(t, 12.4, 13.8)));
    p.scr.style.transform = 'translate3d(0,' + (-y).toFixed(2) + 'px,0)';
    /* cashback: espera 800 ms, sobe em 400 ms (ease-out), fica 2,5 s e desce em 300 ms (ease-in) */
    const hidden = 170 - p.boxTop + 4;
    let cb = hidden;
    if(t >= .8 && t < 1.2) cb = hidden * (1 - mbEase.out(mbSeg(t, .8, 1.2)));
    else if(t >= 1.2 && t < 3.7) cb = 0;
    else if(t >= 3.7 && t < 4) cb = hidden * mbEase.in(mbSeg(t, 3.7, 4));
    if(p.box) p.box.style.transform = 'translate3d(0,' + cb.toFixed(2) + 'px,0)';
    /* tags do card cripto: cada condição fica 2,5 s e a troca sobe 17 px em 400 ms */
    const tt = (T + p.off) % 5.8, k = tt < 2.9 ? 0 : 1, f = mbEase.io(mbSeg(tt - k * 2.9, 2.5, 2.9));
    p.strip.style.transform = 'translate3d(0,' + (-17 * (k + f)).toFixed(2) + 'px,0)';
    /* carrossel de avisos: troca a cada 3,2 s, deslize de 300 ms com ease-out */
    if(p.trk){
      const P = 3.2, n = Math.floor(T / P), ph = T - n * P, a = MB_SEQ[n % 4], b = MB_SEQ[(n + 1) % 4];
      const q = mbEase.out(mbSeg(ph, P - .3, P));
      p.trk.style.transform = 'translate3d(' + (MB_CAR[a] + (MB_CAR[b] - MB_CAR[a]) * q).toFixed(2) + 'px,0,0)';
      p.notes.forEach((img, j) => {
        const act = (j === a ? 1 - q : 0) + (j === b ? q : 0);
        img.style.opacity = (.64 + .36 * act).toFixed(3);
        img.style.filter = act > .99 ? 'none' : 'blur(' + (3.6 * (1 - act)).toFixed(2) + 'px)';
      });
    }
  }); });
  MB.raf = requestAnimationFrame(mbFrame);
}
/* ---------- shots animados: Jornada de primeiros passos ----------
   Um celular por shot, no mesmo fundo de nuvens da capa. As telas vêm do Figma
   (Portfólio · Claw Machine — explorações) em 375 × 812 e são escaladas para o celular.
   gifts: abertura dos presentes e, depois, o carrossel rolando para o lado em loop.
   journey: Home → presentes → Começar a investir → 3 perguntas → recomendações. */
const JP = {
  K: 375 / 390,                                   /* telas dos presentes foram desenhadas em 390 de largura */
  cardW: 383 * 375 / 390, cardH: 480 * 375 / 390, /* imagem do card com 40 px de folga para a sombra */
  init: [[195, 769.7, 0, .8954], [166.6, 755.9, -6, .8954], [220.7, 778.2, 6, .8954]],
  fin: [[183.5, 409], [502.5, 409], [821.5, 409]],
  scroll: [0, 319, 615],
  dots: [175, 195, 215], dotY: 630,
  live: [], raf: 0, io: null, ro: null, last: 0
};
const JP_J = {   /* linha do tempo da jornada (s) */
  L: 22.4,
  scenes: [['home', 0], ['gift', 2.2], ['start', 7.0], ['s1', 9.0], ['s2', 11.4], ['s3', 13.8], ['perfil', 16.2]],
  giftTap: 3.7,
  on: { s1: 10.0, s2: 12.4, s3: 14.8 },
  taps: [[1.75, 92, 171], [3.7, 187.5, 658], [6.55, 187.5, 727], [8.55, 187.5, 772], [9.9, 187.5, 360], [10.95, 187.5, 756],
         [12.3, 187.5, 360], [13.35, 187.5, 756], [14.7, 187.5, 384], [15.75, 187.5, 756]],
  perfilScroll: [17.4, 18.8, 270], back: 21.8
};
function jpShotHTML(kind, alt){
  const im = (n, cls, st) => '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="img/jp/' + n + '" alt="" decoding="async"' + (st ? ' style="' + st + '"' : '') + '>';
  const gift = '<div class="ly" data-k="gift">' + im('final_bg.jpg') + [1, 2, 3].map(i => im('card' + i + '.png', 'gc')).join('')
    + im('inicial.jpg', 'g-i0') + '<div class="dots">' + JP.dots.map(x => '<i style="left:' + (x * JP.K - 4.8) + 'px"></i>').join('') + '</div></div>';
  let layers = gift;
  if(kind === 'jp-journey'){
    const q = n => '<div class="ly" data-k="' + n + '">' + im(n + '.jpg') + im(n + 'on.jpg', 'on', 'opacity:0') + '</div>';
    layers = '<div class="ly" data-k="home">' + im('home.jpg') + '</div>' + gift + '<div class="ly" data-k="start">' + im('start.jpg') + '</div>'
      + q('s1') + q('s2') + q('s3') + '<div class="ly" data-k="perfil">' + im('perfil.jpg') + '</div>';
  }
  return '<div class="shot jpshot" data-kind="' + kind + '" role="img" aria-label="' + alt + ' (animação)"><img class="mbbg" src="img/jp/bg.jpg" alt="" decoding="async">'
    + '<div class="jpphone"><div class="fr"><div class="scr">' + layers + '<i class="tap"></i></div></div></div></div>';
}
function jpStart(root){
  root.querySelectorAll('.jpshot').forEach(el => {
    const lys = {}; el.querySelectorAll('.ly').forEach(l => { lys[l.dataset.k] = l; });
    const g = lys.gift;
    JP.live.push({ el, kind:el.dataset.kind, fr:el.querySelector('.fr'), phone:el.querySelector('.jpphone'), tap:el.querySelector('.tap'), lys,
      cards:[...g.querySelectorAll('.gc')], i0:g.querySelector('.g-i0'), dots:g.querySelector('.dots'), dotEls:[...g.querySelectorAll('.dots i')],
      on:{ s1:lys.s1 && lys.s1.querySelector('.on'), s2:lys.s2 && lys.s2.querySelector('.on'), s3:lys.s3 && lys.s3.querySelector('.on') },
      perfilImg:lys.perfil && lys.perfil.querySelector('img'), t:0, vis:false });
  });
  if(!JP.live.length) return;
  JP.ro = new ResizeObserver(jpLayout); JP.live.forEach(l => JP.ro.observe(l.el));
  JP.io = new IntersectionObserver(es => { es.forEach(e => { const l = JP.live.find(q => q.el === e.target); if(l) l.vis = e.isIntersecting; }); jpKick(); }, { root:mCard, rootMargin:'60px' });
  JP.live.forEach(l => JP.io.observe(l.el));
  jpLayout(); JP.live.forEach(l => jpDraw(l, 0));
}
function jpStop(){
  cancelAnimationFrame(JP.raf); JP.raf = 0;
  if(JP.ro) JP.ro.disconnect(); if(JP.io) JP.io.disconnect();
  JP.ro = JP.io = null; JP.live = [];
}
function jpLayout(){ JP.live.forEach(l => { l.fr.style.transform = 'scale(' + (l.phone.clientWidth / 415.8) + ')'; }); }
function jpKick(){ if(!JP.raf && JP.live.some(l => l.vis)){ JP.last = performance.now(); JP.raf = requestAnimationFrame(jpFrame); } }
function jpFrame(now){
  JP.raf = 0;
  if(!JP.live.some(l => l.vis)) return;
  const dt = Math.min(.1, (now - JP.last) / 1000); JP.last = now;
  JP.live.forEach(l => { if(l.vis){ l.t += dt; jpDraw(l, l.t); } });
  JP.raf = requestAnimationFrame(jpFrame);
}
const jpBack = t => { const c = 1.3, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };   /* ease-out com leve passada */
/* presentes: tl = tempo local, tap = momento do toque em "Conferir presentes", sx = rolagem do carrossel */
function jpGift(l, tl, tap, sx){
  const o = tl - tap;
  l.i0.style.opacity = o < .12 ? 1 : Math.max(0, 1 - (o - .12) / .3).toFixed(3);
  l.cards.forEach((c, i) => {
    const a = JP.init[i], b = JP.fin[i];
    const p = Math.min(1, Math.max(0, (o - .15 - i * .08) / .95)), e = p <= 0 ? 0 : jpBack(p);
    const cx = (a[0] + (b[0] - sx - a[0]) * e) * JP.K, cy = (a[1] + (b[1] - a[1]) * e) * JP.K;
    const r = a[2] * (1 - Math.min(1, e)), s = a[3] + (1 - a[3]) * e;
    c.style.transform = 'translate3d(' + (cx - JP.cardW / 2).toFixed(2) + 'px,' + (cy - JP.cardH / 2).toFixed(2) + 'px,0) rotate(' + r.toFixed(2) + 'deg) scale(' + s.toFixed(4) + ')';
    c.style.zIndex = 3 - i;
  });
  l.dots.style.opacity = Math.min(1, Math.max(0, (o - .9) / .3)).toFixed(3);
  const f = sx <= 319 ? sx / 319 : 1 + (sx - 319) / 296;   /* posição contínua 0..2 do ponto ativo */
  l.dotEls.forEach((d, i) => { d.style.background = Math.abs(f - i) < .5 ? '#f14e13' : '#84848c'; });
}
function jpTap(l, list, t){
  let on = null;
  for(const q of list){ if(t >= q[0] - .05 && t < q[0] + .5){ on = q; break; } }
  if(!on){ l.tap.style.opacity = 0; return; }
  const p = (t - on[0] + .05) / .55;
  l.tap.style.transform = 'translate3d(' + on[1] + 'px,' + on[2] + 'px,0) scale(' + (.6 + .5 * Math.min(1, p * 2.2)).toFixed(3) + ')';
  l.tap.style.opacity = (p < .25 ? p / .25 : Math.max(0, 1 - (p - .25) / .75)).toFixed(3);
}
function jpDraw(l, T){
  if(l.kind === 'jp-gifts'){
    /* abre uma vez; depois o carrossel vai e volta: 0 → 1 → 2 → 1 → 0, cada parada ~1,8 s */
    const tap = 1.3, loop0 = 3.8, hold = 1.8, mv = .7, seq = [0, 1, 2, 1];
    let sx = 0, swipe = null;
    if(T > loop0){
      const u = (T - loop0) % ((hold + mv) * 4), n = Math.floor(u / (hold + mv)), ph = u - n * (hold + mv);
      const a = JP.scroll[seq[n]], b = JP.scroll[seq[(n + 1) % 4]];
      const q = ph < hold ? 0 : mbEase.io((ph - hold) / mv);
      sx = a + (b - a) * q;
      if(ph > hold - .15) swipe = { p:Math.min(1, (ph - hold + .15) / (mv + .15)), dir:b > a ? 1 : -1 };
    }
    jpGift(l, T, tap, sx);
    if(swipe){
      const x0 = swipe.dir > 0 ? 300 : 80, x1 = swipe.dir > 0 ? 80 : 300, e = mbEase.io(swipe.p);
      l.tap.style.transform = 'translate3d(' + (x0 + (x1 - x0) * e).toFixed(1) + 'px,430px,0) scale(.9)';
      l.tap.style.opacity = (swipe.p < .15 ? swipe.p / .15 : swipe.p > .85 ? (1 - swipe.p) / .15 : 1).toFixed(3);
    } else jpTap(l, [[tap, 187.5, 658]], T);
    return;
  }
  const J = JP_J, t = T % J.L;
  /* qual cena está na frente e se há um "push" em andamento */
  let cur = 0; J.scenes.forEach((s, i) => { if(t >= s[1]) cur = i; });
  const push = Math.min(1, (t - J.scenes[cur][1]) / .5), e = cur === 0 ? 1 : mbEase.io(Math.max(0, push));
  J.scenes.forEach((s, i) => {
    const ly = l.lys[s[0]];
    if(i === cur){ ly.style.visibility = 'visible'; ly.style.transform = 'translate3d(' + ((1 - e) * 375).toFixed(1) + 'px,0,0)'; ly.style.zIndex = 2; ly.style.boxShadow = e < 1 ? '-12px 0 30px rgba(0,0,0,.12)' : 'none'; }
    else if(i === cur - 1 && e < 1){ ly.style.visibility = 'visible'; ly.style.transform = 'translate3d(' + (-110 * e).toFixed(1) + 'px,0,0)'; ly.style.zIndex = 1; ly.style.boxShadow = 'none'; }
    else ly.style.visibility = 'hidden';
  });
  /* volta para a Home no fim do loop */
  if(t >= J.back){ const h = l.lys.home; h.style.visibility = 'visible'; h.style.transform = 'none'; h.style.zIndex = 4; h.style.opacity = Math.min(1, (t - J.back) / .6).toFixed(3); }
  else l.lys.home.style.opacity = 1;
  jpGift(l, t, J.giftTap, 0);
  ['s1', 's2', 's3'].forEach(k => { l.on[k].style.opacity = t >= J.on[k] ? Math.min(1, (t - J.on[k]) / .12).toFixed(3) : 0; });
  const ps = J.perfilScroll, y = t < ps[0] ? 0 : ps[2] * mbEase.io(Math.min(1, (t - ps[0]) / (ps[1] - ps[0])));
  l.perfilImg.style.transform = 'translate3d(0,' + (-y).toFixed(1) + 'px,0)';
  jpTap(l, J.taps, t);
}
function shotHTML(sh, alt){
  const src = typeof sh === 'string' ? sh : sh.src;
  if(typeof sh === 'object' && sh.anim && !reduceMotion) return (sh.anim.startsWith('jp') ? jpShotHTML : mbShotHTML)(sh.anim, sh.bg || src, alt);
  return '<img class="shot" src="' + esc(src) + '" alt="' + alt + '" loading="lazy" decoding="async">';
}
function csHTML(c, p){
  let n = 0, out = '<p class="cs-lead">' + esc(c.lead || '') + '</p>';
  if(c.facts) out += '<dl class="cs-facts">' + c.facts.map(f => '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') + '</dl>';
  c.body.forEach(b => {
    if(b.shot){
      n++;
      out += '<figure class="cs-fig shots list">' + shotHTML(b.shot, esc(p.title) + ' — image ' + n) + (b.cap ? '<figcaption>' + esc(b.cap) + '</figcaption>' : '') + '</figure>';
      return;
    }
    out += '<section class="cs-sec"><div><span class="cs-k">' + esc(b.k) + '</span><h4>' + esc(b.h) + '</h4></div><div class="cs-txt">'
      + (b.text || []).map(t => '<p>' + esc(t) + '</p>').join('')
      + (b.sub ? '<p class="cs-sub">' + esc(b.sub) + '</p>' : '')
      + (b.cards ? '<ul class="cs-cards">' + b.cards.map(x => '<li><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>').join('') + '</ul>' : '')
      + (b.rows ? '<ul class="cs-rows"' + (b.sub ? '' : ' style="margin-top:24px"') + '>' + b.rows.map(x => '<li><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>').join('') + '</ul>' : '')
      + (b.note ? '<div class="cs-note"><small>' + esc(b.note[0]) + '</small><p>' + esc(b.note[1]) + '</p></div>' : '')
      + '</div></section>';
  });
  return out;
}
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const modal = document.getElementById('modal'), mCard = modal.querySelector('.card .sc');
const mPrev = document.getElementById('m-prev'), mNext = document.getElementById('m-next');
let modalId = null, modalReturn = null;
game.modal = false;
function fillModal(id){
  const p = PROJECTS.find(q => q.id === id), c = CONTENT[id] || {};
  modalId = id;
  document.getElementById('m-img').src = thumbs[id] || '';
  document.getElementById('m-meta').textContent = c.meta || [p.company, c.year].filter(Boolean).join(' · ');
  document.getElementById('m-title').textContent = p.title;
  document.getElementById('m-sum').innerHTML = (c.summary || []).map(t => '<p>' + esc(t) + '</p>').join('');
  const caseBody = document.getElementById('m-body'), hasBody = !!c.body;
  modal.querySelector('.grid').hidden = hasBody; caseBody.hidden = !hasBody;
  caseBody.innerHTML = hasBody ? csHTML(c, p) : '';
  document.getElementById('m-facts').innerHTML = [['Role', c.role], ['Team', c.team], ['Company', p.company]].filter(f => f[1]).map(f => '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('');
  const hasShots = !hasBody && !!(c.shots && c.shots.length);
  document.getElementById('m-shots').classList.toggle('list', hasShots);
  const shots = hasShots ? c.shots.map((sh, i) => {
      const src = typeof sh === 'string' ? sh : sh.src, alt = esc(p.title) + ' — tela ' + (i + 1);
      if(typeof sh === 'object' && sh.anim && !reduceMotion) return (sh.anim.startsWith('jp') ? jpShotHTML : mbShotHTML)(sh.anim, sh.bg || src, alt);
      return '<img class="shot" src="' + esc(src) + '" alt="' + alt + '" loading="lazy" decoding="async">';
    }).join('')
    : '';
  mbStop();
  document.getElementById('m-shots').innerHTML = shots;
  mbStart(hasBody ? caseBody : document.getElementById('m-shots'));
  const k = collected.indexOf(id);
  mPrev.hidden = k <= 0; mNext.hidden = k < 0 || k >= collected.length - 1;
  mCard.scrollTop = 0;
}
function openModal(id){
  fillModal(id);
  if(!game.modal){ modalReturn = document.activeElement; }
  game.modal = true; joy.drag = false;
  tipEl.classList.remove('on');
  modal.hidden = false;
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(() => { modal.classList.add('on'); modal.querySelector('.x').focus({ preventScroll:true }); });
}
function closeModal(){
  if(!game.modal) return;
  game.modal = false; modal.classList.remove('on'); mbStop();
  document.documentElement.style.overflow = '';
  setTimeout(() => { if(!game.modal) modal.hidden = true; }, reduceMotion ? 0 : 260);
  if(modalReturn && modalReturn.focus) modalReturn.focus({ preventScroll:true });
}
modal.querySelector('.x').addEventListener('click', closeModal);
modal.addEventListener('click', ev => { if(ev.target === modal) closeModal(); });
mPrev.addEventListener('click', () => fillModal(collected[collected.indexOf(modalId) - 1]));
mNext.addEventListener('click', () => fillModal(collected[collected.indexOf(modalId) + 1]));
/* o modal não deixa os cliques chegarem à máquina por trás */
['pointerdown', 'pointermove', 'click', 'wheel', 'touchstart'].forEach(t => modal.addEventListener(t, ev => ev.stopPropagation(), { passive:true }));
modal.addEventListener('keydown', ev => {
  ev.stopPropagation();
  if(ev.key === 'Escape'){ closeModal(); return; }
  if(ev.key === 'Tab'){
    const f = [...modal.querySelectorAll('button:not([hidden])')];
    const a = f[0], z = f[f.length - 1];
    if(ev.shiftKey && document.activeElement === a){ ev.preventDefault(); z.focus(); }
    else if(!ev.shiftKey && document.activeElement === z){ ev.preventDefault(); a.focus(); }
  }
});
window.addEventListener('claw:open', ev => openModal(ev.detail.project.id));
window.addEventListener('claw:prize', ev => setTimeout(() => openModal(ev.detail.project.id), reduceMotion ? 50 : 950));

/* ---------- a foto vira a moeda ----------
   No hero, a moeda ocupa o lugar da foto ao lado do nome, girando. Rolando a página, ela
   viaja até ficar estacionada ao lado da fenda do moedeiro (rolando de volta, ela volta).
   Depois de usada, uma nova moeda surge quando o crédito acaba. */
const coinSpot = document.getElementById('coin-spot');
/* a moeda entra por último, girando rápido e desacelerando */
let INTRO_COIN = reduceMotion ? 0 : Infinity;
const coinTrip = { t:0, rect:null, spawn:reduceMotion ? 0 : 1e12, wasCredit:false };
/* começa a entrada quando a cena já desenhou o primeiro quadro e as fontes carregaram */
function startIntro(){
  const d = document.documentElement;
  if(reduceMotion || d.classList.contains('go')) { INTRO_COIN = coinTrip.spawn = performance.now(); d.classList.remove('pre'); return; }
  d.classList.remove('pre'); void d.offsetWidth; d.classList.add('go');
  INTRO_COIN = coinTrip.spawn = performance.now() + 1750;
}
const _cw = new THREE.Vector3(), _cp = new THREE.Vector3(), _cd = new THREE.Vector3(), _cr = new THREE.Vector3();
function spotRect(){ coinTrip.rect = coinSpot.getBoundingClientRect(); }
addEventListener('resize', spotRect);
if(document.fonts && document.fonts.ready) document.fonts.ready.then(spotRect);
function screenToWorld(px, py, dist, out){
  ndc.set(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return out.copy(ray.ray.origin).addScaledVector(ray.ray.direction, dist);
}
function placeCoin(now){
  const g = coinObj.g, dt = Math.min(0.05, (now - (placeCoin.last || now)) / 1000); placeCoin.last = now;
  if(!reduceMotion && !game.inserting) coinObj.spin.rotation.y += dt * (2.4 + (now > INTRO_COIN ? 16 * Math.max(0, 1 - (now - INTRO_COIN) / 1400) : 0));
  /* nova moeda quando o crédito acaba (ou ao abrir a página) */
  if(game.credits === 0 && coinTrip.wasCredit) coinTrip.spawn = now;
  coinTrip.wasCredit = game.credits > 0;
  const shM = controls.coinShadow.material;
  if(game.inserting){ shM.opacity = Math.max(0, shM.opacity - dt * 3); return; }
  g.visible = game.credits === 0 && !game.busy;
  if(!g.visible){ shM.opacity = 0; return; }
  if(!coinTrip.rect) spotRect();
  const t = view.scrollMax > 0 ? Math.min(1, Math.max(0, (window.scrollY || 0) / view.scrollMax)) : 1;
  coinTrip.t = t;
  const e = t * t * (3 - 2 * t);
  /* início: centro da foto, no tamanho da foto */
  const r = coinTrip.rect, sx0 = r.left + r.width / 2, sy0 = r.top + r.height / 2, d0 = r.height;
  /* fim: ao lado da fenda, um pouco acima do tampo do console.
     O destino em tela é calculado com a página no fim da rolagem (posição final fixa),
     assim o trajeto é um arco contínuo, sem perseguir a fenda enquanto a câmera desce. */
  const parkWorld = () => {
    slotPose(); controls.slotHit.getWorldQuaternion(_sq);
    return _cw.copy(_slot).add(new THREE.Vector3(0, COIN_PARK.up, 0).applyQuaternion(_sq)).addScaledVector(_n, COIN_PARK.lift);
  };
  placeCamera(1); camera.updateMatrixWorld(); machine.updateMatrixWorld(true);
  parkWorld(); _cp.copy(_cw).project(camera);
  const sx1 = (_cp.x + 1) / 2 * innerWidth, sy1 = (1 - _cp.y) / 2 * innerHeight;
  placeCamera(); camera.updateMatrixWorld(); machine.updateMatrixWorld(true);
  parkWorld();
  const L1 = _cw.distanceTo(camera.position);
  const L0 = Math.min(1.2, L1 * 0.5);
  /* arco suave (Bézier quadrática): desce primeiro e abre para o lado no fim */
  const cx = sx0 + (sx1 - sx0) * 0.12, cy = sy0 + (sy1 - sy0) * 0.75, u = 1 - e;
  const sx = u*u*sx0 + 2*u*e*cx + e*e*sx1;
  const sy = u*u*sy0 + 2*u*e*cy + e*e*sy1;
  const L = L0 + (L1 - L0) * e;
  screenToWorld(sx, sy, L, g.position);
  /* escala: no começo, o tamanho em px da foto; no fim, o tamanho real ao lado da fenda */
  const wpp = 2 * L * Math.tan(camera.fov * PI / 360) / innerHeight;
  const sStart = (d0 / 2 * wpp) / COIN_R;
  let sc = sStart + (1 - sStart) * e;
  const pop = Math.min(1, (now - coinTrip.spawn) / 450);
  /* surge com um 'pop' quando uma nova moeda aparece */
  const popS = coinTrip.spawn ? 1 - Math.pow(1 - pop, 3) + Math.sin(pop * PI) * 0.12 : 1;
  g.scale.setScalar(sc * Math.max(0.001, popS));
  /* a sombra aparece quando a moeda chega perto do tampo */
  const near = Math.min(1, Math.max(0, (t - 0.82) / 0.18));
  shM.opacity = 0.42 * near * near * (3 - 2 * near) * Math.min(1, Math.max(0, popS));
  controls.coinShadow.scale.x = 0.75 + 0.25 * Math.abs(Math.cos(coinObj.spin.rotation.y));
  /* de frente para a câmera no hero; no fim, alinhada ao tampo inclinado */
  g.quaternion.copy(camera.quaternion).slerp(_sq, e * 0.6);
}

/* ---------- loop ---------- */
function frame(now){
  if(!frame.started){ frame.started = true; requestAnimationFrame(() => (document.fonts ? document.fonts.ready : Promise.resolve()).then(startIntro)); }
  const ts = now / 1000;
  if(!reduceMotion) claw.sway = Math.sin(ts * 1.1) * 0.02;
  /* recuo de câmera ao entrar a ficha (~1 s) */
  const playTarget = game.credits > 0 ? 1 : 0;
  const fdt = Math.min(0.25, (now - (frame.last || now)) / 1000); frame.last = now;
  view.play += Math.sign(playTarget - view.play) * Math.min(Math.abs(playTarget - view.play), reduceMotion ? 1 : fdt / 1.0);
  updateJoy(now);
  poseClaw();
  updateTip();
  /* dica de uso: aparece no começo da primeira partida, some ao descer o gancho */
  hintEl.classList.toggle('on', game.credits > 0 && view.play > 0.95 && !game.busy && !game.modal && !aim.used);
  { const t = view.scrollMax > 0 ? (window.scrollY || 0) / view.scrollMax : 1;
    prizesEl.classList.toggle('on', collected.length > 0 && t > 0.85);
    topNav.classList.toggle('off', t > 0.55); }
  /* brilho da fenda: entra no hover enquanto não há crédito */
  /* com a moeda estacionada, a fenda pulsa de leve; no hover acende mais */
  const want = (game.credits === 0 && !game.inserting && coinTrip.t > 0.85) ? (game.hoverPill ? 1 : 0.55) : 0;
  game.glow += (want - game.glow) * 0.18;
  controls.slotGlow.material.opacity = game.glow * (0.75 + (reduceMotion ? 0 : 0.25 * Math.sin(ts * 5)));
  /* led: vermelho pulsa devagar sem crédito, verde fica firme */
  controls.ledGlow.material.opacity = game.credits ? 0.6 : 0.35 + (reduceMotion ? 0.1 : 0.2 * (0.5 + 0.5 * Math.sin(ts * 2.4)));
  updatePanel(now);
  placeCamera();
  placeCoin(now);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
addEventListener('resize', layout);
layout();
requestAnimationFrame(frame);

/* estado exposto para a etapa de interações */
window.__claw = { PROJECTS, CHUTE, claw, controls, projects, machine, inside, F, chamber, view, game, camera, coinObj, joy };
}
