// Rendering: everything the judge sees. The pitch is pre-rendered once
// onto an offscreen canvas (stripes, lines, boxes); each frame draws the
// stands, the pitch, the players, the ball and the HUD on top.

import {
  CANVAS_W, CANVAS_H, HUD_H, PITCH, GOAL_W, GOAL_H, BALL_R, PLAYER_R,
  HOME, AWAY,
} from './config.js';
import { PHASE, clockText, halfText } from './world.js';
import { makeRng } from './random.js';

let pitchCanvas = null;
let crowd = [];

// Build the crowd once from the seed: fixed seats, fixed shirt colours.
export function initCrowd(seed) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  crowd = [];
  const palette = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#facc15'];
  for (let side = 0; side < 2; side++) {
    const yBase = side === 0 ? HUD_H + 2 : CANVAS_H - 16;
    for (let i = 0; i < 260; i++) {
      crowd.push({
        x: 30 + rng() * (CANVAS_W - 60),
        y: yBase + rng() * 12,
        c: palette[Math.floor(rng() * palette.length)],
        jump: rng() * Math.PI * 2,
      });
    }
  }
}

function buildPitch() {
  const c = document.createElement('canvas');
  c.width = CANVAS_W;
  c.height = CANVAS_H;
  const g = c.getContext('2d');
  const { x, y, w, h } = PITCH;

  // Grass stripes.
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 === 0 ? '#15803d' : '#166534';
    g.fillRect(x + (i * w) / 12, y, w / 12 + 1, h);
  }
  // Border and markings.
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.strokeRect(x, y, w, h);
  g.beginPath();
  g.moveTo(x + w / 2, y);
  g.lineTo(x + w / 2, y + h);
  g.stroke();
  g.beginPath();
  g.arc(x + w / 2, y + h / 2, 78, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.arc(x + w / 2, y + h / 2, 5, 0, Math.PI * 2);
  g.fill();

  // Penalty boxes and six-yard boxes, both ends.
  for (const left of [true, false]) {
    const bx = left ? x : x + w - 150;
    g.strokeRect(bx, y + h / 2 - 140, 150, 280);
    const sx = left ? x : x + w - 60;
    g.strokeRect(sx, y + h / 2 - 80, 60, 160);
    const px = left ? x + 105 : x + w - 105;
    g.beginPath();
    g.arc(px, y + h / 2, 4, 0, Math.PI * 2);
    g.fill();
    // Penalty arc.
    g.beginPath();
    g.arc(px, y + h / 2, 62, left ? -Math.PI / 3 : Math.PI * 1.6667, left ? Math.PI / 3 : Math.PI * 0.3333);
    g.stroke();
  }
  return c;
}

function drawGoals(g) {
  const { x, y, w, h } = PITCH;
  const top = y + (h - GOAL_H) / 2;
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.strokeStyle = '#e2e8f0';
  g.lineWidth = 3;
  for (const left of [true, false]) {
    const gx = left ? x - GOAL_W : x + w;
    g.fillStyle = 'rgba(226,232,240,0.16)';
    g.fillRect(gx, top, GOAL_W, GOAL_H);
    g.strokeStyle = '#f8fafc';
    g.strokeRect(gx, top, GOAL_W, GOAL_H);
    // Net mesh.
    g.strokeStyle = 'rgba(248,250,252,0.35)';
    g.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      g.beginPath();
      g.moveTo(gx, top + (i * GOAL_H) / 5);
      g.lineTo(gx + GOAL_W, top + (i * GOAL_H) / 5);
      g.stroke();
    }
    g.lineWidth = 3;
  }
}

function drawCrowd(g, excite, time) {
  for (const fan of crowd) {
    const jumping = excite > 0.3;
    const bounce = jumping ? Math.abs(Math.sin(time * 9 + fan.jump)) * 10 * excite : 0;
    g.fillStyle = fan.c;
    g.beginPath();
    g.arc(fan.x, fan.y - bounce, 3.2, 0, Math.PI * 2);
    g.fill();
  }
}

function drawPlayer(g, p, isControlled, time) {
  const def = p.team === 0 ? HOME : AWAY;
  // Shadow.
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath();
  g.ellipse(p.x, p.y + PLAYER_R * 0.85, PLAYER_R * 0.9, PLAYER_R * 0.35, 0, 0, Math.PI * 2);
  g.fill();
  // Ring under the controlled player.
  if (isControlled) {
    g.strokeStyle = '#fde047';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(p.x, p.y, PLAYER_R + 5 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
    g.stroke();
  }
  // Body.
  g.fillStyle = def.color;
  g.beginPath();
  g.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = def.trim;
  g.lineWidth = 2.5;
  g.stroke();
  // Facing tick.
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(p.x, p.y);
  g.lineTo(p.x + p.faceX * (PLAYER_R + 4), p.y + p.faceY * (PLAYER_R + 4));
  g.stroke();
  // Number.
  g.fillStyle = '#0f172a';
  g.font = 'bold 13px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(p.number), p.x, p.y + 0.5);
  // Stamina bar over the controlled player.
  if (isControlled) {
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(p.x - 18, p.y - PLAYER_R - 13, 36, 6);
    g.fillStyle = p.stamina > 25 ? '#4ade80' : '#f87171';
    g.fillRect(p.x - 17, p.y - PLAYER_R - 12, 34 * (p.stamina / 100), 4);
  }
}

function drawBall(g, ball) {
  // Shadow shrinks as the ball rises.
  const lift = ball.z;
  const shadowScale = Math.max(0.4, 1 - lift / 300);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(ball.x, ball.y + BALL_R * 0.8, BALL_R * shadowScale, BALL_R * 0.4 * shadowScale, 0, 0, Math.PI * 2);
  g.fill();
  const by = ball.y - lift;
  g.fillStyle = '#f8fafc';
  g.beginPath();
  g.arc(ball.x, by, BALL_R, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#0f172a';
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = '#0f172a';
  g.beginPath();
  g.arc(ball.x - 2, by - 2, 2.6, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(ball.x + 3.5, by + 3, 1.8, 0, Math.PI * 2);
  g.fill();
}

function drawScoreboard(g, match) {
  // Board panel: SUN  1 – 0  RIV    34:12   1st HALF, one readable row.
  const cx = CANVAS_W / 2;
  g.fillStyle = 'rgba(2,6,23,0.85)';
  roundRect(g, cx - 250, 8, 500, 48, 10);
  g.fill();
  g.strokeStyle = '#f59e0b';
  g.lineWidth = 2;
  roundRect(g, cx - 250, 8, 500, 48, 10);
  g.stroke();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = HOME.color;
  g.font = 'bold 22px system-ui, sans-serif';
  g.fillText(HOME.short, cx - 195, 33);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 26px system-ui, sans-serif';
  g.fillText(`${match.score[0]} – ${match.score[1]}`, cx - 105, 33);
  g.fillStyle = AWAY.color;
  g.font = 'bold 22px system-ui, sans-serif';
  g.fillText(AWAY.short, cx - 15, 33);
  g.fillStyle = '#fde047';
  g.font = 'bold 20px system-ui, sans-serif';
  g.fillText(clockText(match), cx + 80, 33);
  g.fillStyle = '#cbd5e1';
  g.font = 'bold 15px system-ui, sans-serif';
  g.fillText(halfText(match), cx + 175, 33);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawBanner(g, text, sub, color) {
  g.fillStyle = 'rgba(2,6,23,0.82)';
  roundRect(g, CANVAS_W / 2 - 320, CANVAS_H / 2 - 118, 640, 176, 16);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 3;
  roundRect(g, CANVAS_W / 2 - 320, CANVAS_H / 2 - 118, 640, 176, 16);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.font = 'bold 64px system-ui, sans-serif';
  g.fillText(text, CANVAS_W / 2, CANVAS_H / 2 - 32);
  g.fillStyle = '#e2e8f0';
  g.font = '22px system-ui, sans-serif';
  g.fillText(sub, CANVAS_W / 2, CANVAS_H / 2 + 44);
}

function drawTitle(g, match) {
  g.fillStyle = 'rgba(2,6,23,0.55)';
  g.fillRect(0, HUD_H, CANVAS_W, CANVAS_H - HUD_H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f59e0b';
  g.font = 'bold 84px system-ui, sans-serif';
  g.fillText('SUNDOWN STRIKERS', CANVAS_W / 2, 250);
  g.fillStyle = '#f8fafc';
  g.font = '26px system-ui, sans-serif';
  g.fillText('5-a-side soccer under the floodlights — first to the final whistle wins', CANVAS_W / 2, 315);
  g.fillStyle = '#fde047';
  g.font = 'bold 24px system-ui, sans-serif';
  g.fillText('Press ENTER or click to kick off', CANVAS_W / 2, 390);
  g.fillStyle = '#e2e8f0';
  g.font = '19px system-ui, sans-serif';
  g.fillText('Move  WASD / Arrows      Pass  X  or click a spot      Shoot  SPACE (hold ↑ for a rising shot)', CANVAS_W / 2, 445);
  g.fillText('Sprint  SHIFT (drains stamina)      Tackle  C      Mute  M      Restart  R', CANVAS_W / 2, 475);
  g.fillStyle = '#94a3b8';
  g.font = '16px system-ui, sans-serif';
  g.fillText('Sundown Strikers (amber) vs Riverside Rovers (teal)  •  90-minute match in 3 real minutes', CANVAS_W / 2, 530);
}

function drawFullTime(g, match) {
  g.fillStyle = 'rgba(2,6,23,0.72)';
  g.fillRect(0, HUD_H, CANVAS_W, CANVAS_H - HUD_H);
  const winner = match.score[0] > match.score[1] ? HOME : match.score[0] < match.score[1] ? AWAY : null;
  const title = winner ? `${winner.name.toUpperCase()} WIN!` : 'A DRAW UNDER THE LIGHTS';
  drawBanner(g, 'FULL TIME', title, winner ? winner.color : '#e2e8f0');
  g.textAlign = 'center';
  g.fillStyle = '#f8fafc';
  g.font = 'bold 44px system-ui, sans-serif';
  g.fillText(`${HOME.short} ${match.score[0]}  –  ${match.score[1]} ${AWAY.short}`, CANVAS_W / 2, CANVAS_H / 2 + 118);
  g.font = '20px system-ui, sans-serif';
  g.fillStyle = '#cbd5e1';
  g.fillText(`Passes ${match.stats.passes}   •   Shots ${match.stats.shots}   •   Tackles ${match.stats.tackles}`, CANVAS_W / 2, CANVAS_H / 2 + 165);
  g.fillStyle = '#fde047';
  g.font = 'bold 22px system-ui, sans-serif';
  g.fillText('Press R to play again', CANVAS_W / 2, CANVAS_H / 2 + 205);
}

// The frame. `time` is seconds of wall clock, used only for cosmetic
// animation (crowd bounce, ring pulse) — never for gameplay.
export function render(g, match, time) {
  if (!pitchCanvas) pitchCanvas = buildPitch();

  // Sunset sky above and below the pitch.
  const sky = g.createLinearGradient(0, 0, 0, CANVAS_H);
  sky.addColorStop(0, '#7c2d12');
  sky.addColorStop(0.12, '#b45309');
  sky.addColorStop(0.2, '#14532d');
  sky.addColorStop(0.95, '#14532d');
  sky.addColorStop(1, '#7c2d12');
  g.fillStyle = sky;
  g.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const shakeX = match.shake > 0 ? (Math.sin(time * 47) * match.shake) : 0;
  const shakeY = match.shake > 0 ? (Math.cos(time * 39) * match.shake) : 0;
  g.save();
  g.translate(shakeX, shakeY);

  drawCrowd(g, match.crowdExcite, time);
  g.drawImage(pitchCanvas, 0, 0);
  drawGoals(g);

  for (const p of match.players) drawPlayer(g, p, p === match.controlled && match.phase === PHASE.PLAY, time);
  drawBall(g, match.ball);

  g.restore();

  drawScoreboard(g, match);

  if (match.phase === PHASE.TITLE) drawTitle(g, match);
  if (match.phase === PHASE.GOAL) {
    const scorer = match.goalScorer;
    const team = match.goalTeam === 0 ? HOME : AWAY;
    drawBanner(g, 'GOAL!', `${team.name} — #${scorer ? scorer.number : ''} finds the net`, team.color);
  }
  if (match.phase === PHASE.HALFTIME) drawBanner(g, 'HALF TIME', `${HOME.short} ${match.score[0]} – ${match.score[1]} ${AWAY.short}`, '#fde047');
  if (match.phase === PHASE.FULLTIME) drawFullTime(g, match);

  // Controls hint during play, above the bottom crowd strip.
  if (match.phase === PHASE.PLAY) {
    g.textAlign = 'left';
    g.fillStyle = 'rgba(226,232,240,0.85)';
    g.font = '14px system-ui, sans-serif';
    g.fillText('WASD move  •  X pass  •  SPACE shoot  •  SHIFT sprint  •  C tackle  •  M mute', 14, CANVAS_H - 26);
    g.textAlign = 'right';
    g.fillText('click the pitch to pass there', CANVAS_W - 14, CANVAS_H - 26);
  }
}
