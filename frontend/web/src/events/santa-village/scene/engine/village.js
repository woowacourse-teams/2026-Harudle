/* eslint-disable */
// 산타마을 3D 장면. 프로토타입 scene.js(Harudle/prototypes/santa-village-final)를 옮긴 파일이다.
// 조각 그림과 마을 풍경은 프로토타입 그대로 두고, 화면 조작과 저장은 createVillageWorld의 API로 바꿨다.
// 타입은 village.d.ts에 있다. harness.js와 lib/는 papercraft 0.7.0 그대로다(MIT, lib/PAPERCRAFT-LICENSE).
// 종이 명세 (스킬 3절)
// BRIEF    눈 덮인 산타마을, 크리스마스 저녁, 따뜻하게 불 켜진 창. 사용자가 조각을 직접 놓는다.
// SUBJECT  통나무집과 산타 작업장, 트리, 눈사람, 루돌프. 먼저 눈에 들어오는 것은 불 켜진 창과 큰 트리.
// STOCK    차가운 흰 카드지(#eef1f6), 섬유는 옅게.
// PALETTE  눈 #e4eaf3 / #cfd8e6, 길 #f7f9fd, 통나무 #a5673f, 빨강 #c0392f, 전나무 #2f5d4a / #1f4638,
//          금색 #e8b84a, 크림 #f4ead6, 창 #ffc45a, 먹 #3a2418, 그림자 #6c84b0, 먼 안개 #aab4c8
// LIGHT    낮: 따뜻한 흰 키(#fbf0e0) + 푸른 필(#a4bbe0), 그림자 #6c84b0. 저녁: 낮은 주황 키 + 보랏빛 필, 창과 등불.
// LENS     화각 기본, 내려다보는 각 47도, 거리 66, 선명한 띠 약 40 %, 최대 흐림 18px.
// FORMAT   브라우저 창 크기 그대로(16:9 기준으로 짠 화면).
// GROUND   눈밭. 밟아 다져진 구불구불한 길 하나, 썰매 자국, 발자국, 눈 그늘.
// LAYOUT   길을 따라 집이 서고, 가운데가 꾸미는 자리. 둘레는 전나무 숲과 눈 더미로 채운다.
// MOTION   경첩 회전만. 놓으면 일어서고, 지우면 눕는다. 나무와 등은 바람에 조금 흔들린다.
// LIFE     내리는 눈, 굴뚝 연기.
// TYPES    집: 박스 접기 / 트리, 전나무, 가로등, 표지판: 십자 끼움 / 눈사람, 산타, 루돌프, 썰매, 선물, 울타리: 카드 /
//          눈 더미: V 접기
// SOUND    하네스 기본 종이 소리.
// BANNED   하늘과 지평선, 광택, 회색 그림자, 흰 스티커 테두리.
import * as THREE from 'three';
import * as P2 from './lib/paperkit-2d.js';
import { boxFold, makeCard, prismFold, crossCard } from './lib/paperkit-3d.js';
import { createLife } from './lib/paper-life.js';
import { createHarness, MOODS } from './harness.js';

const C = {
  snow: '#e4eaf3', snowShade: '#cfd8e6', snowBlue: '#b9c6dc', lane: '#f7f9fd', white: '#f4f6fb', warmWhite: '#fbf6ea',
  log: '#a5673f', logDark: '#7a4a2e', plaster: '#ead9bd', red: '#c0392f', redDeep: '#8f2a26',
  fir: '#2f5d4a', firDark: '#1f4638', firLight: '#3c7359', gold: '#e8b84a', cream: '#f4ead6', window: '#ffc45a',
  ink: '#3a2418', navy: '#2f3a5c', blue: '#3f6ea5', deer: '#a8703f', skin: '#f1d2b0', brick: '#a8553c',
};
const EVE = { key: '#ffb690', ki: 2.7, dir: [-0.85, 0.5, 0.5], fill: '#8090d2', fi: 1.25, sky: '#a2acde', skyG: '#5a648e', si: 0.95, leak: '#4c5ca0', glow: 1.25, lamp: 5,
  post: { exposure: 0.98, tint: [1.0, 0.98, 1.03], saturation: 1.0, haze: '#8f9ccc', hazeStart: 26, hazeEnd: 85, hazeAmount: 0.35, vignette: 0.12, vignetteColor: '#141a3c', shadowTint: '#1c2450' } };
// 밤: 달빛은 푸르고 약하게, 먼 곳은 짙은 남색 안개에 잠기게 하고, 창문과 가로등 불빛을 저녁보다 세게 켠다
const NIGHT = { key: '#b4c6ff', ki: 1.3, dir: [-0.85, 0.5, 0.5], fill: '#5670bc', fi: 0.78, sky: '#34468f', skyG: '#191b30', si: 0.7, leak: '#1c2866', glow: 1.7, lamp: 7,
  post: { exposure: 0.95, tint: [0.97, 0.98, 1.05], saturation: 1.05, haze: '#0c1638', hazeStart: 22, hazeEnd: 72, hazeAmount: 0.8, vignette: 0.22, vignetteColor: '#060818', shadowTint: '#0f1740' } };
// 하네스는 페이지에 하나만 산다(window.__papercraft). 조각을 짓는 함수가 지금 마을의 하네스를 쓰도록 여기에 둔다.
let H = null;
const D = P2.draw2;
const AREA = { x0: -36, x1: 36, z0: -40, z1: 16 };   // 조각을 놓을 수 있는 자리
const pathX = (z) => 1.5 + z * 0.35 + Math.sin(z * 0.14 + 0.6) * 3.2 + Math.sin(z * 0.23 + 2) * 2.2;
const pathDist = (x, z) => { let d = 1e9; for (let s = -5; s <= 5; s += 0.25) d = Math.min(d, Math.hypot(x - pathX(z + s), s)); return d; };

// ---- 조각 그리기 도구 --------------------------------------------------------------------------------------------
// 가지 한 단: 아래쪽 가장자리가 물결치는 삼각형
const tier = (g, yb, hw, top, n = 5) => {
  const sw = (2 * hw) / n, dep = sw * 0.28;
  g.beginPath(); g.moveTo(-hw, yb + dep);
  for (let i = 0; i < n; i++) { const x0 = -hw + i * sw; g.quadraticCurveTo(x0 + sw / 2, yb - dep, x0 + sw, yb + dep); }
  g.lineTo(0, top); g.closePath(); g.fill();
};
// 가지 위에 얹힌 눈
const snowCap = (g, yb, hw, top, f = 0.55, n = 3) => {
  const y = top - (top - yb) * f, w = hw * f * 0.96, sw = (2 * w) / n;
  g.beginPath(); g.moveTo(0, top); g.lineTo(w, y);
  for (let i = 0; i < n; i++) { const x0 = w - i * sw; g.quadraticCurveTo(x0 - sw / 2, y - sw * 0.3, x0 - sw, y); }
  g.closePath(); g.fill();
};
const starPts = (cx, cy, R, r) => Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r : R; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; });
const withGlow = ([pts, paint], glow) => [pts, (P) => { paint(P); P.glow(glow); }];

const nstar = (cx, cy, R, r, n) => Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r : R; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; });
// 각 조각은 o(부분별 선택)를 받아 그린다. 선택 항목은 아래 KINDS의 parts에 적혀 있다.
const DRAWN = {
  tree: (o) => withGlow(P2.drawnPiece((g, ink) => {
    const T = [[1.0, 2.8, 4.7], [3.0, 2.25, 6.4], [4.8, 1.7, 7.9], [6.4, 1.2, 9.1]];
    g.fillStyle = ink(C.logDark); D.rect(g, -0.45, 0, 0.9, 1.3);
    T.forEach(([yb, hw, top], i) => { g.fillStyle = ink(i % 2 ? C.firLight : C.fir); tier(g, yb, hw, top); if (o.snow) { g.fillStyle = ink(C.white); snowCap(g, yb, hw, top, 0.34); } });
    if (o.garland) { g.fillStyle = ink('#f3e2a8', 'print');           // 금줄: 구슬을 늘어뜨린 줄
      for (const [y, hw] of [[2.5, 2.0], [4.4, 1.5], [6.1, 1.0]]) for (let i = 0; i <= 8; i++) { const t = i / 8 - 0.5; D.ell(g, t * 2 * hw, y - 0.5 + t * t * 2, 0.09, 0.09); } }
    const balls = [[-1.7, 1.7], [0.2, 1.45], [1.8, 1.75], [-1.1, 3.6], [1.0, 3.5], [-0.6, 5.35], [0.8, 5.45], [0, 6.95]];
    balls.forEach(([x, y], i) => { g.fillStyle = ink([o.main, C.gold, C.cream][i % 3]); D.ell(g, x, y, 0.24, 0.24); });
    if (o.top === 'star') { g.fillStyle = ink(C.gold); D.poly(g, starPts(0, 9.3, 0.78, 0.34)); }
    else if (o.top === 'flake') { g.fillStyle = ink(C.white); D.poly(g, nstar(0, 9.3, 0.8, 0.36, 6)); g.fillStyle = ink('#9fc4e8', 'print'); D.ell(g, 0, 9.3, 0.18, 0.18); }
    else { g.fillStyle = ink('#e0453c'); D.ell(g, -0.3, 9.5, 0.38, 0.36); D.ell(g, 0.3, 9.5, 0.38, 0.36); D.poly(g, [[-0.66, 9.38], [0.66, 9.38], [0, 8.6]]); }
  }, { w: 6.2, h: 10.2, name: 'tree' }), (g) => { g.globalAlpha = 0.9; if (o.top === 'star') D.poly(g, starPts(0, 9.3, 0.6, 0.28)); for (const [x, y] of [[0.2, 1.45], [1.0, 3.5], [-0.6, 5.35]]) D.ell(g, x, y, 0.2, 0.2); }),

  fir: (o) => P2.drawnPiece((g, ink) => {
    const [a, b] = o.shade === 'light' ? [C.firLight, C.fir] : [C.firDark, C.fir], f = { much: 0.55, little: 0.3, none: 0 }[o.snow];
    g.fillStyle = ink(C.logDark); D.rect(g, -0.32, 0, 0.64, 1.0);
    [[0.8, 2.2, 3.7], [2.4, 1.8, 5.1], [3.9, 1.35, 6.4], [5.2, 0.95, 7.7]].forEach(([yb, hw, top], i) => {
      g.fillStyle = ink(i % 2 ? b : a); tier(g, yb, hw, top, 4); if (f) { g.fillStyle = ink(C.white); snowCap(g, yb, hw, top, f); } });
  }, { w: 4.8, h: 7.9, name: 'fir' }),

  snowman: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.logDark); D.poly(g, [[-0.6, 2.0], [-1.5, 2.75], [-1.38, 2.92], [-0.5, 2.25]]); D.poly(g, [[0.6, 2.0], [1.5, 2.75], [1.38, 2.92], [0.5, 2.25]]);
    g.fillStyle = ink(C.warmWhite); D.rect(g, -0.75, 0, 1.5, 0.6, 0.1); D.ell(g, 0, 0.98, 1.08, 0.98);
    g.fillStyle = ink('#fffaf0'); D.ell(g, 0, 2.2, 0.8, 0.74);
    g.fillStyle = ink(C.warmWhite); D.ell(g, 0, 3.15, 0.58, 0.55);
    g.fillStyle = ink(o.main); D.rect(g, 0.22, 2.0, 0.32, 0.78, 0.08); D.rect(g, -0.62, 2.68, 1.24, 0.28, 0.12);
    if (o.hat === 'top') { g.fillStyle = ink(C.navy); D.rect(g, -0.66, 3.5, 1.32, 0.16, 0.05); D.rect(g, -0.42, 3.58, 0.84, 0.6, 0.06); g.fillStyle = ink(o.main, 'print'); D.rect(g, -0.42, 3.66, 0.84, 0.13); }
    else if (o.hat === 'beanie') { g.fillStyle = ink(o.main); D.ell(g, 0, 3.52, 0.57, 0.46); g.fillStyle = ink(C.cream); D.rect(g, -0.62, 3.4, 1.24, 0.22, 0.09); D.ell(g, 0, 4.0, 0.17, 0.17); }
    g.fillStyle = ink('#e8853a'); D.poly(g, [[0, 3.22], [0.58, 3.1], [0, 3.0]]);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.2, 3.3, 0.06, 0.07);
    if (o.face === 'wink') D.rect(g, 0.12, 3.28, 0.17, 0.045, 0.02); else D.ell(g, 0.2, 3.3, 0.06, 0.07);
    if (o.face !== 'dot') for (let i = 0; i < 5; i++) { const t = i / 4 - 0.5; D.ell(g, t * 0.5, 2.9 + t * t * 0.42, 0.035, 0.035); }
    for (const y of [1.2, 1.7, 2.2]) D.ell(g, 0, y, 0.08, 0.08);
  }, { w: 3.3, h: 4.3, name: 'snowman' }),

  lamp: (o) => withGlow(P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.cream); D.rect(g, -0.16, 0, 0.32, 3.7); D.rect(g, -0.42, 0, 0.84, 0.24, 0.06);
    g.fillStyle = ink(o.main, 'print'); for (let y = 0.5; y < 3.4; y += 0.6) D.poly(g, [[-0.16, y], [0.16, y + 0.18], [0.16, y + 0.42], [-0.16, y + 0.24]]);
    if (o.wreath) { g.fillStyle = ink(C.fir); D.ell(g, 0, 2.75, 0.44, 0.44); g.fillStyle = ink(C.cream, 'print'); D.ell(g, 0, 2.75, 0.17, 0.17); g.fillStyle = ink('#e0453c'); D.ell(g, 0, 2.36, 0.13, 0.13); }
    g.fillStyle = ink(C.window); D.poly(g, [[-0.42, 3.55], [0.42, 3.55], [0.56, 4.45], [-0.56, 4.45]]);
    g.fillStyle = ink(C.navy, 'print'); D.rect(g, -0.04, 3.55, 0.08, 0.9);
    g.fillStyle = ink(C.navy); D.poly(g, [[-0.72, 4.4], [0.72, 4.4], [0, 5.0]]);
    g.fillStyle = ink(C.white); D.ell(g, 0, 4.82, 0.4, 0.17);
  }, { w: 1.7, h: 5.2, name: 'lamp' }), (g) => D.poly(g, [[-0.38, 3.6], [0.38, 3.6], [0.5, 4.4], [-0.5, 4.4]])),

  gifts: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(o.main); D.rect(g, -1.55, 0, 1.55, 1.3); g.fillStyle = ink(o.ribbon); D.rect(g, -0.95, 0, 0.3, 1.3);
    g.fillStyle = ink(o.main === '#2f6d4f' ? C.blue : C.fir); D.rect(g, -0.05, 0, 1.57, 1.0); g.fillStyle = ink(C.cream); D.rect(g, 0.68, 0, 0.28, 1.0);
    if (o.count === 3) { g.fillStyle = ink(o.main === '#3f6ea5' ? '#7a5aa8' : C.blue); D.rect(g, -0.75, 1.25, 1.25, 0.95); g.fillStyle = ink(o.ribbon); D.rect(g, -0.75, 1.6, 1.25, 0.24); D.ell(g, -0.32, 2.3, 0.24, 0.17); D.ell(g, 0.08, 2.3, 0.24, 0.17); }
    else { g.fillStyle = ink(o.ribbon); D.ell(g, -1.0, 1.4, 0.24, 0.17); D.ell(g, -0.6, 1.4, 0.24, 0.17); }
  }, { w: 3.4, h: 2.6, name: 'gifts' }),

  reindeer: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.logDark); for (const x of [-1.1, -0.62, 0.5, 0.98]) D.rect(g, x, 0, 0.28, 1.55);
    D.poly(g, [[1.38, 3.55], [1.05, 4.3], [1.28, 4.34], [1.56, 3.62]]); D.poly(g, [[1.15, 4.0], [0.7, 4.25], [0.78, 4.42], [1.22, 4.2]]);
    D.poly(g, [[1.78, 3.6], [1.95, 4.35], [2.18, 4.3], [1.98, 3.55]]); D.poly(g, [[1.95, 4.0], [2.42, 4.18], [2.38, 4.36], [1.9, 4.2]]);
    g.fillStyle = ink(C.cream); D.ell(g, -1.4, 2.05, 0.24, 0.22);
    g.fillStyle = ink(C.deer); D.ell(g, 0, 1.95, 1.42, 0.78); D.poly(g, [[0.7, 2.0], [1.15, 3.35], [1.78, 3.1], [1.42, 1.7]]);
    g.fillStyle = ink(o.main); D.rect(g, -0.55, 2.25, 1.1, 0.52, 0.1); D.poly(g, [[0.98, 2.75], [1.62, 2.5], [1.7, 2.78], [1.06, 3.02]]);
    g.fillStyle = ink(C.gold, 'print'); D.rect(g, -0.55, 2.25, 1.1, 0.1); if (o.bell) D.ell(g, 1.42, 2.5, 0.13, 0.13);
    g.fillStyle = ink(P2.shade(C.deer, 0.08)); D.ell(g, 1.68, 3.32, 0.64, 0.46); D.poly(g, [[1.25, 3.6], [1.05, 3.95], [1.45, 3.75]]);
    g.fillStyle = ink(o.nose); D.ell(g, 2.24, 3.26, 0.18, 0.18);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, 1.78, 3.44, 0.07, 0.08);
  }, { w: 5.2, h: 4.5, name: 'reindeer' }),

  santa: (o) => P2.drawnPiece((g, ink) => {
    if (o.sack) { g.fillStyle = ink('#9a6a3c'); D.ell(g, -0.95, 1.35, 0.62, 0.8); }
    g.fillStyle = ink(C.navy); D.rect(g, -0.62, 0, 0.54, 0.38, 0.1); D.rect(g, 0.08, 0, 0.54, 0.38, 0.1);
    g.fillStyle = ink(o.main); D.poly(g, [[-0.88, 0.28], [0.88, 0.28], [0.66, 2.35], [-0.66, 2.35]]);
    D.poly(g, [[-0.62, 2.25], [-1.18, 1.35], [-0.92, 1.18], [-0.46, 1.9]]); D.poly(g, [[0.62, 2.25], [1.18, 1.35], [0.92, 1.18], [0.46, 1.9]]);
    g.fillStyle = ink(o.main === '#2f6d4f' ? C.red : C.fir); D.ell(g, -1.08, 1.2, 0.2, 0.2); D.ell(g, 1.08, 1.2, 0.2, 0.2);
    g.fillStyle = ink(C.cream); D.rect(g, -0.92, 0.26, 1.84, 0.3, 0.1);
    g.fillStyle = ink(C.navy, 'print'); D.rect(g, -0.76, 1.15, 1.52, 0.26);
    g.fillStyle = ink(C.gold, 'print'); D.rect(g, -0.18, 1.1, 0.36, 0.36, 0.05);
    g.fillStyle = ink(C.skin); D.ell(g, 0, 2.78, 0.56, 0.53);
    g.fillStyle = ink('#fffaf0'); if (o.beard === 'long') D.ell(g, 0, 2.2, 0.64, 0.74); else D.ell(g, 0, 2.46, 0.6, 0.44);
    g.fillStyle = ink('#e59a86', 'print'); D.ell(g, 0, 2.78, 0.1, 0.09);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.2, 2.92, 0.055, 0.065); D.ell(g, 0.2, 2.92, 0.055, 0.065);
    g.fillStyle = ink(o.main); D.poly(g, [[-0.58, 3.08], [0.58, 3.08], [0.82, 3.78], [0.1, 3.66]]);
    g.fillStyle = ink(C.cream); D.rect(g, -0.66, 2.98, 1.32, 0.26, 0.1); D.ell(g, 0.82, 3.76, 0.21, 0.21);
  }, { w: 3.2, h: 4.1, name: 'santa' }),

  sleigh: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.gold); D.rect(g, -2.2, 0, 4.3, 0.18, 0.08); D.rect(g, -1.45, 0.1, 0.2, 0.62); D.rect(g, 1.0, 0.1, 0.2, 0.62); D.ell(g, 2.1, 0.32, 0.3, 0.3);
    if (o.load !== 'none') { g.fillStyle = ink('#9a6a3c'); D.ell(g, 0.25, 1.45, 0.66, 0.58); }
    if (o.load === 'gifts') { g.fillStyle = ink(C.fir); D.rect(g, -1.1, 1.0, 0.85, 0.85); g.fillStyle = ink(C.gold); D.rect(g, -0.78, 1.0, 0.2, 0.85); }
    g.fillStyle = ink(o.main); D.poly(g, [[-2.05, 0.6], [1.75, 0.6], [2.3, 1.55], [1.5, 1.55], [1.15, 1.12], [-1.25, 1.12], [-1.6, 2.35], [-2.35, 2.35]]);
    g.fillStyle = ink(o.main === '#d9a336' ? C.cream : C.gold, 'print'); D.rect(g, -1.9, 0.72, 3.5, 0.12); for (const x of [-1.2, -0.2, 0.8]) D.poly(g, starPts(x, 0.98, 0.14, 0.06));
  }, { w: 5.2, h: 2.6, name: 'sleigh' }),

  fence: (o) => P2.drawnPiece((g, ink) => {
    const [rail, post] = o.wood === 'light' ? ['#b98a5a', '#d2a878'] : [C.logDark, C.log];
    g.fillStyle = ink(rail); D.rect(g, -2.6, 0.5, 5.2, 0.26); D.rect(g, -2.6, 1.1, 5.2, 0.26);
    g.fillStyle = ink(post); for (const x of [-2.45, -1.3, -0.17, 0.96, 2.1]) D.rect(g, x, 0, 0.36, 1.7, 0.06);
    if (o.snow) { g.fillStyle = ink(C.white); for (const x of [-2.45, -1.3, -0.17, 0.96, 2.1]) D.ell(g, x + 0.18, 1.72, 0.28, 0.15); }
  }, { w: 5.6, h: 2.0, name: 'fence' }),

  // 우체통: 받은 편지를 모아 보는 곳. 빨간 통에 금색 봉투 무늬, 편지가 삐져나온 투입구, 올라간 깃발, 눈 모자
  mailbox: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.logDark); D.rect(g, -0.22, 0, 0.44, 2.3); D.rect(g, -0.75, 0, 1.5, 0.26, 0.08);
    if (o.flag) { g.fillStyle = ink(C.gold); D.rect(g, 1.05, 2.9, 0.14, 1.7); D.poly(g, [[1.19, 4.6], [2.0, 4.3], [1.19, 4.0]]); }
    g.fillStyle = ink(o.main); D.rect(g, -1.3, 2.1, 2.6, 1.7, 0.12); D.ell(g, 0, 3.8, 1.3, 0.95);
    g.fillStyle = ink(P2.shade(o.main, -0.25), 'print'); D.rect(g, -1.3, 2.1, 2.6, 0.22);
    g.fillStyle = ink(C.navy, 'print'); D.rect(g, -0.85, 3.72, 1.7, 0.22, 0.08);
    g.fillStyle = ink('#fffaf0'); D.poly(g, [[-0.6, 3.8], [0.45, 3.8], [0.62, 4.42], [-0.43, 4.5]]);
    g.fillStyle = ink('#c0392f', 'print'); D.ell(g, 0.02, 4.12, 0.12, 0.11);
    g.fillStyle = ink(o.main === '#d9a336' ? C.cream : C.gold); D.rect(g, -0.62, 2.55, 1.24, 0.82, 0.06);
    g.fillStyle = ink(o.main, 'print'); D.poly(g, [[-0.54, 3.3], [0, 2.9], [0.54, 3.3], [0.54, 3.22], [0, 2.8], [-0.54, 3.22]]);
    g.fillStyle = ink(C.white); D.ell(g, 0, 4.72, 1.02, 0.3); D.ell(g, -0.7, 4.52, 0.5, 0.22); D.ell(g, 0.7, 4.52, 0.5, 0.22);
  }, { w: 3.6, h: 5.1, name: 'mailbox' }),

  // 테디베어: 앉아서 편지 한 통을 안고 있다. 목에 리본, 머리에 산타 모자
  teddy: (o) => P2.drawnPiece((g, ink) => {
    const light = P2.shade(o.main, 0.2);
    g.fillStyle = ink(o.main); D.ell(g, -0.78, 3.62, 0.36, 0.36); D.ell(g, 0.78, 3.62, 0.36, 0.36);
    D.ell(g, 0, 1.4, 1.05, 1.08); D.ell(g, -0.8, 0.46, 0.54, 0.46); D.ell(g, 0.8, 0.46, 0.54, 0.46);
    g.fillStyle = ink(light, 'print'); D.ell(g, -0.78, 3.62, 0.18, 0.18); D.ell(g, 0.78, 3.62, 0.18, 0.18); D.ell(g, 0, 1.3, 0.64, 0.7); D.ell(g, -0.8, 0.44, 0.27, 0.24); D.ell(g, 0.8, 0.44, 0.27, 0.24);
    g.fillStyle = ink('#fffaf0'); D.rect(g, -0.5, 0.92, 1.0, 0.66, 0.05);
    g.fillStyle = ink('#d3bf98', 'print'); D.poly(g, [[-0.5, 1.58], [0, 1.2], [0.5, 1.58], [0.5, 1.5], [0, 1.12], [-0.5, 1.5]]);
    g.fillStyle = ink('#c0392f', 'print'); D.ell(g, 0, 1.2, 0.1, 0.09);
    g.fillStyle = ink(o.main); D.ell(g, -0.78, 1.32, 0.34, 0.5); D.ell(g, 0.78, 1.32, 0.34, 0.5);
    D.ell(g, 0, 2.95, 0.98, 0.86);
    g.fillStyle = ink(light, 'print'); D.ell(g, 0, 2.7, 0.44, 0.34);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, 0, 2.84, 0.13, 0.09); D.rect(g, -0.02, 2.6, 0.04, 0.2); D.ell(g, -0.36, 3.12, 0.07, 0.08); D.ell(g, 0.36, 3.12, 0.07, 0.08);
    g.fillStyle = ink(o.ribbon); D.poly(g, [[0, 2.16], [-0.58, 2.44], [-0.58, 1.88]]); D.poly(g, [[0, 2.16], [0.58, 2.44], [0.58, 1.88]]);
    g.fillStyle = ink(P2.shade(o.ribbon, -0.2), 'print'); D.ell(g, 0, 2.16, 0.14, 0.14);
    if (o.hat) { g.fillStyle = ink('#c0392f'); D.poly(g, [[-0.6, 3.62], [0.6, 3.62], [0.86, 4.32], [0.1, 4.22]]);
      g.fillStyle = ink(C.cream); D.rect(g, -0.68, 3.52, 1.36, 0.26, 0.1); D.ell(g, 0.86, 4.3, 0.21, 0.21); }
  }, { w: 3.2, h: 4.7, name: 'teddy' }),

  // ---- 마을에 놓는 소품들: 우물, 진저브레드, 스노우볼, 케이크, 나무 목마, 과자집, 굴뚝 산타, 지팡이 사탕, 코코아 ----
  well: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.logDark); D.rect(g, -1.12, 1.1, 0.24, 2.2); D.rect(g, 0.88, 1.1, 0.24, 2.2);
    g.fillStyle = ink('#d3bf98', 'print'); D.rect(g, -0.03, 1.9, 0.06, 0.95);
    g.fillStyle = ink(C.logDark, 'print'); D.rect(g, -1.0, 2.78, 2.0, 0.13);
    g.fillStyle = ink(C.log); D.poly(g, [[-0.32, 1.95], [0.32, 1.95], [0.24, 1.45], [-0.24, 1.45]]);
    g.fillStyle = ink('#9193a3'); D.rect(g, -1.25, 0, 2.5, 1.3, 0.14);
    g.fillStyle = ink('#777a8c', 'print'); for (const [x, y, w] of [[-1.05, 0.12, 0.6], [-0.3, 0.12, 0.7], [0.55, 0.12, 0.55], [-0.75, 0.56, 0.7], [0.1, 0.56, 0.6], [0.8, 0.56, 0.35], [-1.1, 0.98, 0.5], [-0.45, 0.98, 0.6], [0.3, 0.98, 0.7]]) D.rect(g, x, y, w, 0.3, 0.08);
    g.fillStyle = ink(C.white); D.rect(g, -1.38, 1.2, 2.76, 0.24, 0.12);
    g.fillStyle = ink(o.main); D.poly(g, [[-1.65, 3.15], [1.65, 3.15], [0, 4.25]]);
    g.fillStyle = ink(C.white); D.poly(g, [[-0.8, 3.72], [0.8, 3.72], [0, 4.28]]); D.ell(g, -1.2, 3.2, 0.42, 0.14); D.ell(g, 1.2, 3.2, 0.42, 0.14);
  }, { w: 3.5, h: 4.4, name: 'well' }),

  gingerbread: (o) => P2.drawnPiece((g, ink) => {
    const dough = '#b8743c';
    g.fillStyle = ink(dough); D.ell(g, -0.5, 0.55, 0.44, 0.56); D.ell(g, 0.5, 0.55, 0.44, 0.56); D.ell(g, -1.0, 1.95, 0.52, 0.33); D.ell(g, 1.0, 1.95, 0.52, 0.33);
    D.ell(g, 0, 1.6, 0.86, 0.96); D.ell(g, 0, 3.0, 0.78, 0.72);
    g.fillStyle = ink('#fffaf0', 'print'); D.rect(g, -0.8, 0.3, 0.6, 0.11, 0.05); D.rect(g, 0.2, 0.3, 0.6, 0.11, 0.05); D.rect(g, -1.42, 1.72, 0.11, 0.46, 0.05); D.rect(g, 1.31, 1.72, 0.11, 0.46, 0.05);
    for (let i = 0; i < 7; i++) { const t = i / 6 - 0.5; D.ell(g, t * 0.62, 2.78 + t * t * 0.5, 0.04, 0.04); }
    g.fillStyle = ink('#e59a86', 'print'); D.ell(g, -0.47, 2.92, 0.11, 0.08); D.ell(g, 0.47, 2.92, 0.11, 0.08);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.26, 3.14, 0.07, 0.08); D.ell(g, 0.26, 3.14, 0.07, 0.08);
    g.fillStyle = ink(o.main, 'print'); D.ell(g, 0, 1.75, 0.12, 0.12); D.ell(g, 0, 1.3, 0.12, 0.12);
    g.fillStyle = ink(o.main); D.poly(g, [[0, 2.33], [-0.5, 2.56], [-0.5, 2.1]]); D.poly(g, [[0, 2.33], [0.5, 2.56], [0.5, 2.1]]);
  }, { w: 3.1, h: 3.9, name: 'gingerbread' }),

  globe: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink('#d5e7f4'); D.ell(g, 0, 2.05, 1.4, 1.4);
    g.fillStyle = ink(C.white, 'print'); D.ell(g, 0, 1.2, 1.05, 0.36); for (const [x, y] of [[-0.75, 2.45], [-0.2, 2.95], [0.55, 2.75], [0.95, 2.25], [-0.95, 1.95], [0.1, 2.5]]) D.ell(g, x, y, 0.06, 0.06);
    g.fillStyle = ink(C.fir, 'print'); D.poly(g, [[0.45, 1.3], [1.0, 1.3], [0.72, 2.15]]);
    g.fillStyle = ink(C.log, 'print'); D.rect(g, -0.5, 1.3, 0.8, 0.62);
    g.fillStyle = ink(C.redDeep, 'print'); D.poly(g, [[-0.65, 1.9], [0.45, 1.9], [-0.1, 2.42]]);
    g.fillStyle = ink(C.window, 'print'); D.rect(g, -0.22, 1.42, 0.24, 0.28);
    g.fillStyle = ink('#ffffff', 'print'); D.ell(g, -0.82, 2.8, 0.1, 0.3);
    g.fillStyle = ink(o.main); D.poly(g, [[-1.15, 0], [1.15, 0], [0.92, 0.78], [-0.92, 0.78]]);
    g.fillStyle = ink(C.gold, 'print'); D.rect(g, -1.0, 0.3, 2.0, 0.13);
  }, { w: 3.2, h: 3.6, name: 'globe' }),

  cake: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.cream); D.rect(g, -1.6, 0, 3.2, 0.2, 0.08);
    g.fillStyle = ink('#fffaf0'); D.rect(g, -1.3, 0.18, 2.6, 1.12, 0.1);
    g.fillStyle = ink(C.gold, 'print'); for (const x of [-0.95, -0.35, 0.3, 0.9]) D.ell(g, x, 0.5, 0.07, 0.07);
    g.fillStyle = ink(o.main); D.rect(g, -1.3, 1.02, 2.6, 0.28, 0.1); for (const [x, d] of [[-0.95, 0.2], [-0.25, 0.3], [0.5, 0.18], [1.05, 0.26]]) D.ell(g, x, 1.0, 0.17, d);
    g.fillStyle = ink('#fffaf0'); D.rect(g, -0.85, 1.28, 1.7, 0.92, 0.1);
    g.fillStyle = ink(o.main); D.rect(g, -0.85, 1.95, 1.7, 0.26, 0.1); for (const [x, d] of [[-0.55, 0.22], [0.05, 0.16], [0.6, 0.26]]) D.ell(g, x, 1.93, 0.15, d);
    g.fillStyle = ink(C.fir); D.poly(g, [[0, 2.3], [-0.62, 2.5], [-0.3, 2.2]]); D.poly(g, [[0, 2.3], [0.62, 2.5], [0.3, 2.2]]);
    g.fillStyle = ink('#d8332b'); D.ell(g, -0.16, 2.42, 0.2, 0.2); D.ell(g, 0.18, 2.44, 0.2, 0.2); D.ell(g, 0.02, 2.68, 0.2, 0.2);
  }, { w: 3.4, h: 3.0, name: 'cake' }),

  horse: (o) => P2.drawnPiece((g, ink) => {
    const wood = '#c79a63', arc = (dy) => [-1.95, -1.45, -0.8, 0, 0.8, 1.45, 1.95].map((x) => [x, dy + 0.55 * (x / 1.95) ** 2]);
    g.fillStyle = ink(o.main); D.poly(g, [[-1.15, 1.95], [-1.8, 1.25], [-1.58, 1.12], [-1.0, 1.7]]);
    g.fillStyle = ink(wood); D.poly(g, [[-1.0, 0.3], [-0.68, 0.3], [-0.45, 1.6], [-0.95, 1.6]]); D.poly(g, [[0.68, 0.3], [1.0, 0.3], [0.95, 1.6], [0.45, 1.6]]);
    D.ell(g, 0, 1.78, 1.25, 0.56); D.poly(g, [[0.45, 1.9], [0.95, 3.1], [1.55, 3.0], [1.25, 1.55]]); D.poly(g, [[1.1, 3.2], [1.16, 3.62], [1.4, 3.3]]);
    D.poly(g, [[0.95, 3.2], [1.5, 3.36], [2.02, 2.9], [2.0, 2.58], [1.5, 2.5], [1.0, 2.8]]);
    g.fillStyle = ink(o.main); D.poly(g, [[0.6, 2.05], [1.02, 3.28], [0.8, 3.3], [0.38, 2.2]]);
    g.fillStyle = ink(o.main === '#c0392f' ? C.fir : C.red); D.rect(g, -0.5, 2.02, 0.95, 0.42, 0.1);
    g.fillStyle = ink(C.gold, 'print'); D.rect(g, -0.5, 2.02, 0.95, 0.1); D.poly(g, [[1.52, 3.33], [1.6, 3.3], [1.55, 2.52], [1.47, 2.52]]);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, 1.32, 3.02, 0.07, 0.08); D.ell(g, 1.9, 2.74, 0.04, 0.04);
    g.fillStyle = ink(o.main); D.poly(g, [...arc(0.02), ...arc(0.28).reverse()]);
  }, { w: 4.4, h: 3.7, name: 'horse' }),

  chimney: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(o.main); D.rect(g, -0.62, 1.9, 0.5, 1.25, 0.1); D.rect(g, 0.12, 1.9, 0.5, 1.25, 0.1);
    g.fillStyle = ink(C.cream); D.rect(g, -0.68, 2.92, 0.62, 0.24, 0.1); D.rect(g, 0.06, 2.92, 0.62, 0.24, 0.1);
    g.fillStyle = ink(C.navy); D.rect(g, -0.66, 3.12, 0.58, 0.52, 0.16); D.rect(g, 0.08, 3.12, 0.58, 0.52, 0.16);
    g.fillStyle = ink(C.brick); D.rect(g, -1.1, 0, 2.2, 1.95);
    g.fillStyle = ink('#7a3a26', 'print'); for (const y of [0.45, 0.93, 1.41]) D.rect(g, -1.1, y, 2.2, 0.05); for (const [x, y] of [[-0.5, 0], [0.3, 0], [-0.1, 0.48], [0.7, 0.48], [-0.6, 0.96], [0.2, 0.96], [-0.2, 1.44], [0.6, 1.44]]) D.rect(g, x, y, 0.05, 0.46);
    g.fillStyle = ink(C.white); D.rect(g, -1.32, 1.82, 2.64, 0.42, 0.2);
  }, { w: 2.9, h: 3.8, name: 'chimney' }),

  candycane: (o) => P2.drawnPiece((g, ink) => {
    const cx = 0.55, ring = (r, a0, a1) => Array.from({ length: 9 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 8; return [cx + Math.cos(a) * r, 3.0 + Math.sin(a) * r]; });
    g.fillStyle = ink(C.white); D.ell(g, 0, 0.14, 0.75, 0.2);
    g.fillStyle = ink('#fffaf0'); D.rect(g, -0.25, 0.05, 0.5, 2.98); D.poly(g, [...ring(0.8, Math.PI, 0), ...ring(0.3, 0, Math.PI)]); D.rect(g, 0.85, 2.55, 0.5, 0.5, 0.2);
    g.fillStyle = ink(o.main, 'print'); for (let y = 0.35; y < 2.7; y += 0.72) D.poly(g, [[-0.25, y], [0.25, y + 0.26], [0.25, y + 0.58], [-0.25, y + 0.32]]);
    for (const a of [2.5, 1.7, 0.9, 0.15]) D.poly(g, [...ring(0.8, a, a - 0.3).filter((_, i) => i % 8 === 0), ...ring(0.3, a - 0.3, a).filter((_, i) => i % 8 === 0)]);
    g.fillStyle = ink(C.fir); D.poly(g, [[0, 1.75], [-0.6, 2.05], [-0.6, 1.45]]); D.poly(g, [[0, 1.75], [0.6, 2.05], [0.6, 1.45]]);
    g.fillStyle = ink('#d8332b', 'print'); D.ell(g, 0, 1.75, 0.13, 0.13);
  }, { w: 2.8, h: 4.0, name: 'candycane' }),

  cocoa: (o) => P2.drawnPiece((g, ink) => {
    const arc = (r) => Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 8; return [0.85 + Math.cos(a) * r, 0.88 + Math.sin(a) * r]; });
    g.fillStyle = ink('#fffaf0'); D.poly(g, [[0.4, 1.9], [0.62, 1.9], [1.0, 2.9], [0.78, 2.9]]);
    g.fillStyle = ink('#d8332b', 'print'); D.poly(g, [[0.53, 2.2], [0.75, 2.2], [0.83, 2.42], [0.61, 2.42]]); D.poly(g, [[0.7, 2.62], [0.9, 2.62], [0.98, 2.84], [0.78, 2.84]]);
    g.fillStyle = ink(o.main); D.poly(g, [...arc(0.6), ...arc(0.34).reverse()]); D.rect(g, -0.95, 0, 1.9, 1.75, 0.28);
    g.fillStyle = ink('#fffaf0', 'print'); D.poly(g, nstar(0, 0.85, 0.42, 0.15, 6));
    g.fillStyle = ink('#fffaf0'); D.ell(g, 0, 1.78, 0.9, 0.34); D.ell(g, -0.3, 2.02, 0.42, 0.3); D.ell(g, 0.2, 2.08, 0.42, 0.3); D.ell(g, -0.04, 2.32, 0.28, 0.24);
  }, { w: 3.1, h: 3.0, name: 'cocoa' }),

  // ---- 크리스마스 차림의 동물들과 큰 막대사탕 ----
  cat: (o) => P2.drawnPiece((g, ink) => {
    const light = P2.shade(o.fur, 0.18);
    g.fillStyle = ink(o.fur); D.ell(g, 1.0, 0.55, 0.55, 0.24); D.ell(g, 1.42, 0.95, 0.2, 0.52);
    D.poly(g, [[-0.88, 2.95], [-0.78, 3.72], [-0.18, 3.25]]); D.poly(g, [[0.88, 2.95], [0.78, 3.72], [0.18, 3.25]]);
    D.ell(g, 0, 1.15, 0.95, 1.15);
    g.fillStyle = ink(light, 'print'); D.ell(g, 0, 1.15, 0.52, 0.75); D.ell(g, -0.36, 0.2, 0.3, 0.2); D.ell(g, 0.36, 0.2, 0.3, 0.2);
    g.fillStyle = ink(o.main); D.rect(g, 0.28, 1.3, 0.36, 0.78, 0.1); D.rect(g, -0.74, 1.92, 1.48, 0.34, 0.15);
    g.fillStyle = ink(o.fur); D.ell(g, 0, 2.68, 0.96, 0.8);
    g.fillStyle = ink('#e59a86', 'print'); D.poly(g, [[-0.72, 3.05], [-0.68, 3.48], [-0.36, 3.22]]); D.poly(g, [[0.72, 3.05], [0.68, 3.48], [0.36, 3.22]]); D.poly(g, [[-0.09, 2.55], [0.09, 2.55], [0, 2.44]]);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.38, 2.78, 0.09, 0.12); D.ell(g, 0.38, 2.78, 0.09, 0.12);
    for (const sx of [-1, 1]) { D.rect(g, sx > 0 ? 0.5 : -1.02, 2.5, 0.52, 0.035); D.rect(g, sx > 0 ? 0.5 : -1.0, 2.36, 0.5, 0.035); D.ell(g, sx * 0.12, 2.36, 0.035, 0.035); D.ell(g, sx * 0.22, 2.4, 0.035, 0.035); }
    g.fillStyle = ink('#c0392f'); D.poly(g, [[-0.5, 3.32], [0.5, 3.32], [0.78, 4.02], [0.06, 3.92]]);
    g.fillStyle = ink(C.cream); D.rect(g, -0.58, 3.22, 1.16, 0.24, 0.1); D.ell(g, 0.78, 4.0, 0.2, 0.2);
  }, { w: 3.4, h: 4.3, name: 'cat' }),

  dog: (o) => P2.drawnPiece((g, ink) => {
    const light = P2.shade(o.fur, 0.2), dark = P2.shade(o.fur, -0.28);
    g.fillStyle = ink(C.logDark); for (const sx of [-1, 1]) { D.poly(g, [[sx * 0.3, 3.4], [sx * 0.62, 4.12], [sx * 0.46, 4.18], [sx * 0.16, 3.46]]); D.poly(g, [[sx * 0.5, 3.78], [sx * 0.92, 3.92], [sx * 0.88, 4.08], [sx * 0.44, 3.94]]); }
    g.fillStyle = ink(o.fur); D.poly(g, [[0.75, 0.7], [1.48, 1.5], [1.28, 1.66], [0.6, 0.96]]);
    D.ell(g, 0, 1.15, 1.0, 1.15);
    g.fillStyle = ink(light, 'print'); D.ell(g, 0, 1.1, 0.55, 0.75); D.ell(g, -0.4, 0.2, 0.32, 0.2); D.ell(g, 0.4, 0.2, 0.32, 0.2);
    g.fillStyle = ink(o.main); D.rect(g, -0.76, 1.92, 1.52, 0.32, 0.15);
    g.fillStyle = ink(C.gold, 'print'); D.ell(g, 0, 1.86, 0.16, 0.16);
    g.fillStyle = ink(dark); D.ell(g, -0.98, 2.62, 0.32, 0.62); D.ell(g, 0.98, 2.62, 0.32, 0.62);
    g.fillStyle = ink(o.fur); D.ell(g, 0, 2.72, 0.95, 0.84);
    g.fillStyle = ink(light, 'print'); D.ell(g, 0, 2.42, 0.5, 0.4);
    g.fillStyle = ink('#e0453c', 'print'); D.rect(g, -0.11, 2.02, 0.22, 0.26, 0.1);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, 0, 2.6, 0.16, 0.11); D.ell(g, -0.36, 2.95, 0.08, 0.1); D.ell(g, 0.36, 2.95, 0.08, 0.1); D.rect(g, -0.02, 2.3, 0.04, 0.22);
  }, { w: 3.2, h: 4.3, name: 'dog' }),

  penguin: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink('#e8853a'); D.ell(g, -0.42, 0.14, 0.38, 0.16); D.ell(g, 0.42, 0.14, 0.38, 0.16);
    g.fillStyle = ink(C.navy); D.ell(g, -1.0, 1.55, 0.28, 0.72); D.ell(g, 1.0, 1.55, 0.28, 0.72); D.ell(g, 0, 1.6, 1.0, 1.5);
    g.fillStyle = ink('#fffaf0', 'print'); D.ell(g, 0, 1.25, 0.68, 1.05); D.ell(g, -0.28, 2.4, 0.36, 0.36); D.ell(g, 0.28, 2.4, 0.36, 0.36);
    g.fillStyle = ink('#e8853a', 'print'); D.poly(g, [[-0.17, 2.3], [0.17, 2.3], [0, 2.06]]);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.28, 2.48, 0.07, 0.08); D.ell(g, 0.28, 2.48, 0.07, 0.08);
    g.fillStyle = ink(o.main); D.rect(g, 0.3, 1.2, 0.36, 0.72, 0.1); D.rect(g, -0.86, 1.78, 1.72, 0.32, 0.15);
    g.fillStyle = ink('#c0392f'); D.poly(g, [[-0.56, 2.92], [0.56, 2.92], [0.82, 3.62], [0.1, 3.52]]);
    g.fillStyle = ink(C.cream); D.rect(g, -0.64, 2.82, 1.28, 0.24, 0.1); D.ell(g, 0.82, 3.6, 0.2, 0.2);
  }, { w: 2.9, h: 3.9, name: 'penguin' }),

  lollipop: (o) => P2.drawnPiece((g, ink) => {
    const at = (a, r) => [Math.cos(a) * r, 3.1 + Math.sin(a) * r];
    g.fillStyle = ink(C.white); D.ell(g, 0, 0.14, 0.7, 0.2);
    g.fillStyle = ink('#fffaf0'); D.rect(g, -0.1, 0.05, 0.2, 2.2); D.ell(g, 0, 3.1, 1.15, 1.15);
    g.fillStyle = ink(o.main, 'print'); for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; D.poly(g, [[0, 3.1], at(a + 0.2, 0.55), at(a + 0.5, 1.15), at(a + 1.0, 1.15), at(a + 0.65, 0.55)]); }
    g.fillStyle = ink(C.fir); D.poly(g, [[0, 1.75], [-0.58, 2.02], [-0.58, 1.48]]); D.poly(g, [[0, 1.75], [0.58, 2.02], [0.58, 1.48]]);
    g.fillStyle = ink(C.gold, 'print'); D.ell(g, 0, 1.75, 0.13, 0.13);
  }, { w: 2.6, h: 4.3, name: 'lollipop' }),

  sign: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.cream); D.rect(g, -0.18, 0, 0.36, 3.9); D.rect(g, -0.45, 0, 0.9, 0.24, 0.06);
    g.fillStyle = ink(o.main, 'print'); for (let y = 0.4; y < 2.3; y += 0.6) D.poly(g, [[-0.18, y], [0.18, y + 0.2], [0.18, y + 0.44], [-0.18, y + 0.24]]);
    g.fillStyle = ink(o.main); if (o.shape === 'arrow') D.poly(g, [[-1.35, 2.5], [1.05, 2.5], [1.55, 2.98], [1.05, 3.46], [-1.35, 3.46]]); else D.rect(g, -1.35, 2.5, 2.7, 0.96, 0.14);
    g.fillStyle = ink(C.cream, 'print'); D.rect(g, -1.15, 2.68, 2.0, 0.1); D.rect(g, -1.15, 3.18, 2.0, 0.1);
    g.fillStyle = ink(o.main === '#d9a336' ? C.cream : C.gold); D.poly(g, starPts(-0.15, 2.98, 0.3, 0.13));
    g.fillStyle = ink(C.white); D.ell(g, -0.15, 3.5, 1.1, 0.16); D.ell(g, 0, 3.95, 0.32, 0.16);
  }, { w: 3.4, h: 4.2, name: 'sign' }),
};

// 눈 더미: 가운데가 가장 높은 언덕 모양을 V로 접는다
const driftPts = (w, h) => { const p = [[w / 2, 0]]; for (let i = 1; i < 28; i++) { const a = (i / 28) * Math.PI; p.push([Math.cos(a) * w / 2, Math.sin(a) * h * (0.94 + 0.06 * Math.sin(i * 1.3))]); } p.push([-w / 2, 0]); return p; };
const paintDrift = (P) => {
  const { box } = P;
  P.gradient('#f1f4fa', '#c3cfe4', 0.5); P.felt(0.5);
  P.layer((g) => { g.beginPath(); g.ellipse(0, box.y1 * 0.98, box.w * 0.36, box.h * 0.42, 0, 0, 7); g.fill(); }, '#fbfcff', { lip: 0.7, shadow: 0.6 });
  P.marks('tick', { color: '#8fa2c4', alpha: 0.4, size: 0.05, density: 0.4, angle: 0.4 });
  P.innerShade('#5c70a4', { alpha: 0.3, blurPx: 10 });
};

// ---- 집: 박스 접기에 이 세계의 인쇄를 입힌다 ----------------------------------------------------------------------
const windowAt = (P, x, y, w, h, trim) => {
  P.layer((g) => g.fillRect(x - w / 2 - 0.13, y - 0.13, w + 0.26, h + 0.26), trim, { lip: 0.8 });
  P.layer((g) => g.fillRect(x - w / 2, y, w, h), C.window, { lip: 0, shadow: 0.6 });
  P.draw((g) => { g.fillStyle = C.ink; g.fillRect(x - 0.045, y, 0.09, h); g.fillRect(x - w / 2, y + h / 2 - 0.045, w, 0.09); });
  P.glow((g) => g.fillRect(x - w / 2, y, w, h));
  P.layer((g) => { g.beginPath(); g.ellipse(x, y - 0.1, w / 2 + 0.24, 0.15, 0, 0, 7); g.fill(); }, C.white, { lip: 0.6 });   // 창턱에 쌓인 눈
};
const footSnow = (P) => P.layer((g) => { const { box } = P; g.beginPath(); g.moveTo(box.x0 - 1, box.y0 - 1); g.lineTo(box.x0 - 1, 0.28);
  for (let i = 0; i < 6; i++) { const x0 = box.x0 + (box.w * i) / 6; g.quadraticCurveTo(x0 + box.w / 12, 0.55, x0 + box.w / 6, 0.28); }
  g.lineTo(box.x1 + 1, box.y0 - 1); g.closePath(); g.fill(); }, C.white, { lip: 0.7 });
const wallBase = (P, s, wallH) => {
  const { box } = P;
  P.gradient(P2.shade(s.wall, 0.07), P2.shade(s.wall, -0.1), 0.5); P.felt(0.8);
  if (s.logs) {                                                        // 통나무 줄
    const lh = wallH / 6;
    P.layer((g) => { for (let i = 0; i < 6; i += 2) g.fillRect(box.x0 - 1, i * lh + lh * 0.06, box.w + 2, lh * 0.88); }, P2.shade(s.wall, 0.08), { lip: 0.7, depth: 0.6 });
    P.marks('tick', { color: P2.shade(s.wall, -0.45), alpha: 0.35, size: 0.04, density: 0.5 });
  } else {                                                             // 판자 벽 + 띠
    P.marks('stripe', { color: P2.shade(s.wall, -0.3), alpha: 0.22, size: 0.09 });
    P.layer((g) => g.fillRect(box.x0 - 1, wallH - 0.5, box.w + 2, 0.5), s.trim, { lip: 0.7 });
  }
};
const paintFront = (s, wallH, w) => (P) => {
  wallBase(P, s, wallH);
  const ww = Math.min(1.05, w * 0.2), wy = wallH * 0.42;
  for (const sx of [-1, 1]) windowAt(P, sx * w * 0.3, wy, ww, ww * 1.15, s.trim);
  const dw = s.wide ? 1.9 : 1.1, dh = wallH * 0.6;
  P.layer((g) => { g.beginPath(); g.moveTo(-dw / 2, 0); g.lineTo(-dw / 2, dh - dw / 2); g.arc(0, dh - dw / 2, dw / 2, Math.PI, 0, true); g.lineTo(dw / 2, 0); g.closePath(); g.fill(); }, s.door, { rim: 0.8, lip: 0.8 });
  P.draw((g) => { g.fillStyle = P2.shade(s.door, -0.35); g.fillRect(-0.035, 0, 0.07, dh - 0.1); g.fillStyle = C.gold; for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * 0.2, dh * 0.45, 0.08, 0, 7); g.fill(); } });
  if (s.sign) {                                                        // 작업장 간판: 별과 줄무늬
    P.layer((g) => g.fillRect(-1.5, wallH - 1.25, 3.0, 0.62), C.cream, { lip: 0.8, shadow: 0.8 });
    P.layer(starPts(0, wallH - 0.94, 0.27, 0.12), C.gold, { lip: 0.6 });
    P.draw((g) => { g.fillStyle = C.red; for (const x of [-1.2, -0.8, 0.8, 1.2]) g.fillRect(x - 0.08, wallH - 1.18, 0.16, 0.48); });
  } else if (s.wreath !== false) {                                     // 문 위의 리스
    P.layer((g) => { g.beginPath(); g.arc(0, dh + 0.5, 0.36, 0, 7); g.arc(0, dh + 0.5, 0.17, 0, 7, true); g.fill('evenodd'); }, C.fir, { lip: 0.7 });
    P.layer((g) => { g.beginPath(); g.arc(0, dh + 0.17, 0.11, 0, 7); g.fill(); }, C.red, { lip: 0.5 });
  }
  footSnow(P);
  P.innerShade(P2.shade(s.wall, -0.6), { alpha: 0.3, blurPx: 10 });
};
const paintGable = (s, wallH) => (P) => {
  const { box } = P, cx = (box.x0 + box.x1) / 2;
  wallBase(P, s, wallH);
  P.layer((g) => g.fillRect(box.x0 - 1, wallH - 0.14, box.w + 2, 0.28), s.trim, { lip: 0.7 });
  windowAt(P, cx, wallH * 0.38, 0.95, 1.05, s.trim);
  P.layer((g) => { g.beginPath(); g.arc(cx, wallH + (box.y1 - wallH) * 0.4, 0.3, 0, 7); g.fill(); }, s.trim, { lip: 0.6 });
  footSnow(P);
  P.innerShade(P2.shade(s.wall, -0.6), { alpha: 0.3, blurPx: 10 });
};
const paintRoof = (s) => (P) => {                                      // 처마에만 기와가 보이고 위는 눈
  const { box } = P;
  P.gradient(P2.shade(s.roof, 0.08), P2.shade(s.roof, -0.1), 0); P.felt(0.8);
  P2.scallopTiles(P, box, { color: s.roof, rows: 5 });
  P.layer((g) => { const y = box.y0 + box.h * 0.26, n = 7, sw = box.w / n; g.beginPath(); g.moveTo(box.x0 - 1, box.y1 + 1); g.lineTo(box.x0 - 1, y);
    for (let i = 0; i < n; i++) { const x0 = box.x0 + i * sw; g.quadraticCurveTo(x0 + sw / 2, y - sw * (i % 2 ? 0.32 : 0.2), x0 + sw, y); }
    g.lineTo(box.x1 + 1, box.y1 + 1); g.closePath(); g.fill(); }, C.white, { rim: 0.8, lip: 0.8, depth: 1.2 });
  P.marks('tick', { color: '#9fb0cc', alpha: 0.35, size: 0.035, density: 0.3, region: { ...box, y0: box.y0 + box.h * 0.35 } });
};
// ---- 산타 우체국: 박공(세모 지붕 면)이 앞을 보는 가게. 전나무 줄장식과 꼬마전구, 큰 간판, 리본, 리스 달린 문, 진열창 ----
const along = (a, b, step) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
const garland = (P, pts, r = 0.24) => {
  const dots = (g, pick, rr, dx = 0, dy = 0) => pts.forEach(([x, y], i) => { if (pick(i)) { g.beginPath(); g.arc(x + dx, y + dy, rr, 0, 7); g.fill(); } });
  P.layer((g) => dots(g, () => true, r), C.fir, { lip: 0.6, shadow: 0.5 });
  P.layer((g) => dots(g, (i) => i % 2, r * 0.55, 0.05, 0.03), C.firLight, { lip: 0.3 });
  P.draw((g) => { g.fillStyle = '#d8332b'; dots(g, (i) => i % 3 === 1, 0.085, -0.06, 0.05); g.fillStyle = '#ffe9a8'; dots(g, (i) => i % 3 === 2, 0.07, 0, -0.04); });
  P.glow((g) => dots(g, (i) => i % 3 === 2, 0.11, 0, -0.04));
};
const bow = (P, x, y, k) => {
  P.layer((g) => { for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(x + sx * 0.5 * k, y + 0.06 * k, 0.48 * k, 0.3 * k, sx * 0.35, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + sx * 0.62 * k, y - 0.95 * k); g.lineTo(x + sx * 0.2 * k, y - 0.8 * k); g.closePath(); g.fill(); } }, '#d8332b', { lip: 0.8, shadow: 0.7 });
  P.layer((g) => { g.beginPath(); g.arc(x, y, 0.17 * k, 0, 7); g.fill(); }, C.redDeep, { lip: 0.6 });
};
const lettered = (P, text, x, y, size, color) => P.draw((g) => { g.save(); g.translate(x, y); g.scale(Math.sign(P.box.x1 + P.box.x0) || 1, -1); g.fillStyle = color; g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillText(text, 0, 0); g.restore(); });
const paintPostGable = (s, wallH) => (P) => {
  const { box } = P, cx = (box.x0 + box.x1) / 2, top = box.y1;
  wallBase(P, s, wallH);
  for (const sx of [-1, 1]) {                                          // 진열창: 안에 작은 소포들이 보인다
    const x = cx + sx * box.w * 0.31; windowAt(P, x, 0.95, 1.7, 1.9, C.cream);
    P.draw((g) => { for (const [dx, col] of [[-0.5, '#d8332b'], [0.05, C.fir], [0.45, '#b98a5a']]) { g.fillStyle = col; g.fillRect(x + dx - 0.16, 1.0, 0.32, 0.34); } });
  }
  P.layer((g) => g.fillRect(cx - 0.9, 0, 1.8, 3.1), C.cream, { lip: 0.8 });                                   // 문틀
  P.layer((g) => g.fillRect(cx - 0.75, 0, 1.5, 2.95), '#a82a24', { rim: 0.8, lip: 0.8 });                      // 빨간 문
  P.layer((g) => g.fillRect(cx - 0.5, 1.5, 1.0, 1.2), C.window, { lip: 0, shadow: 0.6 }); P.glow((g) => g.fillRect(cx - 0.5, 1.5, 1.0, 1.2));
  P.draw((g) => { g.fillStyle = '#7a1e1a'; g.fillRect(cx - 0.03, 1.5, 0.06, 1.2); g.fillRect(cx - 0.5, 2.07, 1.0, 0.06); g.fillRect(cx - 0.52, 0.3, 0.44, 0.9); g.fillRect(cx + 0.08, 0.3, 0.44, 0.9);
    g.fillStyle = C.gold; g.beginPath(); g.arc(cx - 0.58, 1.35, 0.08, 0, 7); g.fill(); });
  P.layer((g) => { g.beginPath(); g.arc(cx, 2.1, 0.46, 0, 7); g.arc(cx, 2.1, 0.24, 0, 7, true); g.fill('evenodd'); }, C.fir, { lip: 0.7, shadow: 0.5 });   // 리스
  bow(P, cx, 1.72, 0.32);
  garland(P, along([box.x0 + 0.25, wallH - 0.02], [box.x1 - 0.25, wallH - 0.02], 0.3).map(([x, y]) => [x, y - 0.22 * Math.abs(Math.sin(((x - box.x0) / box.w) * Math.PI * 3))]));   // 처마 밑에 늘어진 줄
  for (const sx of [-1, 1]) garland(P, along([cx + sx * (box.w / 2 - 0.3), wallH + 0.12], [cx + sx * 0.25, top - 0.42], 0.3));       // 지붕선을 따라
  for (const sx of [-1, 1]) garland(P, along([cx + sx * 1.05, 0.2], [cx + sx * 1.05, 3.2], 0.3), 0.2);                               // 문 양옆
  P.layer((g) => g.fillRect(cx - 1.75, wallH + 0.28, 3.5, 1.2), C.cream, { lip: 0.8, shadow: 0.8 });           // 간판
  P.layer((g) => g.fillRect(cx - 1.63, wallH + 0.4, 3.26, 0.96), '#b5342c', { lip: 0.5 });
  lettered(P, 'SANTA POST', cx, wallH + 0.7, 0.46, '#fff1cf');
  bow(P, cx, top - 0.95, 0.62);
  footSnow(P);
  P.innerShade(P2.shade(s.wall, -0.6), { alpha: 0.3, blurPx: 10 });
};
const paintPostSide = (s, wallH, w) => (P) => {
  wallBase(P, s, wallH);
  for (const sx of [-1, 1]) windowAt(P, sx * w * 0.24, wallH * 0.36, 1.0, 1.3, C.cream);
  garland(P, along([P.box.x0 + 0.2, wallH - 0.3], [P.box.x1 - 0.2, wallH - 0.3], 0.3));
  footSnow(P);
  P.innerShade(P2.shade(s.wall, -0.6), { alpha: 0.3, blurPx: 10 });
};
// 우체국 앞에 세우는 것: 빨간 원통 우체통과 편지 꾸러미
const pillarArt = () => P2.drawnPiece((g, ink) => {
  g.fillStyle = ink(C.redDeep); D.rect(g, -0.82, 0, 1.64, 0.32, 0.06);
  g.fillStyle = ink('#c0392f'); D.rect(g, -0.7, 0.2, 1.4, 2.7); D.rect(g, -0.86, 2.72, 1.72, 0.36, 0.1);
  g.fillStyle = ink(C.white); D.ell(g, 0, 3.2, 0.86, 0.3);
  g.fillStyle = ink(C.navy, 'print'); D.rect(g, -0.42, 2.25, 0.84, 0.14, 0.04);
  g.fillStyle = ink(C.gold, 'print'); D.rect(g, -0.38, 1.5, 0.76, 0.5, 0.04);
  g.fillStyle = ink('#c0392f', 'print'); D.poly(g, [[-0.34, 1.96], [0, 1.72], [0.34, 1.96], [0.34, 1.9], [0, 1.66], [-0.34, 1.9]]);
  g.fillStyle = ink(C.white, 'print'); D.poly(g, nstar(0, 0.85, 0.3, 0.1, 6));
}, { w: 1.9, h: 3.6, name: 'pillar' });
const lettersArt = () => P2.drawnPiece((g, ink) => {
  g.fillStyle = ink('#b98a5a'); D.rect(g, -1.3, 0, 1.2, 0.9); g.fillStyle = ink('#d8332b', 'print'); D.rect(g, -0.8, 0, 0.2, 0.9);
  g.fillStyle = ink('#fffaf0'); for (let i = 0; i < 4; i++) D.rect(g, -0.3 + (i % 2) * 0.08, i * 0.2, 1.3, 0.17, 0.03);
  D.poly(g, [[-0.95, 0.85], [0.1, 0.85], [0.2, 1.5], [-0.85, 1.58]]);
  g.fillStyle = ink('#d8332b', 'print'); D.ell(g, -0.38, 1.2, 0.11, 0.1); for (let i = 0; i < 4; i++) D.ell(g, 0.35 + (i % 2) * 0.08, i * 0.2 + 0.09, 0.06, 0.05);
}, { w: 2.8, h: 1.7, name: 'letters' });
const paintChimney = (P) => {
  P.gradient(C.brick, P2.shade(C.brick, -0.2), 0.5); P.marks('brick', { color: '#4a2214', alpha: 0.5, size: 0.12 });
  P.layer((g) => g.fillRect(P.box.x0 - 1, P.box.y1 - P.box.h * 0.2, P.box.w + 2, P.box.h * 0.2 + 1), C.white, { lip: 0.7 });
};
const HOUSES = {
  cabin: { w: 5.2, d: 4, wallH: 3.4, roofH: 2.6, wall: C.log, logs: true, roof: C.redDeep, door: C.red, trim: C.cream },
  cottage: { w: 4.3, d: 3.6, wallH: 3.1, roofH: 2.5, wall: C.plaster, roof: '#3d6f80', door: C.fir, trim: C.red },
  post: { w: 4.8, d: 7.6, wallH: 4.2, roofH: 3.2, wall: '#b5342c', roof: '#7a2a22', door: '#a82a24', trim: '#8f2a26', post: true },
  ginger: { w: 4.4, d: 3.8, wallH: 3.0, roofH: 2.7, wall: '#b8743c', roof: '#8a5230', door: '#c0392f', trim: C.cream },
  workshop: { w: 7, d: 4.6, wallH: 3.8, roofH: 2.7, wall: C.red, roof: '#7a4a2e', door: C.fir, trim: C.cream, wide: true, sign: true },
};
function houseNode(s, seed, x, z) {
  const print = { ...H.cardOpts(x, z), effects: 1, pxPerUnit: 40 };
  const node = boxFold({ w: s.w, d: s.d, wallH: s.wallH, roofH: s.roofH, paper: H.paper, seed, print,
    paints: s.post ? { front: paintPostSide(s, s.wallH, s.w), gable: paintPostGable(s, s.wallH), roof: paintRoof(s) }
      : { front: paintFront(s, s.wallH, s.w), gable: paintGable(s, s.wallH), roof: paintRoof(s) } });
  if (s.chimney !== false) {
    const cw = s.w * 0.13, chH = s.roofH * 0.66;
    const ch = makeCard(P2.shape.rect(cw, chH), { paper: H.paper, thickness: 0.08, edgeWidth: 0.06, back: 'kraft', seed: seed + 11, folds: ['bottom'], pxPerUnit: 48, paint: paintChimney });
    ch.position.set(-s.w * 0.24, -s.roofH * 0.18, 0); node.userData.ridge.add(ch);
    node.userData.chimney = { object: ch, offset: [0, chH * 1.02, 0] };
  }
  if (s.post) {
    // 오른쪽 박공 앞에 소품을 세운다. 책을 접으면 바깥으로 눕는다
    const props = [[pillarArt(), -s.d - 1.3, 1.75], [lettersArt(), -s.d * 0.14, 1.1]].map(([[pts, paint], z, k], i) => {
      const hold = new THREE.Group(), card = makeCard(pts, { paper: H.paper, thickness: 0.08, edgeWidth: 0.06, back: 'kraft', seed: seed + 21 + i, folds: ['bottom'], pxPerUnit: 48, paint });
      card.rotation.y = Math.PI / 2; card.scale.setScalar(k); hold.position.set(s.w / 2 + 0.9, 0, z); hold.add(card); node.add(hold); return hold;
    });
    const follow = node.userData.follow;
    node.userData.follow = (p) => { follow(p); for (const h of props) h.rotation.z = -(1 - Math.min(1, Math.max(0, (p - 0.5) * 2))) * Math.PI / 2; };
    // 박공이 앞(+z)을 보게 돌리고, 건물 한가운데가 조각의 자리에 오게 옮긴다
    const outer = new THREE.Group(); node.rotation.y = -Math.PI / 2; node.position.set(-s.d / 2, 0, 0); outer.add(node); outer.userData = node.userData;
    return outer;
  }
  return node;
}
// 팔레트에 보여 줄 집 그림: 마을에 서는 집과 같은 인쇄(벽, 지붕, 굴뚝)를 정면에서 본 모습으로 붙인다
function houseThumb(s, px) {
  const ov = 0.4, cw = s.w * 0.13, chH = s.roofH * 0.66, top = s.wallH + s.roofH + (s.chimney !== false ? chH * 0.45 : 0.1);
  const W = s.w + ov * 2 + 0.2, ppu = px / Math.max(W, top), c = document.createElement('canvas'); c.width = Math.ceil(W * ppu); c.height = Math.ceil(top * ppu);
  const g = c.getContext('2d'), put = (pts, paint, x0, y0, seed) => { const b = P2.bbox(pts), card = P2.printCard(pts, { paint, pxPerUnit: ppu, seed }).canvas; g.drawImage(card, (W / 2 + x0 + b.x0) * ppu, (top - y0 - b.y1) * ppu); };
  if (s.chimney !== false) put([[0, 0], [cw, 0], [cw, chH], [0, chH]], paintChimney, -s.w * 0.24 - cw / 2, s.wallH + s.roofH * 0.55, 16);
  put([[-s.w / 2, 0], [s.w / 2, 0], [s.w / 2, s.wallH], [-s.w / 2, s.wallH]], paintFront(s, s.wallH, s.w), 0, 0, 5);
  put([[-s.w / 2 - ov, 0], [s.w / 2 + ov, 0], [s.w / 2 + ov * 0.4, s.roofH], [-s.w / 2 - ov * 0.4, s.roofH]], paintRoof(s), 0, s.wallH - 0.12, 7);
  return c;
}

// ---- 입체 소품 (스킬 structures.md의 prism fold): 다각형 기둥으로 통을 세우고, 뚜껑 위에 십자로 끼운 카드나 다음 단을 올린다 ----
// 팔레트의 작은 그림은 위의 DRAWN 그림을 그대로 쓰고, 마을에는 여기서 만든 입체가 선다
const TOPS = {
  // 우물 지붕: 기둥 둘, 가로대와 두레박, 눈 얹힌 지붕
  well: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.logDark); D.rect(g, -1.0, 0, 0.24, 2.1); D.rect(g, 0.76, 0, 0.24, 2.1);
    g.fillStyle = ink('#d3bf98', 'print'); D.rect(g, -0.03, 0.75, 0.06, 0.9);
    g.fillStyle = ink(C.logDark, 'print'); D.rect(g, -0.9, 1.6, 1.8, 0.13);
    g.fillStyle = ink(C.log); D.poly(g, [[-0.3, 0.8], [0.3, 0.8], [0.22, 0.32], [-0.22, 0.32]]);
    g.fillStyle = ink(o.main); D.poly(g, [[-1.6, 1.95], [1.6, 1.95], [0, 3.05]]);
    g.fillStyle = ink(C.white); D.poly(g, [[-0.78, 2.52], [0.78, 2.52], [0, 3.08]]); D.ell(g, -1.15, 2.0, 0.42, 0.14); D.ell(g, 1.15, 2.0, 0.42, 0.14);
  }, { w: 3.4, h: 3.2, name: 'well-top' }),
  // 케이크 꼭대기: 호랑가시 잎과 열매 셋
  cake: () => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.fir); D.poly(g, [[0, 0.1], [-0.62, 0.3], [-0.3, 0]]); D.poly(g, [[0, 0.1], [0.62, 0.3], [0.3, 0]]);
    g.fillStyle = ink('#d8332b'); D.ell(g, -0.16, 0.24, 0.2, 0.2); D.ell(g, 0.18, 0.26, 0.2, 0.2); D.ell(g, 0.02, 0.5, 0.2, 0.2);
  }, { w: 1.4, h: 0.75, name: 'cake-top' }),
  // 굴뚝에 거꾸로 빠진 산타의 다리
  chimney: (o) => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(o.main); D.rect(g, -0.62, 0, 0.5, 1.15, 0.1); D.rect(g, 0.12, 0, 0.5, 1.15, 0.1);
    g.fillStyle = ink(C.cream); D.rect(g, -0.68, 0.92, 0.62, 0.24, 0.1); D.rect(g, 0.06, 0.92, 0.62, 0.24, 0.1);
    g.fillStyle = ink(C.navy); D.rect(g, -0.66, 1.12, 0.58, 0.52, 0.16); D.rect(g, 0.08, 1.12, 0.58, 0.52, 0.16);
    g.fillStyle = ink(C.white); D.rect(g, -0.85, 0, 1.7, 0.3, 0.14);        // 굴뚝 입구에 쌓인 눈: 두 다리를 한 장으로 잇는다
  }, { w: 1.8, h: 1.7, name: 'chimney-top' }),
  // 코코아 위의 크림과 막대 과자
  cocoa: () => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink('#fffaf0'); D.poly(g, [[0.4, 0.15], [0.62, 0.15], [1.0, 1.15], [0.78, 1.15]]);
    g.fillStyle = ink('#d8332b', 'print'); D.poly(g, [[0.53, 0.45], [0.75, 0.45], [0.83, 0.67], [0.61, 0.67]]); D.poly(g, [[0.7, 0.87], [0.9, 0.87], [0.98, 1.09], [0.78, 1.09]]);
    g.fillStyle = ink('#fffaf0'); D.ell(g, 0, 0.1, 0.8, 0.3); D.ell(g, -0.3, 0.3, 0.42, 0.3); D.ell(g, 0.2, 0.36, 0.42, 0.3); D.ell(g, -0.04, 0.6, 0.28, 0.24);
  }, { w: 2.1, h: 1.2, name: 'cocoa-top' }),
};
const plain = (a, b = P2.shade(a, -0.14)) => (P) => P.gradient(a, b, 0.5);
// 스노우볼의 유리 공에 찍는 그림: 눈 덮인 집과 나무. 공을 이루는 원판마다 같은 그림을 제 테두리만큼 잘라 찍는다
const paintGlobe = (P) => {
  P.gradient('#dcecf7', '#c2daee', 0.5);
  P.draw((g) => {
    g.fillStyle = C.white; D.ell(g, 0, 0.5, 1.02, 0.36); for (const [x, y] of [[-0.75, 1.75], [-0.2, 2.25], [0.55, 2.05], [0.95, 1.55], [-0.95, 1.25], [0.1, 1.8]]) D.ell(g, x, y, 0.06, 0.06);
    g.fillStyle = C.fir; D.poly(g, [[0.45, 0.6], [1.0, 0.6], [0.72, 1.45]]);
    g.fillStyle = C.log; D.rect(g, -0.5, 0.6, 0.8, 0.62);
    g.fillStyle = C.redDeep; D.poly(g, [[-0.65, 1.2], [0.45, 1.2], [-0.1, 1.72]]);
    g.fillStyle = C.window; D.rect(g, -0.22, 0.72, 0.24, 0.28);
    g.fillStyle = '#ffffff'; D.ell(g, -0.82, 2.1, 0.1, 0.3);
  });
};
const SOLIDS = {};
{
  const rise = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // build(tools)가 통과 얹을 것을 짓는다. 얹은 것은 뚜껑이 닫힐 즈음에 자라나서, 접혀 있을 때 삐져나오지 않는다
  const solid = (build) => (o, seed, x, z) => {
    const print = { ...H.cardOpts(x, z), effects: 1, pxPerUnit: 40 }, linked = [], grown = [];
    const drum = (n, r, h, wall, lid, k = 0) => { const d = prismFold(P2.shape.ngon(n, r), { h, roof: 'flat', center: true, paper: H.paper, seed: seed + k, print, paints: { wall, roof: lid } }); linked.push(d); return d; };
    const cross = ([pts, paint], k = 0) => { const c = crossCard(pts, { paint, paper: H.paper, thickness: 0.08, edgeWidth: 0.06, seed: seed + 31 + k, folds: ['bottom'], pxPerUnit: 48 }); c.rotation.y = 0.6; linked.push(c); return c; };   // 비스듬히 돌려 세워서 십자의 두 면이 다 보이게 한다
    // 공: 앞뒤로 나란히 세운 원판 여러 장 (스킬의 dome slices를 온전한 원으로). 가운데가 가장 크고 앞뒤로 갈수록 작아져 둥글게 읽힌다
    const ball = (R, n, paint) => { const g = new THREE.Group(); for (let i = 0; i < n; i++) {
      const d = -R + ((2 * i + 1) * R) / n, rr = Math.sqrt(R * R - d * d), pts = Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2; return [Math.cos(a) * rr, R + Math.sin(a) * rr]; });
      const c = makeCard(pts, { paint, paper: H.paper, thickness: 0.08, edgeWidth: 0.06, back: 'mirror', seed: seed + 60 + i, pxPerUnit: 48 }); c.position.z = d; g.add(c); } return g; };
    const put = (base, child) => { base.userData.top.add(child); grown.push(child); return child; };
    const node = build({ o, drum, cross, ball, put, grown });
    const follow = linked.map((part) => part.userData.follow).filter(Boolean);
    node.userData.follow = (p) => { for (const f of follow) f(p); const k = Math.max(0.001, rise(0.7, 1, p)); for (const c of grown) c.scale.setScalar(k); };
    node.userData.follow(1);
    return node;
  };
  const stone = (P) => { P.gradient('#9a9cab', '#80839a', 0.5); P.marks('brick', { color: '#5f6274', alpha: 0.45, size: 0.16 }); P.layer((g) => g.fillRect(P.box.x0 - 1, P.box.y1 - 0.2, P.box.w + 2, 1.2), C.white, { lip: 0.7 }); };
  const bricks = (P) => { P.gradient(C.brick, P2.shade(C.brick, -0.2), 0.5); P.marks('brick', { color: '#4a2214', alpha: 0.5, size: 0.12 }); };
  const disc = (color, k) => (P) => P.draw((g) => { g.fillStyle = color; g.beginPath(); g.ellipse((P.box.x0 + P.box.x1) / 2, (P.box.y0 + P.box.y1) / 2, P.box.w * k, P.box.h * k, 0, 0, 7); g.fill(); });
  // 케이크 옆면: 흰 빵에 위에서 흘러내린 크림, 아래에 금색 알갱이
  const iced = (cream) => (P) => {
    const { box } = P; P.gradient('#fffaf0', '#f1e6d2', 0.5);
    P.layer((g) => { g.fillRect(box.x0 - 1, box.y1 - box.h * 0.2, box.w + 2, box.h); for (const t of [0.28, 0.74]) { g.beginPath(); g.ellipse(box.x0 + box.w * t, box.y1 - box.h * 0.2, box.w * 0.17, box.h * (0.16 + t * 0.1), 0, 0, 7); g.fill(); } }, cream, { lip: 0.6 });
    P.draw((g) => { g.fillStyle = C.gold; g.beginPath(); g.arc(box.x0 + box.w * 0.5, box.y0 + box.h * 0.28, 0.06, 0, 7); g.fill(); });
  };
  SOLIDS.well = solid(({ o, drum, cross, put }) => {
    const base = drum(8, 1.3, 1.3, stone, (P) => { P.gradient(C.white, C.snowShade, 0.5); disc('#2f3a5c', 0.3)(P); });
    put(base, cross(TOPS.well(o))); return base;
  });
  SOLIDS.globe = solid(({ o, drum, ball, put }) => {
    const band = (P) => { P.gradient(o.main, P2.shade(o.main, -0.18), 0.5); P.layer((g) => g.fillRect(P.box.x0 - 1, P.box.y0 + P.box.h * 0.36, P.box.w + 2, P.box.h * 0.2), C.gold, { lip: 0.4 }); };
    const base = drum(10, 1.15, 0.78, band, plain(P2.shade(o.main, -0.1)));
    put(base, ball(1.4, 7, paintGlobe)).position.y = -0.12; return base;   // 공 밑동이 받침에 살짝 잠긴다
  });
  SOLIDS.cake = solid(({ o, drum, cross, put }) => {
    const low = drum(12, 1.4, 1.1, iced(o.main), plain(o.main)), high = drum(12, 0.9, 0.9, iced(o.main), plain(o.main), 50);
    put(low, high); put(high, cross(TOPS.cake())).scale.setScalar(1); return low;
  });
  SOLIDS.chimney = solid(({ o, drum, cross, put }) => {
    const base = drum(4, 1.5, 1.95, bricks, plain(C.white, C.snowShade));
    put(base, cross(TOPS.chimney(o))); return base;
  });
  SOLIDS.cocoa = solid(({ o, drum, cross, put, grown }) => {
    const side = plain(o.main), front = (P) => { side(P); P.draw((g) => { g.fillStyle = '#fffaf0'; g.beginPath(); nstar((P.box.x0 + P.box.x1) / 2, P.box.y0 + P.box.h * 0.5, 0.26, 0.1, 6).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); }); };
    const mug = drum(10, 0.95, 1.75, [front, ...Array(9).fill(side)], plain('#fffaf0', '#f1e6d2'));
    put(mug, cross(TOPS.cocoa()));
    // 손잡이: 컵 오른쪽에 붙는 반고리 카드
    const arc = (r) => Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / 8; return [Math.cos(a) * r, 0.88 + Math.sin(a) * r]; });
    const handle = makeCard([...arc(0.62), ...arc(0.34).reverse()], { paint: side, paper: H.paper, thickness: 0.08, edgeWidth: 0.06, back: 'mirror', seed: 77, pxPerUnit: 48 });
    handle.position.set(0.86, 0, 0); mug.add(handle); grown.push(handle);
    return mug;
  });
}

// ---- 조각 목록 ---------------------------------------------------------------------------------------------------
// top: 조작 버튼을 띄울 높이, lamp: 저녁에 켜지는 불빛 [앞으로, 높이], grow: 놓을 때마다 달라지는 크기 폭,
// parts: 고를 수 있는 부분. colors는 색 견본, choices는 글자 단추로 보여 준다. 첫 항목(또는 def)이 기본값이다.
const ACCENTS = [['빨강', '#c0392f'], ['초록', '#2f6d4f'], ['파랑', '#3f6ea5'], ['금색', '#d9a336'], ['보라', '#7a5aa8']];
const WALLS = [['통나무', C.log], ['크림', C.plaster], ['빨강', '#c0392f'], ['초록', '#2f6d4f'], ['파랑', '#3f6ea5']];
const ROOFS = [['진빨강', C.redDeep], ['청록', '#3d6f80'], ['갈색', '#7a4a2e'], ['초록', C.fir], ['보라', '#6a4a8a']];
const YES = [['있음', true], ['없음', false]], NO = [['없음', false], ['있음', true]];
const col = (key, label, def = ACCENTS[0][1], colors = ACCENTS) => ({ key, label, def, colors });
const opt = (key, label, choices) => ({ key, label, def: choices[0][1], choices });
const houseParts = (wall, roof, door) => [col('wall', '벽', wall, WALLS), col('roof', '지붕', roof, ROOFS), col('door', '문', door), opt('chimney', '굴뚝', YES)];
const KINDS = {
  cabin: { name: '통나무집', house: HOUSES.cabin, top: 6.4, lamp: [3.2, 2.2], legacy: 'door', parts: houseParts(C.log, C.redDeep, '#c0392f') },
  cottage: { name: '오두막', house: HOUSES.cottage, top: 6, lamp: [3, 2.2], legacy: 'roof', parts: houseParts(C.plaster, '#3d6f80', '#2f6d4f') },
  workshop: { name: '산타 작업장', house: HOUSES.workshop, top: 7, lamp: [3.6, 2.4], legacy: 'wall', parts: houseParts('#c0392f', '#7a4a2e', '#2f6d4f') },
  tree: { name: '트리', cross: true, sway: 0.4, top: 10.4, glow: true, pick: ['top'],
    parts: [col('main', '구슬'), opt('top', '꼭대기', [['별', 'star'], ['눈송이', 'flake'], ['하트', 'heart']]), opt('garland', '금줄', YES), opt('snow', '쌓인 눈', NO)] },
  fir: { name: '전나무', cross: true, sway: 0.5, top: 8, grow: 0.2,
    parts: [opt('snow', '쌓인 눈', [['많이', 'much'], ['조금', 'little'], ['없음', 'none']]), opt('shade', '잎', [['짙게', 'dark'], ['밝게', 'light']])] },
  snowman: { name: '눈사람', top: 4.4, grow: 0.15,
    parts: [col('main', '목도리'), opt('hat', '모자', [['중절모', 'top'], ['털모자', 'beanie'], ['없음', 'none']]), opt('face', '표정', [['웃음', 'smile'], ['윙크', 'wink'], ['무표정', 'dot']])] },
  lamp: { name: '가로등', cross: true, sway: 0.15, top: 5.4, glow: true, lamp: [0.4, 3.9], parts: [col('main', '줄무늬')] },
  gifts: { name: '선물 더미', top: 2.8,
    parts: [col('main', '큰 상자'), col('ribbon', '리본', C.gold, [['금색', C.gold], ['크림', C.cream], ['빨강', '#c0392f'], ['파랑', '#3f6ea5']]), opt('count', '개수', [['세 개', 3], ['두 개', 2]])] },
  reindeer: { name: '루돌프', top: 4.6,
    parts: [col('main', '담요'), col('nose', '코', '#e0453c', [['빨강', '#e0453c'], ['갈색', '#5a3a22'], ['금색', C.gold]]), opt('bell', '방울', YES)] },
  santa: { name: '산타', top: 4.2, parts: [col('main', '옷'), opt('beard', '수염', [['짧게', 'short'], ['길게', 'long']]), opt('sack', '선물 자루', YES)] },
  sleigh: { name: '썰매', top: 2.8, parts: [col('main', '몸체'), opt('load', '짐', [['선물과 자루', 'gifts'], ['자루만', 'sack'], ['비움', 'none']])] },
  fence: { name: '울타리', top: 2.2, parts: [opt('wood', '나무', [['짙게', 'dark'], ['밝게', 'light']]), opt('snow', '쌓인 눈', YES)] },
  sign: { name: '표지판', cross: 'half-front', top: 4.4, parts: [col('main', '판'), opt('shape', '모양', [['화살표', 'arrow'], ['네모', 'board']])] },
  drift: { name: '눈 더미', top: 3, grow: 0.25, parts: [] },
  mailbox: { name: '우체통', top: 5.2, hidden: true, parts: [col('main', '통'), opt('flag', '깃발', YES)] },                 // 우체통은 편지가 모이는 곳으로만 고른다
  teddy: { name: '테디베어', top: 4.6,
    parts: [col('main', '털', '#a8703f', [['갈색', '#a8703f'], ['크림', '#e3c9a0'], ['초코', '#6e4a30'], ['흰색', '#f1e9da'], ['분홍', '#e2a3a0']]), col('ribbon', '리본'), opt('hat', '산타 모자', YES)] },
  gingerbread: { name: '진저브레드', top: 4, scale: 1.4, parts: [col('main', '리본')] },
  horse: { name: '나무 목마', top: 3.9, scale: 1.5, parts: [col('main', '갈기')] },
  well: { name: '우물', top: 4.6, scale: 1.3, parts: [col('main', '지붕')] },
  globe: { name: '스노우볼', top: 3.8, scale: 1.7, parts: [col('main', '받침')] },
  cake: { name: '케이크', top: 3.2, scale: 1.5, parts: [col('main', '크림')] },
  gingerhouse: { name: '과자집', house: HOUSES.ginger, top: 6.2, lamp: [3, 2.2], parts: [col('door', '문')] },
  chimney: { name: '굴뚝 산타', top: 4, scale: 1.3, parts: [col('main', '바지')] },
  candycane: { name: '지팡이 사탕', top: 4.2, scale: 1.3, parts: [col('main', '줄무늬')] },
  cocoa: { name: '코코아', top: 3.2, scale: 1.5, parts: [col('main', '컵')] },
  cat: { name: '고양이', top: 4.4, scale: 1.35, parts: [col('fur', '털', '#f1e9da', [['흰색', '#f1e9da'], ['치즈', '#e8a35a'], ['회색', '#a3a8b3'], ['갈색', '#a8703f']]), col('main', '목도리')] },
  dog: { name: '강아지', top: 4.4, scale: 1.35, parts: [col('fur', '털', '#c79a63', [['갈색', '#c79a63'], ['크림', '#ead9bd'], ['흰색', '#f1e9da'], ['회색', '#a3a8b3']]), col('main', '목도리')] },
  penguin: { name: '펭귄', top: 4, scale: 1.4, parts: [col('main', '목도리')] },
  lollipop: { name: '막대사탕', top: 4.5, scale: 1.4, parts: [col('main', '사탕')] },
  postoffice: { name: '산타 우체국', house: HOUSES.post, top: 8, lamp: [3.4, 2.6], parts: [], hidden: true },      // 팔레트에는 없다: 마을마다 하나씩 서 있다
};
// 고른 값에 기본값을 채운다. 예전에 저장한 색 한 가지(legacy)는 해당 부분으로 옮긴다.
const lookFor = (kind, look = null, legacy = null) => {
  const K = KINDS[kind], L = {};
  for (const part of K.parts) L[part.key] = look && part.key in look ? look[part.key] : part.def;
  if (legacy && !look) { const key = K.legacy || 'main'; if (key in L) L[key] = legacy; }
  return L;
};
const houseSpec = (K, L) => { const wall = L.wall ?? K.house.wall; return { ...K.house, wall, logs: wall === C.log, roof: L.roof ?? K.house.roof, door: L.door ?? K.house.door, wreath: L.wreath, chimney: L.chimney, trim: wall === C.plaster ? C.red : C.cream }; };


// ---- 화면 밖에서 쓰는 그림: 팔레트의 조각, 큰 단추의 그림, 붉은 종이 -------------------------------------------------
const artOf = (kind, look) => { const L = lookFor(kind, look); return kind === 'drift' ? [driftPts(6, 2.5), paintDrift] : DRAWN[kind](L); };
export const pieceThumb = (kind, look, px) => { const K = KINDS[kind]; if (K.house) return houseThumb(houseSpec(K, lookFor(kind, look)), px); const [pts, paint] = artOf(kind, look), box = P2.bbox(pts); return P2.printCard(pts, { paint, pxPerUnit: px / Math.max(box.w, box.h), seed: 5 }).canvas; };
const ICONS = {
  // 네컷 편지: 봉투에서 만화 칸이 삐죽 나와 있다
  letter: () => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.warmWhite); D.rect(g, -1.02, 1.1, 2.04, 1.8, 0.1);
    g.fillStyle = ink(C.gold, 'print'); D.rect(g, -0.84, 2.02, 0.76, 0.66, 0.06);
    g.fillStyle = ink(C.blue, 'print'); D.rect(g, 0.08, 2.02, 0.76, 0.66, 0.06);
    g.fillStyle = ink(C.cream); D.rect(g, -1.5, 0, 3.0, 1.85, 0.14);
    g.fillStyle = ink('#d3bf98', 'print'); D.poly(g, [[-1.5, 1.85], [0, 0.78], [1.5, 1.85], [1.5, 1.66], [0, 0.58], [-1.5, 1.66]]);
    g.fillStyle = ink(C.red, 'print'); D.ell(g, 0, 0.62, 0.27, 0.25);
  }, { w: 3.2, h: 3.0, name: 'letter-icon' }),
  // 공유: 접어서 날리는 종이비행기
  plane: () => P2.drawnPiece((g, ink) => {
    g.fillStyle = ink(C.cream); D.poly(g, [[-1.6, 1.3], [1.7, 2.5], [0.3, 0.1]]);
    g.fillStyle = ink('#d3bf98'); D.poly(g, [[-1.6, 1.3], [1.7, 2.5], [-0.3, 0.9]]);
    g.fillStyle = ink('#bfa87c', 'print'); D.poly(g, [[-0.3, 0.9], [1.7, 2.5], [-0.12, 0.34]]);
  }, { w: 3.4, h: 2.6, name: 'plane-icon' }),
};
export const iconCanvas = (name, px) => { const [pts, paint] = ICONS[name](), box = P2.bbox(pts); return P2.printCard(pts, { paint, pxPerUnit: px / Math.max(box.w, box.h), seed: 5 }).canvas; };
export const paperRedUrl = () => P2.paperSheet({ size: 256, color: C.red, seed: 9 }).toDataURL();
// 25일 전 봉투의 만화 자리에 놓는 뜻 없는 색 조각
export const mosaicUrl = (seed) => {
  const c = document.createElement('canvas'), g = c.getContext('2d'), r = P2.rng(seed); c.width = c.height = 6;
  for (let i = 0; i < 36; i++) { g.fillStyle = ['#f6d9c9', '#f3e3a8', '#cfe3f2', '#d9d2f0', '#cfe8d6', '#f1ece2'][(r() * 6) | 0]; g.fillRect(i % 6, (i / 6) | 0, 1, 1); }
  return c.toDataURL();
};

const part = (p, pick) => ({ key: p.key, label: p.label, swatch: Boolean(p.colors), options: (p.colors || p.choices).map(([label, value]) => ({ label, value })), pick });
export const PIECE_CATALOG = Object.fromEntries(Object.entries(KINDS).filter(([kind]) => kind !== 'postoffice').map(([kind, K]) => [kind, {
  name: K.name, defaultLook: lookFor(kind),
  parts: K.parts.map((p) => part(p, K.pick ? K.pick.includes(p.key) : Boolean(p.colors))),   // pick: 친구가 조각을 놓을 때 고르는 부분
}]));
export const PALETTE_KINDS = Object.keys(KINDS).filter((kind) => !KINDS[kind].hidden);
const MAINS = { tree: 1.75, snowman: 3.4, mailbox: 2.8, teddy: 3.2, santa: 3.4 };   // 편지가 모이는 곳과 크기: 마을에서 가장 눈에 띄게 키운다
const SIZE_SCALE = { SMALL: 0.8, MEDIUM: 1, LARGE: 1.3 };
const MAIN = { x: 0, z: 10 };                                         // 화면 가운데 앞쪽: 뒤의 집과 조각을 가리지 않는 빈 눈밭
const at = (z, off) => pathX(z) + off;
// 기본 풍경: 마을마다 같은 자리에 세운다. 주인이 옮긴 조각만 key별로 서버에 저장한다(setScenery). key는 서버에 남으므로 바꾸지 않는다
const STARTERS = [
  ['cabin-1', 'cabin', at(-16, -7.5), -16, 0.3], ['workshop', 'workshop', at(-9, 8.5), -10, -0.35], ['cottage', 'cottage', at(-3, -7), -4, 0.4], ['cabin-2', 'cabin', at(2, 8), 2, -0.3],
  ['lamp-1', 'lamp', at(-14, 2.9), -14], ['lamp-2', 'lamp', at(-2, 2.9), -1], ['sign', 'sign', at(3.5, -1.2), 3.5], ['santa', 'santa', at(-7, 3.4), -5.5], ['sleigh', 'sleigh', at(-6, 7), -3],
  ['fence', 'fence', -8.2, 0.6, 0.4], ['fir-1', 'fir', -17, -19], ['fir-2', 'fir', 15, -20], ['fir-3', 'fir', -18, -6], ['drift-1', 'drift', -14, 3], ['drift-2', 'drift', 17, -14],
].map(([starter, kind, x, z, yaw], i) => ({ starter, kind, x, z, yaw: yaw ?? null, seed: 100 + i * 7 }));
const seedOf = (id) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h >>> 0) % 1e6; };
const wrapYaw = (y) => Math.atan2(Math.sin(y), Math.cos(y));

// ---- 마을 하나: host 안에 캔버스를 두고, 화면 조작은 events로 알린다 ------------------------------------------------
export function createVillageWorld(host, events) {
  // 하네스는 창에 바로 이벤트를 단다. 마을을 닫을 때 떼어 내도록 그동안 단 것을 적어 둔다.
  const added = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); added.push([target, type, fn, opts]); };
  const realAdd = window.addEventListener, realDocAdd = document.addEventListener;
  window.addEventListener = function (type, fn, opts) { added.push([window, type, fn, opts]); return realAdd.call(this, type, fn, opts); };
  document.addEventListener = function (type, fn, opts) { added.push([document, type, fn, opts]); return realDocAdd.call(this, type, fn, opts); };
  try {
    H = createHarness({
      ground: C.snow, stock: '#eef1f6', view: { pitch: 47, dist: 66, target: [0, 1.5, -6] }, bounds: { x0: -96, x1: 96, z0: -96, z1: 64 },
      light: { key: '#fbf0e0', fill: '#a4bbe0', sky: '#f2f5ff', ground: '#aab6d0', leak: '#6c84b0', distance: 140 },
      lens: { haze: '#aab4c8', aoTint: '#3a4a78', shadowTint: '#1c2a50', greenDesat: 0.1, edgeLineColor: '#9aa6c0', focusBand: 0.46, nearGain: 0.4 },   // 선명한 띠를 넓히고 가까운 쪽 흐림을 줄인다: 크게 세운 편지 모이는 곳의 머리까지 또렷하게
      moods: { ...MOODS, eve: EVE, night: NIGHT }, mood: 'eve', autoOpen: false,
    });
    return build(host, events, on, () => {
      for (const [target, type, fn, opts] of added) target.removeEventListener(type, fn, opts);
    });
  } finally {
    window.addEventListener = realAdd; document.addEventListener = realDocAdd;
  }
}

function build(host, events, on, removeListeners) {
  const mine = H, canvas = H.renderer.domElement;
  host.prepend(canvas);
  const badges = document.createElement('div'); badges.className = 'village-badges'; host.append(badges);

  // ---- 바닥: 눈밭, 다져진 길, 썰매 자국, 발자국 -------------------------------------------------------------------
  H.printGround(({ g, ppu, X, Z, rnd, washes, torn, band, ribbon, drifts }) => {
    washes([C.snowShade, C.snowShade, '#f6f8fc', C.snowBlue]);
    torn(band(pathX, (z) => 1.9 + Math.sin(z * 0.5) * 0.18), C.lane, 'rgba(255,255,255,0.85)');
    for (const sd of [-1, 1]) ribbon((z) => pathX(z) + sd * 2.15, 0.4, P2.rgba(C.snowBlue, 0.4), undefined, undefined, 0.15);
    for (const sd of [-0.5, 0.5]) ribbon((z) => pathX(z) + sd, 0.1, P2.rgba('#8fa2c4', 0.55), undefined, undefined, 0.05);
    for (let z = H.bounds.z0; z < H.bounds.z1; z += 0.9) {              // 길 가장자리의 발자국
      const x = pathX(z) + 1.1 + (Math.round(z / 0.9) % 2 ? 0.28 : -0.28);
      g.fillStyle = P2.rgba('#8fa2c4', 0.5); g.beginPath(); g.ellipse(X(x), Z(z), 0.13 * ppu, 0.2 * ppu, 0.3, 0, 7); g.fill();
    }
    drifts((x, y) => {                                                   // 눈 그늘과 반짝임
      if (rnd() < 0.6) { g.strokeStyle = P2.rgba('#9fb0cc', 0.55); g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, 4 + rnd() * 5, 3.5, 5.6); g.stroke(); }
      else { g.fillStyle = P2.rgba('#ffffff', 0.9); g.beginPath(); g.arc(x, y, 1.4 + rnd(), 0, 7); g.fill(); }
    });
  });

  // 연기와 불빛은 개수가 정해져 있어야 해서, 빈 자리를 미리 만들어 두고 조각에 빌려준다
  const IDLE = new THREE.Object3D(); IDLE.rotation.x = Math.PI / 2;      // 누운 물체: 연기가 나지 않는다
  const SMOKE = Array.from({ length: 8 }, () => ({ object: IDLE, offset: [0, 0, 0] }));
  const LAMP_SLOTS = 12;
  for (let i = 0; i < LAMP_SLOTS; i++) H.lamp(0, -40, 0, 0, 11);
  const lampUsed = new Array(LAMP_SLOTS).fill(false);

  // 조각: { id, kind, x, z, seed, h, light, top, look, size, main, pending, letter, starter, base }. letter는 친구가 보낸 편지의 조각이다.
  // starter는 처음부터 있던 조각의 key이고 base는 그 기본 자리다. 한 조각은 main, letter, starter 가운데 하나만 갖는다
  const pieces = [];
  // 낮과 밤은 지금 시각을 따른다: 오전 6시부터 오후 6시 전까지 낮, 그 밖은 불 켜진 저녁. 주소 끝에 ?hour=19처럼 붙이면 그 시각으로 본다
  const hourNow = () => { const h = new URLSearchParams(location.search).get('hour'); return h === null ? new Date().getHours() : Number(h); };
  const isDay = () => { const h = hourNow(); return h >= 6 && h < 18; };
  const isNight = () => { const h = hourNow(); return h >= 21 || h < 6; };   // 오후 9시부터 오전 6시 전까지는 저녁보다 어두운 밤이다
  let selected = null, up = true, dayK = isDay() ? 1 : 0, nightK = isNight() ? 1 : 0, mode = 'view', pending = null, ready = false, disposed = false;
  let life = null;
  const lightPos = (p) => { const [f, y] = KINDS[p.kind].lamp, yaw = p.h.group.rotation.y; return [p.x + Math.sin(yaw) * f, y, p.z + Math.cos(yaw) * f]; };
  const applyMood = () => {
    if (H.lampLights) { if (nightK > 0) H.mixMood('eve', 'night', nightK); else H.mixMood('eve', 'day', dayK); }
    life?.setNight((1 - dayK) * 0.6 + nightK * 0.4);
    host.dataset.light = nightK > 0.5 ? 'night' : dayK > 0.5 ? 'day' : 'eve';   // 화면의 반투명 단추가 어두운 밤에 바탕을 진하게 하도록 알린다
  };

  function addPiece({ id = null, kind, x, z, yaw = null, seed = (Math.random() * 1e6) | 0, look = null, size = 1, main = false, letter = false, starter = null }) {
    const K = KINDS[kind], L = lookFor(kind, look), r = P2.rng(seed + 17), scale = size * (K.scale || 1) * (1 + (K.grow ? (r() - 0.5) * 2 * K.grow : 0));   // scale: 소품은 마을에서 너무 작지 않게 키워 세운다
    let h;
    if (K.house) {
      const node = houseNode(houseSpec(K, L), seed, x, z);
      h = H.popup(null, null, { node, height: K.house.wallH + K.house.roofH, x, z, yaw: yaw ?? (r() - 0.5) * 0.6, scale });
      const slot = node.userData.chimney ? SMOKE.findIndex((s) => s.object === IDLE) : -1;
      if (slot >= 0) SMOKE[slot] = node.userData.chimney;
      h.smoke = slot;
    } else if (kind === 'drift') {
      const w = 5 + r() * 2;
      h = H.popup(driftPts(w, w * 0.42), paintDrift, { x, z, yaw, cross: 'quarter', angle: 125, scale, effects: 1 });
    } else if (SOLIDS[kind]) {                                             // 통으로 세우는 입체 소품
      h = H.popup(null, null, { node: SOLIDS[kind](L, seed, x, z), height: K.top, x, z, yaw: yaw ?? (r() - 0.5) * 0.5, scale });
    } else {
      const [pts, paint] = DRAWN[kind](L);
      h = H.popup(pts, paint, { x, z, yaw, cross: K.cross || false, sway: K.sway || 0, scale, effects: 1, res: Math.max(1, scale * scale) });   // 키운 조각은 그만큼 촘촘하게 찍는다 (하네스가 크기로 한 번 나누므로 제곱)
    }
    if (K.house || K.glow) H.glowing(h.group);
    const p = { id, kind, x, z, seed, h, light: -1, top: K.top * scale, look: L, size, main, letter, starter, base: null, pending: false, fresh: 0, badge: null };
    h.group.userData.piece = p;
    if (K.lamp) {
      p.light = lampUsed.indexOf(false);
      if (p.light >= 0) lampUsed[p.light] = true;
    }
    pieces.push(p);
    syncLight(p);
    return p;
  }
  function syncLight(p) {
    const L = H.lampLights?.[p.light];
    if (!L) return;
    L.position.set(...lightPos(p)); L.userData.k = KINDS[p.kind].house ? 1 : 0.7;
  }
  // 조각이 바닥에서 차지하는 반지름: 다른 조각이 이 안으로 들어오지 못한다
  function body(p) { const K = KINDS[p.kind]; return (K.house ? Math.max(K.house.w, K.house.post ? K.house.d : 0) * 0.52 : p.kind === 'sleigh' || p.kind === 'reindeer' || p.kind === 'fence' ? 2.3 : 1.25) * (p.size || 1) * (K.scale || 1); }
  const clampArea = (x, z) => [Math.min(AREA.x1, Math.max(AREA.x0, x)), Math.min(AREA.z1, Math.max(AREA.z0, z))];
  // (x, z)에 가장 가까우면서 다른 조각과 겹치지 않는 자리. 못 찾으면 null
  function clearSpot(p, x, z) {
    [x, z] = clampArea(x, z);
    for (let pass = 0; pass < 8; pass++) {
      let hit = false;
      for (const q of pieces) {
        if (q === p) continue;
        const need = body(p) + body(q), dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz);
        if (d >= need) continue;
        hit = true; const k = d > 0.001 ? (need + 0.02) / d : 0;         // 겹친 조각의 바깥 테두리까지 밀어낸다
        [x, z] = clampArea(k ? q.x + dx * k : q.x + need + 0.02, k ? q.z + dz * k : q.z);
      }
      if (!hit) return [x, z];
    }
    return null;
  }
  function moveTo(p, x, z) {
    // 겹치는 자리로는 가지 않는다. 손가락 자리가 막혔으면 테두리로 밀어내거나, 가로나 세로로만 미끄러진다.
    // 처음부터 겹쳐 있던 조각은 멀어지는 쪽으로는 움직일 수 있다.
    const fine = ([nx, nz]) => pieces.every((q) => { if (q === p) return true; const need = body(p) + body(q), dn = Math.hypot(nx - q.x, nz - q.z); return dn >= need || dn >= Math.hypot(p.x - q.x, p.z - q.z); });
    const spot = [clampArea(x, z), clearSpot(p, x, z), clampArea(x, p.z), clampArea(p.x, z)].find((c) => c && fine(c));
    if (spot) placeAt(p, spot[0], spot[1]);
  }
  // 겹침을 따지지 않고 그 자리에 둔다. 서버에 저장된 배치를 되살릴 때 쓴다
  function placeAt(p, x, z) {
    p.x = x; p.z = z;
    p.h.group.position.set(p.x, 0.02 + (p.z - H.bounds.z0) * 0.0006, p.z); p.h.x = p.x; p.h.z = p.z;
    syncLight(p);
  }
  const leaving = [];                                                    // 눕는 중인 조각: 다 누우면 치운다
  function removePiece(p) {
    if (p.badge) { p.badge.remove(); p.badge = null; }
    pieces.splice(pieces.indexOf(p), 1);
    if (selected === p) select(null);
    if (p.h.smoke >= 0) SMOKE[p.h.smoke] = { object: IDLE, offset: [0, 0, 0] };
    if (p.light >= 0) { lampUsed[p.light] = false; const L = H.lampLights?.[p.light]; if (L) { L.userData.k = 0; L.intensity = 0; } }
    H.fold(p.h, false, 0);
    leaving.push({ p, t: 1.0 });
  }
  function disposePiece(p) {
    p.h.group.removeFromParent();
    const i = H.hinges.indexOf(p.h); if (i >= 0) H.hinges.splice(i, 1);
    p.h.group.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } });
  }

  // ---- 둘레: 꾸미는 자리 밖을 채우는 전나무 숲과 눈 더미 (움직이지 않는다) --------------------------------------------
  // 마을이 먼저 보인 뒤에 세운다: 하나씩 내어 주면 맨 아래의 불러오기가 화면을 그리는 사이사이에 받아 일으킨다
  // 둘레 전나무는 도장 석 장으로 찍은 같은 나무다. 한 그루씩 그리면 그림자까지 프레임마다 수천 번을 그리게 되어 휴대폰이 달아오른다.
  // 나무는 장면 밖(grove)에 세워 움직임만 계산하고, 같은 도장의 같은 종이 장끼리 묶어 한 번에 그린다
  const grove = new THREE.Group(), groveTrees = [], groveDraws = [], groveDrifts = [];
  const groveSeen = new THREE.Frustum(), _pv = new THREE.Matrix4();
  const SHADOW_REACH = 3.5;                                              // 낮게 뜬 저녁 해(27도)에 그림자가 키의 두 배까지 눕는다: 나무와 그림자가 닿는 반지름을 키의 몇 배로 잡는다
  const GROVE_ROWS = [], GROVE_COLS = [];
  for (let gz = -74; gz <= 40; gz += 5) GROVE_ROWS.push(gz);
  for (let gx = -72; gx <= 72; gx += 5) GROVE_COLS.push(gx);
  function plantFir(h, stamp, height) {
    const sheets = []; h.group.traverse((o) => { if (o.isMesh) sheets.push(o); });
    grove.add(h.group);                                                  // 장면에서 빼낸다: 아래 묶음이 대신 그린다
    groveDraws[stamp] ??= sheets.map((sheet) => {
      const draw = new THREE.InstancedMesh(sheet.geometry, sheet.material, GROVE_ROWS.length * GROVE_COLS.length);
      draw.count = 0; draw.frustumCulled = false; draw.castShadow = draw.receiveShadow = true; draw.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      H.scene.add(draw); return draw;
    });
    groveTrees.push({ h, sheets, draws: groveDraws[stamp], reach: new THREE.Sphere(new THREE.Vector3(h.x, 0, h.z), height * SHADOW_REACH) });
  }
  // 화면에도, 화면에 드는 그림자에도 닿지 않는 나무는 계산하지도 그리지도 않는다. 카메라를 놓은 뒤에 불러야 한다
  function drawGrove(camera) {
    groveSeen.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const draws of groveDraws) for (const draw of draws || []) draw.count = 0;
    for (const t of groveTrees) {
      if (!groveSeen.intersectsSphere(t.reach)) continue;
      t.h.group.updateMatrixWorld();
      const slot = t.draws[0].count;
      for (let i = 0; i < t.sheets.length; i++) { t.draws[i].setMatrixAt(slot, t.sheets[i].matrixWorld); t.draws[i].count = slot + 1; }
    }
    for (const draws of groveDraws) for (const draw of draws || []) draw.instanceMatrix.needsUpdate = true;
    for (const d of groveDrifts) d.h.group.visible = groveSeen.intersectsSphere(d.reach);   // 눈 더미는 저마다 다른 그림이라 묶지 못한다: 닿지 않는 것만 건너뛴다
  }
  function* plantAround() {
    const rnd = P2.rng(404), firArt = DRAWN.fir(lookFor('fir')), firH = P2.bbox(firArt[0]).h;
    const stamps = [0, 1, 2].map(() => H.printed(firArt[0], firArt[1], { cross: true, res: 0.75 }));
    const inArea = (x, z, m) => x > AREA.x0 - m && x < AREA.x1 + m && z > AREA.z0 - m && z < AREA.z1 + m;
    for (const gz of GROVE_ROWS) for (const gx of GROVE_COLS) {
      const x = gx + (rnd() - 0.5) * 3, z = gz + (rnd() - 0.5) * 3, pick = rnd(), s = 0.8 + rnd() * 0.5;
      if (inArea(x, z, 2.5) || pathDist(x, z) < 3.2) continue;
      if (pick < 0.62) { const stamp = Math.floor(rnd() * 3), h = H.popup(firArt[0], null, { materials: stamps[stamp], cross: true, x, z, scale: s, sway: 0.5 }); plantFir(h, stamp, firH * s); yield h; }
      else if (pick < 0.8) {
        const w = 4.5 + rnd() * 3, h = H.popup(driftPts(w, w * 0.4), paintDrift, { x, z, cross: 'quarter', angle: 125, res: 0.75 });
        groveDrifts.push({ h, reach: new THREE.Sphere(new THREE.Vector3(x, 0, z), w / 2 + w * 0.4 * SHADOW_REACH) }); yield h;
      }
    }
  }

  // ---- 뒷장: 종이 산과 종이 하늘 (시점을 낮춰 "하늘 보기"를 할 때 보인다) ----------------------------------------------
  const sky = { eve: null, day: null, night: null };
  {
    const peak = (seed) => P2.drawnPiece((g, ink) => {
      const r = P2.rng(seed), a = -1.2 + r() * 0.8, b = 1.1 + r() * 0.9, h1 = 3.2 + r() * 0.8, h2 = 2.3 + r() * 0.8;
      g.fillStyle = ink('#7f8db4'); D.poly(g, [[-5, 0], [a - 2.4, h1 * 0.45], [a, h1], [a + 1.4, h1 * 0.62], [b, h2], [b + 2.2, h2 * 0.4], [5, 0]]);
      g.fillStyle = ink(C.white); D.poly(g, [[a - 0.95, h1 * 0.78], [a, h1], [a + 0.75, h1 * 0.8], [a + 0.3, h1 * 0.7], [a - 0.2, h1 * 0.76], [a - 0.55, h1 * 0.68]]);
      D.poly(g, [[b - 0.6, h2 * 0.8], [b, h2], [b + 0.7, h2 * 0.78], [b + 0.2, h2 * 0.7], [b - 0.25, h2 * 0.74]]);
    }, { w: 10, h: 4.2, name: 'peak' });
    const arts = [11, 23, 37].map(peak), r = P2.rng(77);
    for (let i = 0; i < 9; i++) { const [pts, paint] = arts[i % 3]; H.popup(pts, paint, { x: -128 + i * 32 + (r() - 0.5) * 8, z: -86 - (i % 2) * 5, yaw: 0, scale: 7 + r() * 3, res: 0.75 }); }
    // 하늘: 맨 뒤에 세운 큰 종이 한 장. 저녁 하늘 위에 낮 하늘을 겹쳐 두고, 낮/저녁에 맞춰 비친다
    const paintSky = (day) => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), rr = P2.rng(day ? 5 : 9);
      const grad = g.createLinearGradient(0, 0, 0, 512);
      for (const [t, col] of day ? [[0, '#6f9fdc'], [0.6, '#b9d6f2'], [1, '#eef5fc']] : [[0, '#141a44'], [0.45, '#3b3f86'], [0.78, '#a36a9c'], [1, '#f3b48e']]) grad.addColorStop(t, col);
      g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
      if (day) { g.fillStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 9; i++) { const x = rr() * 1024, y = 150 + rr() * 220, w = 50 + rr() * 60; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + (k - 1.5) * w * 0.45, y - (k % 2) * 8, w * 0.42, w * 0.2, 0, 0, 7); g.fill(); } } }
      else {
        for (let i = 0; i < 260; i++) { const y = rr() * 380; g.fillStyle = `rgba(255,250,235,${0.35 + rr() * 0.6})`; g.beginPath(); g.arc(rr() * 1024, y, 0.5 + rr() * 1.3, 0, 7); g.fill(); }
        g.fillStyle = 'rgba(255,244,214,0.18)'; g.beginPath(); g.arc(640, 170, 44, 0, 7); g.fill();
        g.fillStyle = '#fff4d6'; g.beginPath(); g.arc(640, 170, 26, 0, 7); g.fill();
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    // 밤하늘: 노을 없이 짙은 남색에 별만 남긴다. 저녁 하늘 위에 겹쳐 두고 밤에만 비친다
    const paintNight = () => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), rr = P2.rng(9);
      const grad = g.createLinearGradient(0, 0, 0, 512);
      for (const [t, col] of [[0, '#070a22'], [0.55, '#111a48'], [1, '#22306c']]) grad.addColorStop(t, col);
      g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
      for (let i = 0; i < 260; i++) { const y = rr() * 380; g.fillStyle = `rgba(255,250,235,${0.45 + rr() * 0.55})`; g.beginPath(); g.arc(rr() * 1024, y, 0.5 + rr() * 1.3, 0, 7); g.fill(); }   // 저녁 하늘과 같은 씨앗: 별이 같은 자리에 남는다
      g.fillStyle = 'rgba(214,226,255,0.2)'; g.beginPath(); g.arc(640, 170, 48, 0, 7); g.fill();
      g.fillStyle = '#eef3ff'; g.beginPath(); g.arc(640, 170, 26, 0, 7); g.fill();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(640, 170), new THREE.MeshBasicMaterial({ map: paintNight(), transparent: true, opacity: nightK, fog: false }));
      m.position.set(0, 70, -99.75); m.visible = nightK > 0; H.scene.add(m); sky.night = m;
    }
    for (const key of ['eve', 'day']) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(640, 170), new THREE.MeshBasicMaterial({ map: paintSky(key === 'day'), transparent: key === 'day', opacity: key === 'day' ? 0 : 1, fog: false }));
      m.position.set(0, 70, key === 'day' ? -99.5 : -100); H.scene.add(m); sky[key] = m;
    }
  }

  // ---- 살아 있는 것: 내리는 눈과 굴뚝 연기 --------------------------------------------------------------------------
  life = createLife({ scene: H.scene, camera: H.camera, heroHeight: H.heroHeight, seed: 41, wind: [0.9, 0.3] });
  life.fallers({ count: 110, cut: 'flake', colors: ['#ffffff', '#eef3fb'], size: [0.1, 0.17], fall: [0.3, 0.55], sway: 0.4, land: 6 });
  life.puffs({ at: SMOKE, perEmitter: 3, life: 4.5, rise: 0.45, size: [0.2, 0.45], colors: ['#eef1f6', '#dfe5ee'], night: 1 });
  life.setNight(0.6); life.reset(H.target);
  H.onRestart(() => life.reset(H.target));

  // ---- 고르기: 편집 중에는 주인이, 놓는 중에는 친구가 조각을 고른다 ---------------------------------------------------
  const canTouch = (p) => p === pending || (mode === 'edit' && (p.letter || p.starter !== null));
  const canTurn = (p) => canTouch(p) || (p.main && mode === 'edit');   // 편지가 모이는 곳: 자리는 고정이고 방향만 돌린다
  const yawDeg = (p) => { const d = Math.round(p.h.group.rotation.y * 180 / Math.PI) % 360; return d > 180 ? d - 360 : d < -180 ? d + 360 : d; };
  const targetOf = (p) => (p.main ? 'main' : p === pending ? 'pending' : p.starter ?? p.id);
  function select(p) {
    if (p && !canTurn(p)) p = null;
    if (selected === p) return;
    selected = p;
    events.onSelect(p ? { target: targetOf(p), kind: p.kind, yawDeg: -yawDeg(p) } : null);   // 오른쪽으로 밀면 시계 방향
  }

  const _v = new THREE.Vector3();
  const screenOf = (p, lift) => { const b = canvas.getBoundingClientRect(); _v.set(p.x, p.top + lift, p.z).project(H.camera); return [b.left + (_v.x * 0.5 + 0.5) * b.width, b.top + (-_v.y * 0.5 + 0.5) * b.height]; };
  let mainLabel = null, hereLabel = '';
  H.onStep((time, dt) => {
    life.update(dt, H.target);
    const dayGoal = isDay() ? 1 : 0;                                     // 오후 6시가 되면 보고 있는 중에도 저녁으로 넘어간다
    if (dayK !== dayGoal) { dayK = Math.abs(dayGoal - dayK) < dt / 1.2 ? dayGoal : dayK + Math.sign(dayGoal - dayK) * dt / 1.2; applyMood(); }
    const nightGoal = isNight() ? 1 : 0;                                 // 오후 9시가 되면 저녁에서 밤으로 넘어간다
    if (nightK !== nightGoal) { nightK = Math.abs(nightGoal - nightK) < dt / 1.2 ? nightGoal : nightK + Math.sign(nightGoal - nightK) * dt / 1.2; applyMood(); }
    for (let i = leaving.length - 1; i >= 0; i--) if ((leaving[i].t -= dt) <= 0) disposePiece(leaving.splice(i, 1)[0].p);
    for (const p of pieces) {                                            // 편지 수와 "여기에 놓였어요" 표시
      if (p.fresh > 0) p.fresh -= dt;
      const here = p.fresh > 0, show = here || (p.main && mainLabel !== null && mode !== 'create'), label = here ? hereLabel : mainLabel;
      if (show && !p.badge) { p.badge = document.createElement('div'); badges.append(p.badge); }
      if (p.badge) { if (p.badge.textContent !== label) p.badge.textContent = label; p.badge.classList.toggle('here', here); p.badge.classList.toggle('mail', !here); }   // 글이 없는 표시(주인이 편지함에서 고른 조각)도 모양이 정해지게 글과 따로 맞춘다
      if (!show && p.badge) { p.badge.remove(); p.badge = null; }
      if (p.badge) { const [x, y] = screenOf(p, here || p.main ? -p.top : 0.3); p.badge.style.left = `${x}px`; p.badge.style.top = `${y}px`; }
    }
  });
  // ---- 카메라: 빈 곳을 끌면 마을이 따라 움직이고, 휠·두 손가락으로 가까이/멀리 본다 ------------------------------
  const ZOOM = { min: 40, max: 120, start: 76 }, cam = { dist: ZOOM.start, x: H.target.x, z: H.target.z + 5, pitch: 47, now: 47 };   // pitch: 47도 내려다보기, 17도 하늘 보기
  const home = { x: cam.x, z: cam.z, dist: cam.dist };
  const zoomBy = (k) => { cam.dist = Math.min(ZOOM.max, Math.max(ZOOM.min, cam.dist * k)); };
  const panBy = (dx, dz) => { cam.x = Math.min(AREA.x1 - 6, Math.max(AREA.x0 + 6, cam.x + dx)); cam.z = Math.min(AREA.z1 - 4, Math.max(AREA.z0 + 8, cam.z + dz)); };
  const VIEWS = [47, 30, 16];   // 시점 단추: 내려다보기, 비스듬히, 하늘까지
  const tiltBy = (dy) => { cam.pitch = Math.min(58, Math.max(14, cam.pitch + dy * 0.15)); };   // 두 손가락을 위아래로 끌면 고개를 들고 숙인다
  const _look = new THREE.Vector3();
  H.setCameraController((time, dt, c) => {
    cam.now += (cam.pitch - cam.now) * (1 - Math.exp(-dt * 4)); sky.day.material.opacity = dayK; sky.day.visible = dayK > 0; sky.night.material.opacity = nightK; sky.night.visible = nightK > 0;
    const k = 1 - Math.exp(-dt * 8), t = c.target, pit = (cam.now + Math.sin(time * 0.17) * 0.3) * Math.PI / 180;
    c.view.dist += (cam.dist - c.view.dist) * k; t.x += (cam.x - t.x) * k; t.z += (cam.z - t.z) * k;
    c.camera.position.set(t.x, t.y + Math.sin(pit) * c.view.dist, t.z + Math.cos(pit) * c.view.dist); const tilt = Math.max(0, (47 - cam.now) / 30);   // 하늘 보기일수록 고개를 들어 마을을 아래쪽에, 하늘을 위쪽에 둔다
    _look.set(t.x, t.y + tilt * 11, t.z - tilt * 6); c.camera.lookAt(_look);
    if (t.distanceTo(c.shadowAt) > 2) { c.shadowAt.copy(t); c.fitShadow(c.lights, c.shadowAt); }
    c.camera.updateMatrixWorld(); drawGrove(c.camera);
  });
  // 눈과 나무만 움직이는 동안에는 1초에 30번만 그린다. 손이 닿거나 마을이 움직이는 동안에는 화면이 내는 만큼 다 그린다.
  // 쉬지 않고 화면 주사율대로 그리면 같은 그림에 그래픽 일을 두 배(120Hz 화면은 네 배)로 써서 휴대폰이 달아오르고 느려진다
  const CALM_FPS = 30, STIR_MS = 600;
  let stirredAt = -Infinity, tickAt = 0, tickMs = 1000 / 60, ticks = 0;
  const stir = () => { stirredAt = performance.now(); };
  const astir = (now) => touches.size > 0 || now - stirredAt < STIR_MS || !ready || leaving.length > 0 || dayK !== (isDay() ? 1 : 0) || nightK !== (isNight() ? 1 : 0)
    || Math.abs(cam.dist - H.view.dist) > 0.05 || Math.abs(cam.x - H.target.x) > 0.02 || Math.abs(cam.z - H.target.z) > 0.02 || Math.abs(cam.pitch - cam.now) > 0.02
    || H.hinges.some((h) => h.pending || h.spring.atRest === false);
  // 주소에 ?fps를 붙이면 계기판을 띄운다: 휴대폰에서 몇 분 켜 두고 실제로 느려지는지 본다.
  // 화면(브라우저가 프레임을 내는 횟수)이 떨어지면 그래픽이, 한 장을 그리는 시간이 늘면 CPU가 달아올라 느려진 것이다
  const meter = new URLSearchParams(location.search).has('fps') ? document.createElement('pre') : null;
  const gauge = { since: 0, at: 0, shown: 0, drawn: 0, ms: 0, worst: 0, gap: 0, minute: { shown: 0, drawn: 0, ms: 0, secs: 0 }, minutes: [] };
  if (meter) {
    meter.style.cssText = 'position:absolute;left:8px;top:calc(env(safe-area-inset-top) + 64px);z-index:9;margin:0;padding:6px 8px;border-radius:8px;background:rgb(0 0 0 / 65%);color:#fff;font:11px/1.45 ui-monospace,Menlo,monospace;pointer-events:none;white-space:pre';
    host.append(meter);
  }
  function gaugeTick(now, draws, busy) {
    const g = gauge, m = g.minute;
    if (!g.since) g.since = g.at = now;
    g.shown++; if (tickAt) g.gap = Math.max(g.gap, now - tickAt);
    if (draws) { g.drawn++; const t0 = performance.now(); queueMicrotask(() => { const ms = performance.now() - t0; g.ms += ms; g.worst = Math.max(g.worst, ms); }); }   // 이 프레임을 다 그린 바로 뒤에 불린다
    if (now - g.at < 1000) return;
    const secs = (now - g.at) / 1000, each = g.drawn ? g.ms / g.drawn : 0;
    m.shown += g.shown; m.drawn += g.drawn; m.ms += g.ms; m.secs += secs;
    if (m.secs >= 60) { g.minutes.push(`${g.minutes.length + 1}분  화면 ${Math.round(m.shown / m.secs)}  한 장 ${(m.drawn ? m.ms / m.drawn : 0).toFixed(1)}ms`); if (g.minutes.length > 8) g.minutes.shift(); g.minute = { shown: 0, drawn: 0, ms: 0, secs: 0 }; }
    meter.textContent = [`${busy ? '움직임' : '쉼'}  그림 ${Math.round(g.drawn / secs)}/s  화면 ${Math.round(g.shown / secs)}/s`,
      `한 장 ${each.toFixed(1)}ms (최대 ${g.worst.toFixed(0)})  가장 긴 멈춤 ${Math.round(g.gap)}ms`, ...g.minutes].join('\n');
    g.at = now; g.shown = g.drawn = g.ms = g.worst = g.gap = 0;
  }
  H.pace = (now) => {
    const busy = astir(now), draws = ++ticks % (busy ? 1 : Math.max(1, Math.round(1000 / CALM_FPS / tickMs))) === 0;
    if (meter) gaugeTick(now, draws, busy);
    tickMs += (Math.min(50, now - tickAt) - tickMs) * 0.1; tickAt = now;   // 화면이 한 프레임을 내는 간격
    return draws;
  };
  H.cue(0.2, () => { H.setOpen(true); up = true; });
  H.start();
  applyMood();

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const toNdc = (e) => { const b = canvas.getBoundingClientRect(); return ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -(((e.clientY - b.top) / b.height) * 2 - 1)); };
  function pick(e) {
    ray.setFromCamera(toNdc(e), H.camera);
    for (const hit of ray.intersectObjects(pieces.map((p) => p.h.group), true)) {
      for (let o = hit.object; o; o = o.parent) if (o.userData.piece) return o.userData.piece;
    }
    return null;
  }
  let drag = null, pan = 0, tap = null;
  const touches = new Map();                                             // 화면에 닿은 손가락: 하나면 옮기기, 둘이면 확대·축소
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  // 창에서 먼저 받아서, 조각을 잡았을 때는 하네스의 "둘러보기"로 넘어가지 않게 한다
  on(window, 'pointerdown', (e) => {
    if (e.target !== canvas || !ready) return;
    const p = pick(e);
    tap = mode === 'create' ? null : { p, x: e.clientX, y: e.clientY };
    select(p);
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (!p || !canTouch(p) || touches.size > 1) { drag = null; pan = touches.size; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; return; }   // 남의 조각은 볼 수만 있다
    e.stopPropagation();
    const n = toNdc(e), q = H.groundAt(n.x, n.y);
    if (q) { drag = { p, dx: p.x - q.x, dz: p.z - q.z }; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; }
  }, true);
  on(window, 'pointermove', (e) => {
    if (pan && touches.has(e.pointerId)) {
      // 편집 중에 편지가 모이는 곳을 끌면 옮겨지지 않고 화면만 움직인다. 왜 안 움직이는지 한 번 알린다
      if (mode === 'edit' && tap?.p?.main && !tap.told && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) { tap.told = true; events.onMainMove(); }
      const [px, py] = touches.get(e.pointerId), before = touches.size === 2 ? spread() : 0;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) { const now = spread(); if (before > 0 && now > 0) zoomBy(before / now); tiltBy((e.clientY - py) / 2); return; }
      const upp = 2 * H.view.dist * Math.tan(H.camera.fov * Math.PI / 360) / canvas.getBoundingClientRect().height;   // 화면 1px이 바닥에서 몇 칸인지
      panBy(-(e.clientX - px) * upp, -(e.clientY - py) * upp / Math.sin(cam.now * Math.PI / 180));
      return;
    }
    if (!drag) return;
    const n = toNdc(e), q = H.groundAt(n.x, n.y);
    if (q) moveTo(drag.p, q.x + drag.dx, q.z + drag.dz);
  }, true);
  // 구경할 때 누른 조각은 접혔다가 다시 일어선다. 바람에 다 누워 있거나 이미 접히는 중이면 건드리지 않는다
  const BOW_MS = 1100;
  function bow(p) {
    if (!up || p.bowing) return;
    p.bowing = true; H.fold(p.h, false, 0);
    setTimeout(() => { p.bowing = false; if (!disposed && up && pieces.includes(p)) H.fold(p.h, true, 0); }, BOW_MS);
  }
  const endDrag = (e) => {
    // 거의 움직이지 않고 뗀 손가락은 누르기다: 편지가 모이는 곳이면 편지함을, 친구 조각이면 편지를 연다
    if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && mode !== 'edit') {
      if (tap.p?.main) events.onMainTap();
      else events.onPieceTap(tap.p?.letter && !tap.p.pending ? tap.p.id : null);
      if (mode === 'view' && tap.p && !tap.p.main) bow(tap.p);
    }
    tap = null; touches.delete(e.pointerId); if (!touches.size) pan = 0; canvas.style.cursor = '';
    if (!drag) return; drag = null; events.onChange();
  };
  on(window, 'pointerup', endDrag, true); on(window, 'pointercancel', endDrag, true);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown']) on(window, type, stir, { capture: true, passive: true });   // 단추나 돌리기 막대를 만지는 동안에도 다 그린다
  // 트랙패드나 손가락으로 벌릴 때 페이지 자체가 확대되면 아래 단추와 오른쪽 단추가 화면 밖으로 밀려난다: 페이지 확대는 막고 마을만 확대한다
  on(window, 'wheel', (e) => { if (e.ctrlKey && e.target !== canvas) { e.preventDefault(); if (!e.target.closest?.('dialog')) zoomBy(Math.exp(e.deltaY * 0.0015)); } }, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) on(window, type, (e) => e.preventDefault(), { passive: false });   // 사파리의 두 손가락 확대
  on(canvas, 'wheel', (e) => { e.preventDefault(); if (e.shiftKey) tiltBy(-(e.deltaY || e.deltaX) * 0.3); else zoomBy(Math.exp(e.deltaY * 0.0015)); }, { passive: false });
  on(window, 'keydown', (e) => {
    if (!selected || !canTouch(selected) || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('button, input, textarea, dialog')) return;
    const step = e.shiftKey ? 2 : 0.6, move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!move) return;
    moveTo(selected, selected.x + move[0], selected.z + move[1]); events.onChange();
    e.preventDefault();
  });

  // 새 조각이 설 빈 자리를 화면 가운데 근처에서 찾는다
  const seen = (x, z) => { _v.set(x, 1, z).project(H.camera); return Math.abs(_v.x) < 0.8 && _v.y > -0.15 && _v.y < 0.6; };   // 위 단추와 아래 팔레트에 가리지 않는 곳
  // 편지가 모이는 큰 조각 바로 뒤는 화면에서 가려진다: 새 조각의 첫 자리로는 쓰지 않는다
  const behindMain = (x, z) => { const m = pieces.find((p) => p.main); return Boolean(m) && Math.abs(x - m.x) < body(m) * 1.3 + 1.5 && z < m.z + 1.5 && z > m.z - m.top * 0.95; };
  function freeSpot(kind, size) {
    const r = Math.random, cx = H.target.x, cz = H.target.z - 1, far = H.view.dist / 66, mine = body({ kind, size });
    for (let i = 0; i < 120; i++) {
      const a = r() * Math.PI * 2, d = (1 + i * 0.16) * far, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.7;
      if (x > AREA.x0 && x < AREA.x1 && z > AREA.z0 && z < AREA.z1 && seen(x, z) && !behindMain(x, z) && pieces.every((p) => Math.hypot(p.x - x, p.z - z) > mine + body(p) + 0.6)) return [x, z];
    }
    return [cx, cz];
  }

  // ---- 공유 사진: 화면을 베끼지 않고 정해 둔 자리에서 사진 크기 그대로 찍고, 찍은 뒤 화면을 원래대로 돌린다 --------------
  const POSES = { story: { x: 2, z: 1.5, dist: 74, pitch: 46, fov: 37, band: 0.7, mag: 1.43 } };
  function snap(w, h, pose) {
    const P = window.__papercraft, keep = { x: H.target.x, z: H.target.z, dist: H.view.dist, now: cam.now };
    H.renderer.setPixelRatio(1); H.renderer.setSize(w, h, false); P.post.setSize(w, h); P.post.bandScale = pose.band; P.post.magnify = pose.mag;
    H.camera.aspect = w / h; H.camera.fov = pose.fov; H.camera.updateProjectionMatrix();
    H.target.x = pose.x; H.target.z = pose.z; H.view.dist = pose.dist; cam.now = pose.pitch;
    P.step(0);
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); c.getContext('2d').drawImage(canvas, 0, 0);
    H.target.x = keep.x; H.target.z = keep.z; H.view.dist = keep.dist; cam.now = keep.now;
    dispatchEvent(new Event('resize')); P.step(0); P.resume();       // 하네스가 화면 크기와 렌즈를 다시 맞춘다
    return c;
  }
  const shotFont = (g, px, w = 800) => { g.font = `${w} ${px}px Pretendard, system-ui, -apple-system, sans-serif`; };
  // 인스타그램 스토리 크기 1080x1920: 마을이 사진을 가득 채우고, 글은 위아래 안전 구역 안쪽에만 얹는다
  function shootStory({ kicker, title, headline, cta, letterCount }) {
    const c = snap(1080, 1920, POSES.story), g = c.getContext('2d');
    const top = g.createLinearGradient(0, 0, 0, 560); top.addColorStop(0, 'rgb(251 246 234 / 92%)'); top.addColorStop(0.55, 'rgb(251 246 234 / 55%)'); top.addColorStop(1, 'rgb(251 246 234 / 0%)');
    g.fillStyle = top; g.fillRect(0, 0, 1080, 560);
    g.textAlign = 'center';
    g.fillStyle = C.red; shotFont(g, 36); g.fillText(kicker, 540, 286);
    g.fillStyle = C.ink; shotFont(g, 88); g.fillText(title, 540, 384);
    // 아래 카드: 쌓인 봉투를 보여 주고, 맨 끝에 점선으로 빈 봉투 한 자리를 남긴다. 보는 사람이 채울 다음 편지다
    g.save(); g.shadowColor = 'rgb(30 40 80 / 35%)'; g.shadowBlur = 30; g.shadowOffsetY = 12;
    g.fillStyle = g.createPattern(P2.paperSheet({ size: 512, color: C.cream, seed: 3 }), 'repeat'); g.beginPath(); g.roundRect(90, 1340, 900, 318, 34); g.fill(); g.restore();
    const shown = Math.min(letterCount, 5), gap = 82, x0 = 540 - (shown * gap) / 2;
    const envelope = (x, y, tilt, empty) => {
      g.save(); g.translate(x, y); g.rotate(tilt); g.beginPath(); g.roundRect(-52, -37, 104, 74, 9);
      if (empty) { g.setLineDash([9, 7]); g.lineWidth = 4; g.strokeStyle = C.red; g.stroke(); g.fillStyle = C.red; shotFont(g, 40); g.fillText('+', 0, 15); }
      else {
        g.shadowColor = 'rgb(58 36 24 / 28%)'; g.shadowBlur = 8; g.shadowOffsetY = 4; g.fillStyle = '#fffaf0'; g.fill(); g.shadowColor = 'transparent';
        g.fillStyle = '#ead6b0'; g.beginPath(); g.moveTo(-52, -37); g.lineTo(52, -37); g.lineTo(0, 6); g.closePath(); g.fill();
        g.fillStyle = C.red; g.beginPath(); g.arc(0, 4, 11, 0, 7); g.fill();
      }
      g.restore();
    };
    for (let k = 0; k < shown; k++) envelope(x0 + k * gap, 1410 + (k % 2) * 6, (k % 2 ? 1 : -1) * 0.07, false);
    envelope(x0 + shown * gap, 1410, 0.05, true);
    g.fillStyle = C.ink; shotFont(g, 54); g.fillText(headline, 540, 1528);
    g.fillStyle = C.red; g.beginPath(); g.roundRect(230, 1558, 620, 80, 40); g.fill();
    g.fillStyle = '#fbf6ea'; shotFont(g, 38); g.fillText(cta, 540, 1612);
    return c;
  }
  // 사진 찍기: 지금 보이는 모습 그대로, 글 없이
  function shootPhoto() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight, k = Math.min(2400 / Math.max(cw, ch), Math.max(1, 1080 / Math.min(cw, ch))), P = window.__papercraft;
    return snap(Math.round(cw * k), Math.round(ch * k), { x: H.target.x, z: H.target.z, dist: H.view.dist, pitch: cam.now, fov: H.camera.fov, band: P.post.bandScale, mag: P.post.magnify });
  }

  // ---- 마을 맞추기: 서버의 마을을 받아 조각을 세우고 치운다 --------------------------------------------------------
  const letterPiece = (v) => ({ id: v.id, kind: v.kind, look: v.look, x: v.placement.x, z: v.placement.z, yaw: v.placement.yaw, size: SIZE_SCALE[v.size], seed: seedOf(v.id), letter: true });
  const sameLook = (a, b) => JSON.stringify(lookFor(a.kind, a.look)) === JSON.stringify(b.look) && a.kind === b.kind;
  function setMain(main) {
    const old = pieces.find((p) => p.main);
    if (old && old.kind === main.kind && sameLook(main, old)) { old.h.group.rotation.y = main.yaw; syncLight(old); return; }
    if (old) { old.badge?.remove(); pieces.splice(pieces.indexOf(old), 1); disposePiece(old); }   // 눕히지 않고 바로 바꾼다: 같은 자리에 새 조각이 일어선다
    const p = addPiece({ kind: main.kind, look: main.look, x: MAIN.x, z: MAIN.z, yaw: main.yaw, seed: 7, size: MAINS[main.kind], main: true });
    applyMood(); H.fold(p.h, up, 0);
  }
  function setLetters(list) {
    const want = new Map(list.map((v) => [v.id, v]));
    for (const p of pieces.slice()) if (p.letter && !p.pending && !want.has(p.id)) removePiece(p);
    for (const v of list) {
      const p = pieces.find((q) => q.letter && q.id === v.id);
      if (!p) { const q = addPiece(letterPiece(v)); H.fold(q.h, up, ready ? 0 : 0.3 + Math.random() * 0.5); continue; }
      // 자리를 맞바꾼 배치를 하나씩 되돌리면 아직 비키지 않은 조각과 겹친다. 겹침을 피해 밀어내면 서버에 없던 자리가 남는다
      if (p.x !== v.placement.x || p.z !== v.placement.z) placeAt(p, v.placement.x, v.placement.z);
      p.h.group.rotation.y = v.placement.yaw; syncLight(p);
    }
    applyMood();
  }
  // 서버가 기억하는 처음 조각의 자리(key별). 아직 세우지 않은 조각은 세울 때 이 자리로 간다
  let scenery = new Map();
  const savedAt = (p) => scenery.get(p.starter) ?? p.base;
  const placementOf = (p) => ({ x: p.x, z: p.z, yaw: wrapYaw(p.h.group.rotation.y) });
  function placeStarter(p) {
    const s = savedAt(p);
    if (p.x !== s.x || p.z !== s.z) placeAt(p, s.x, s.z);
    p.h.group.rotation.y = s.yaw; syncLight(p);
  }
  function setScenery(list) {
    scenery = new Map(list.map((v) => [v.key, v.placement]));
    for (const p of pieces) if (p.starter !== null) placeStarter(p);
  }
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const moved = (p) => { const s = savedAt(p), now = placementOf(p); return !near(now.x, s.x) || !near(now.z, s.z) || !near(wrapYaw(now.yaw - s.yaw), 0); };
  // 친구가 고른 조각을 세운다. 이미 세운 것이 있으면 같은 자리에서 바뀐다
  function setPending(choice) {
    const old = pending;
    if (!choice) { if (old) { pending = null; removePiece(old); } return; }
    const scale = SIZE_SCALE[choice.size];
    if (old && old.size === scale && sameLook(choice, old)) { select(old); return; }   // 같은 조각을 다시 받으면(보내기 실패 뒤) 세우지 않고 그대로 둔다
    const spot = old ? [old.x, old.z] : freeSpot(choice.kind, scale), yaw = old && old.kind === choice.kind ? old.h.group.rotation.y : null;
    if (old) removePiece(old);
    const p = addPiece({ kind: choice.kind, look: choice.look, size: scale, x: spot[0], z: spot[1], yaw, seed: 31, letter: true });
    applyMood(); H.fold(p.h, up, 0); for (const q of pieces) q.fresh = 0; p.fresh = 6;
    p.pending = true; pending = p; selected = null; select(p);
  }

  // ---- 불러오기: 눈밭과 편지가 모이는 곳만 먼저 보여 주고, 기본 풍경과 둘레 숲은 화면을 그리는 사이사이에 세운다 ----------
  (async () => {
    const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
    await nextFrame();
    for (const it of STARTERS) {
      await nextFrame(); if (disposed) return;
      const p = addPiece(it);
      p.base = placementOf(p);                                           // 씨앗으로 방향을 정한 조각도 있어서 실제로 놓인 방향을 기본으로 삼는다
      placeStarter(p); H.fold(p.h, up, 0);
    }
    applyMood();
    let n = 0; for (const h of plantAround()) { if (disposed) return; H.fold(h, up, 0); if (++n % 12 === 0) await nextFrame(); }
    ready = true; events.onReady();
  })();

  return {
    setMain,
    setLetters,
    setScenery,
    setMode(next) {
      if (mode === next) return;
      const leavingCreate = mode === 'create';
      select(null); mode = next;
      if (next === 'create') { cam.x = MAIN.x; cam.z = MAIN.z + 5; cam.dist = 84; }   // 조각이 아래 판 바로 위에 서게 한다. 더 내리면 초점 띠를 벗어나 흐려진다
      else if (leavingCreate) Object.assign(cam, home);
    },
    setMainBadge(label) { mainLabel = label; },
    setHereLabel(label) { hereLabel = label; },
    setPending,
    pendingPlacement() { return pending ? { x: pending.x, z: pending.z, yaw: wrapYaw(pending.h.group.rotation.y) } : null; },
    // 보낸 조각은 그 자리에 그대로 서서 친구의 편지 조각이 된다
    commitPending(id) { if (!pending) return; pending.pending = false; pending.id = id; pending = null; select(null); },
    turnSelected(deg) { if (!selected || !canTurn(selected)) return; selected.h.group.rotation.y = -deg * Math.PI / 180; syncLight(selected); events.onChange(); },
    deselect() { select(null); },
    clearHere() { for (const q of pieces) q.fresh = 0; },
    edits() {
      const m = pieces.find((p) => p.main);
      return { mainYaw: m ? wrapYaw(m.h.group.rotation.y) : 0, placements: pieces.filter((p) => p.letter && !p.pending).map((p) => ({ id: p.id, placement: placementOf(p) })),
        scenery: pieces.filter((p) => p.starter !== null && moved(p)).map((p) => ({ key: p.starter, placement: placementOf(p) })) };
    },
    focus(id) { const p = pieces.find((q) => q.id === id); if (!p) return; cam.x = p.x; cam.z = p.z + 4; for (const q of pieces) q.fresh = 0; p.fresh = 5; },
    nextView() { const i = VIEWS.findIndex((p) => Math.abs(p - cam.pitch) < 4), next = (i + 1) % VIEWS.length; cam.pitch = VIEWS[next]; return next; },
    wind() { if (!up) return false; up = false; H.setOpen(false); setTimeout(() => { if (disposed) return; H.setOpen(true); up = true; }, 1900); return true; },
    shootStory,
    shootPhoto,
    dispose() {
      disposed = true;
      removeListeners();
      P2.onPrint(null);                                                    // 하네스가 걸어 둔 인쇄 기록이 마을 전체를 붙들고 있다: 놓아야 나간 뒤에 메모리가 비워진다
      H.renderer.setAnimationLoop(null);
      H.scene.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } });
      H.renderer.dispose(); H.renderer.forceContextLoss();
      H.sound.ctx?.close().catch(() => {});
      canvas.remove(); badges.remove(); meter?.remove();
      if (window.__papercraft) delete window.__papercraft;
      if (H === mine) H = null;
    },
  };
}
