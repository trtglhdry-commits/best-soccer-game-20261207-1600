// The match itself: teams, players, ball physics, AI and the match
// clock. Pure fixed-step logic — no Date, no Math.random, only the seeded
// rng and the step size. render.js draws whatever this module holds.

import {
  PITCH, GOAL_W, GOAL_H, BALL_R, PLAYER_R, MATCH_SECONDS, HALF_SECONDS,
  STEP, WALK_SPEED, SPRINT_SPEED, SPRINT_DRAIN, STAMINA_REGEN, STAMINA_MAX,
  BALL_MAX_SPEED, PASS_SPEED, SHOT_SPEED, SHOT_LIFT,
  BALL_GRAVITY, KICK_RANGE, TACKLE_RANGE, HOME, AWAY, FORMATION,
} from './config.js';
import { makeRng, range } from './random.js';

export const PHASE = {
  TITLE: 'title',
  PLAY: 'play',
  GOAL: 'goal',
  HALFTIME: 'halftime',
  FULLTIME: 'fulltime',
};

// A player: team 0 is home (attacks right), team 1 is away (attacks left).
function makePlayer(team, idx, def) {
  return {
    team, idx,
    role: idx === 0 ? 'GK' : idx < 3 ? 'DEF' : 'FWD',
    number: def.numbers[idx],
    homeX: 0, homeY: 0,          // formation spot, set by resetPositions
    x: 0, y: 0, vx: 0, vy: 0,
    faceX: team === 0 ? 1 : -1, faceY: 0,
    stamina: STAMINA_MAX,
    sprinting: false,
    hasBall: false,
    kickCooldown: 0,
    tackleCd: 0,         // seconds until this player may tackle again
    protect: 0,          // seconds this ball carrier cannot be tackled
    think: 0,            // seconds until the AI may make its next decision
  };
}

// A fresh match. `seed` drives every random choice in the match.
export function createMatch(seed) {
  const rng = makeRng(seed);
  const match = {
    rng,
    seed,
    phase: PHASE.TITLE,
    phaseTime: 0,        // seconds spent in the current phase
    clock: 0,            // real seconds of play elapsed
    score: [0, 0],
    half: 1,
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, owner: null },
    lastTouch: 0,        // team that last touched the ball
    goalScorer: null,    // player shown on the goal banner
    goalTeam: 0,
    crowdExcite: 0,      // 0..1, decays after a goal
    shake: 0,            // screen-shake amplitude, decays
    autopilot: false,    // when true, a bot drives the human's player
    events: [],          // short text log for the HUD ticker
    stats: { passes: 0, shots: 0, tackles: 0, saves: 0 },
    shotLog: [],       // {type: 'shot'|'goal'|'save', team, clock} for QA
    shotInFlight: null, // {team, dGoal} while a shot is travelling
    passTarget: null,   // the intended receiver of a pass in flight
    controlled: null,    // the home player the human drives
  };
  for (let i = 0; i < 5; i++) match.players.push(makePlayer(0, i, HOME));
  for (let i = 0; i < 5; i++) match.players.push(makePlayer(1, i, AWAY));
  resetPositions(match, 0);
  match.controlled = match.players[4];
  return match;
}

// Put everyone on their formation spots; `kickoffTeam` takes the centre.
export function resetPositions(match, kickoffTeam) {
  const { x, y, w, h } = PITCH;
  for (const p of match.players) {
    const spot = FORMATION[p.idx];
    const fx = p.team === 0 ? spot.x : 1 - spot.x;
    p.homeX = x + fx * w;
    p.homeY = y + spot.y * h;
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0; p.vy = 0;
    p.stamina = STAMINA_MAX;
    p.hasBall = false;
    p.kickCooldown = 0;
    p.faceX = p.team === 0 ? 1 : -1;
    p.faceY = 0;
  }
  const b = match.ball;
  b.x = x + w / 2;
  b.y = y + h / 2;
  b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0;
  match.passTarget = null;
  match.shotInFlight = null;
  // The kickoff team's forward starts on the ball.
  const kicker = match.players.find((p) => p.team === kickoffTeam && p.idx === 4);
  b.owner = kicker;
  kicker.hasBall = true;
  kicker.x = b.x - (kickoffTeam === 0 ? 18 : -18);
  kicker.y = b.y;
  match.lastTouch = kickoffTeam;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// The player nearest the ball on a team (goalkeeper excluded when far).
function nearestToBall(match, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== team) continue;
    const d = dist(p.x, p.y, match.ball.x, match.ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// --- actions ------------------------------------------------------------

// Pass the ball from `p` toward the best teammate in direction (dx, dy).
// Falls back to the most open teammate when no one is ahead.
export function passBall(match, p, dx, dy) {
  const b = match.ball;
  if (!p.hasBall) return false;
  let best = null;
  let bestScore = -Infinity;
  for (const q of match.players) {
    if (q.team !== p.team || q === p) continue;
    const tx = q.x - p.x;
    const ty = q.y - p.y;
    const d = Math.hypot(tx, ty);
    if (d < 1) continue;
    const align = (tx * dx + ty * dy) / d; // 1 = straight ahead
    const openness = 60 / (1 + nearestOpponentDist(match, q));
    const score = align * 2 + (d < 320 ? 0.6 : 0) - openness * 0.4;
    if (score > bestScore) { bestScore = score; best = q; }
  }
  if (!best) return false;
  const d = dist(p.x, p.y, best.x, best.y);
  const lead = 0.25; // lead the receiver slightly along their run
  const tx = best.x + best.vx * lead - p.x;
  const ty = best.y + best.vy * lead - p.y;
  const len = Math.hypot(tx, ty) || 1;
  b.vx = (tx / len) * PASS_SPEED;
  b.vy = (ty / len) * PASS_SPEED;
  b.z = 0; b.vz = 0;
  b.owner = null;
  match.passTarget = best;
  p.hasBall = false;
  p.kickCooldown = 0.35;
  match.stats.passes++;
  if (match.shotInFlight) {
    // A rebound recovered and moved on: the shot died without a goal.
    match.shotLog.push({ type: 'shot-died', team: match.shotInFlight.team, clock: match.clock });
    match.shotInFlight = null;
  }
  match.lastTouch = p.team;
  return true;
}

function nearestOpponentDist(match, p) {
  let best = Infinity;
  for (const q of match.players) {
    if (q.team === p.team) continue;
    best = Math.min(best, dist(p.x, p.y, q.x, q.y));
  }
  return best;
}

// Shoot at the opponent's goal. A rising shot lifts the ball (z) so it
// can sail over a diving keeper; a grounded shot stays low and fast.
export function shootBall(match, p, rising) {
  const b = match.ball;
  if (!p.hasBall) return false;
  const attackingRight = p.team === 0;
  const goalX = attackingRight ? PITCH.x + PITCH.w + GOAL_W : PITCH.x - GOAL_W;
  const goalCy = PITCH.y + PITCH.h / 2;
  // Pick a spot inside the mouth; long shots are wilder and slower.
  const dGoal = Math.hypot(goalX - p.x, goalCy - p.y);
  const spread = (match.rng() * 2 - 1) * (dGoal > 300 ? 62 : 42);
  const tx = goalX - p.x;
  const ty = goalCy + spread - p.y;
  const len = Math.hypot(tx, ty) || 1;
  const power = (rising ? SHOT_SPEED * 0.92 : SHOT_SPEED) * (dGoal > 300 ? 0.88 : 1);
  b.vx = (tx / len) * power;
  b.vy = (ty / len) * power;
  b.z = 0;
  b.vz = rising ? SHOT_LIFT : 0;
  b.owner = null;
  p.hasBall = false;
  p.kickCooldown = 0.4;
  match.stats.shots++;
  match.shotLog.push({ type: 'shot', team: p.team, clock: match.clock });
  match.shotInFlight = { team: p.team, dGoal };
  match.lastTouch = p.team;
  return true;
}

// A defender's tackle: win the ball when close, else a stumble. A
// tackle attempt costs 0.8s before the next, and a player who just won
// the ball cannot be tackled for 1s, so the ball does not ping-pong.
export function tryTackle(match, p) {
  const b = match.ball;
  if (p.tackleCd > 0) return false;
  p.tackleCd = 0.8;
  if (b.owner && b.owner.team !== p.team && b.owner.protect <= 0
    && dist(p.x, p.y, b.x, b.y) < TACKLE_RANGE) {
    b.owner.hasBall = false;
    b.owner = p;
    p.hasBall = true;
    p.protect = 1.0;
    p.kickCooldown = 0.25;
    b.vx = 0; b.vy = 0;
    match.stats.tackles++;
    match.lastTouch = p.team;
    return true;
  }
  return false;
}

// --- per-step updates ---------------------------------------------------

function movePlayer(match, p, dx, dy, sprint) {
  const wantSprint = sprint && p.stamina > 1 && (dx !== 0 || dy !== 0);
  const speed = wantSprint ? SPRINT_SPEED : WALK_SPEED;
  const tired = p.stamina < 25 ? 0.85 : 1; // gassed players slow down
  const len = Math.hypot(dx, dy) || 1;
  p.vx = (dx / len) * speed * tired;
  p.vy = (dy / len) * speed * tired;
  p.x += p.vx * STEP;
  p.y += p.vy * STEP;
  if (dx !== 0 || dy !== 0) {
    p.faceX = dx / len;
    p.faceY = dy / len;
  }
  p.sprinting = wantSprint;
  p.stamina = clamp(p.stamina + (wantSprint ? -SPRINT_DRAIN : STAMINA_REGEN) * STEP, 0, STAMINA_MAX);
  p.x = clamp(p.x, PITCH.x - GOAL_W, PITCH.x + PITCH.w + GOAL_W);
  p.y = clamp(p.y, PITCH.y - PLAYER_R, PITCH.y + PITCH.h + PLAYER_R);
  if (p.kickCooldown > 0) p.kickCooldown -= STEP;
  if (p.tackleCd > 0) p.tackleCd -= STEP;
  if (p.protect > 0) p.protect -= STEP;
}

// Steer `p` toward (tx, ty) with a little wobble so AI runs look human.
function aiSeek(match, p, tx, ty, sprint) {
  const wob = 0.12;
  const dx = tx - p.x + (match.rng() - 0.5) * wob * 40;
  const dy = ty - p.y + (match.rng() - 0.5) * wob * 40;
  movePlayer(match, p, dx, dy, sprint);
}

// Where a player should stand when their team does not have the ball.
function defensiveSpot(match, p) {
  const b = match.ball;
  const attackingRight = p.team === 0;
  const anchorX = attackingRight ? PITCH.x + PITCH.w * 0.35 : PITCH.x + PITCH.w * 0.65;
  const t = clamp((b.x - PITCH.x) / PITCH.w, 0, 1);
  const shift = attackingRight ? -t * 120 : t * 120;
  return { x: p.homeX * 0.7 + anchorX * 0.3 + shift * 0.3, y: p.homeY * 0.6 + b.y * 0.4 };
}

function updateAi(match, p, input) {
  const b = match.ball;
  const hasBall = b.owner !== null && b.owner.team === p.team;
  const iAmKeeper = p.idx === 0;
  // Decisions (shoot/pass) are throttled: an AI decides at most twice
  // a second, so it plays like a player, not a per-frame coin flip.
  if (p.think > 0) p.think -= STEP;

  if (iAmKeeper) {
    // The keeper shuffles along the goal line tracking the ball, and
    // charges a slow ball that comes into the box.
    const goalX = p.team === 0 ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
    const goalCy = PITCH.y + PITCH.h / 2;
    const ballNear = dist(b.x, b.y, goalX, goalCy) < 190 && b.owner === null;
    if (ballNear) aiSeek(match, p, b.x, b.y, false);
    else aiSeek(match, p, goalX, goalCy + (b.y - goalCy) * 0.28, false);
    if (p.hasBall) {
      // Keeper distributes upfield after a catch.
      const mates = match.players.filter((q) => q.team === p.team && q.idx > 0);
      const target = mates[Math.floor(match.rng() * mates.length)];
      passBall(match, p, target.x - p.x, target.y - p.y);
    }
    return;
  }

  if (b.owner === p) {
    // I have the ball: dribble toward goal, pass when pressed, shoot close.
    const goalX = p.team === 0 ? PITCH.x + PITCH.w : PITCH.x;
    const dGoal = dist(p.x, p.y, goalX, PITCH.y + PITCH.h / 2);
    const pressed = nearestOpponentDist(match, p) < 70;
    if (p.think <= 0) {
      p.think = 0.45 + match.rng() * 0.45;
      if (dGoal < 220 && match.rng() < 0.4) {
        shootBall(match, p, match.rng() < 0.5);
      } else if (pressed && match.rng() < 0.55) {
        passBall(match, p, p.faceX, p.faceY);
      }
    }
    if (b.owner === p) {
      const dy = (PITCH.y + PITCH.h / 2 - p.y) * 0.3;
      aiSeek(match, p, goalX, p.y + dy, match.rng() < 0.3);
    }
    return;
  }

  if (hasBall) {
    // Teammate has it: make a run — push up, spread wide, offer a lane.
    const up = p.team === 0 ? 1 : -1;
    const tx = clamp(p.x + up * 130, PITCH.x + 40, PITCH.x + PITCH.w - 40);
    const ty = clamp(p.homeY + (b.y - p.homeY) * 0.25, PITCH.y + 40, PITCH.y + PITCH.h - 40);
    aiSeek(match, p, tx, ty, false);
    return;
  }

  if (b.owner === null) {
    // Loose ball: nearest outfielder chases, the rest hold shape.
    const chaser = nearestToBall(match, p.team);
    if (chaser === p) aiSeek(match, p, b.x, b.y, true);
    else {
      const spot = defensiveSpot(match, p);
      aiSeek(match, p, spot.x, spot.y, false);
    }
    return;
  }

  // Opponent has it: nearest presses, the rest drop into shape.
  const chaser = nearestToBall(match, p.team);
  if (chaser === p) {
    aiSeek(match, p, b.x, b.y, true);
    if (dist(p.x, p.y, b.x, b.y) < TACKLE_RANGE) tryTackle(match, p);
  } else {
    const spot = defensiveSpot(match, p);
    aiSeek(match, p, spot.x, spot.y, false);
  }
}

// The human's controlled player: nearest home outfielder to the ball
// whenever possession changes, so control always feels useful.
function refreshControlled(match) {
  const b = match.ball;
  if (b.owner && b.owner.team === 0) {
    match.controlled = b.owner;
    return;
  }
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== 0 || p.idx === 0) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) match.controlled = best;
}

function updateBall(match) {
  const b = match.ball;
  const { x, y, w, h } = PITCH;
  const goalTop = y + (h - GOAL_H) / 2;
  const goalBot = y + (h + GOAL_H) / 2;

  if (b.owner) {
    // Glued to the carrier's feet, a step ahead of their facing.
    b.x = b.owner.x + b.owner.faceX * 20;
    b.y = b.owner.y + b.owner.faceY * 20;
    b.vx = 0; b.vy = 0; b.z = 0; b.vz = 0;
    return;
  }

  // Friction, then move.
  b.vx *= Math.pow(0.35, STEP);
  b.vy *= Math.pow(0.35, STEP);
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > BALL_MAX_SPEED) {
    b.vx = (b.vx / speed) * BALL_MAX_SPEED;
    b.vy = (b.vy / speed) * BALL_MAX_SPEED;
  }
  b.x += b.vx * STEP;
  b.y += b.vy * STEP;

  // A lifted shot arcs and lands.
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * STEP;
    b.vz -= BALL_GRAVITY * STEP;
    if (b.z <= 0) {
      b.z = 0;
      b.vz = 0;
      match.events.push('bounce');
    }
  }

  // Goal FIRST: a ball that crossed the line this step is a goal, even
  // if the keeper gets a hand to it in the same step. The save check
  // below only runs for balls that have not crossed yet. The ball must
  // be travelling at the goal — a pass struck from inside the mouth
  // that starts behind the line is not a goal.
  if (b.x - BALL_R < x && b.vx < 0 && b.y > goalTop && b.y < goalBot) {
    awardGoal(match, 1);
    return;
  }
  if (b.x + BALL_R > x + w && b.vx > 0 && b.y > goalTop && b.y < goalBot) {
    awardGoal(match, 0);
    return;
  }

  // A keeper's save: a fast ball flying at the keeper's goal that
  // reaches the keeper's reach is parried away instead of flying in.
  // A high rising shot beats the keeper half the time; a low one is
  // stopped when the keeper is set. Only balls travelling at the goal
  // count as saves — a fast pass across the box is not one.
  const ballSpeed = Math.hypot(b.vx, b.vy);
  if (ballSpeed > 300) {
    for (const gk of match.players) {
      if (gk.idx !== 0) continue;
      const towardGoal = gk.team === 0 ? b.vx < 0 : b.vx > 0;
      if (!towardGoal) continue;
      const d = dist(gk.x, gk.y, b.x, b.y);
      if (d < 46 && b.z < 70) {
        const highShot = b.z > 25;
        if (!highShot || match.rng() < 0.55) {
          const away = gk.team === 0 ? 1 : -1;
          b.vx = away * (140 + match.rng() * 120);
          b.vy = (b.y - gk.y) * 4 + (match.rng() - 0.5) * 160;
          b.z = 0; b.vz = 0;
          match.stats.saves++;
          match.shotLog.push({ type: 'save', team: gk.team, clock: match.clock });
          if (match.shotInFlight) {
            match.shotLog.push({ type: 'shot-save', team: match.shotInFlight.team, clock: match.clock });
            match.shotInFlight = null;
          }
          match.events.push('SAVE');
          break;
        }
      }
    }
  }

  // Sidelines and end lines bounce the ball back in (street-soccer
  // boards keep the game flowing; only the goal mouths are open).
  if (b.x - BALL_R < x) { b.x = x + BALL_R; b.vx = Math.abs(b.vx) * 0.55; }
  if (b.x + BALL_R > x + w) { b.x = x + w - BALL_R; b.vx = -Math.abs(b.vx) * 0.55; }
  if (b.y - BALL_R < y) { b.y = y + BALL_R; b.vy = Math.abs(b.vy) * 0.55; }
  if (b.y + BALL_R > y + h) { b.y = y + h - BALL_R; b.vy = -Math.abs(b.vy) * 0.55; }

  // A free ball is claimed by the first player who reaches it. A slow
  // ball is trapped by anyone close; the pass's intended receiver can
  // trap a fast pass too, so a back-pass never sails past the keeper
  // into their own net.
  const claimSpeed = Math.hypot(b.vx, b.vy);
  for (const p of match.players) {
    if (p.kickCooldown > 0) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    const isTarget = match.passTarget === p;
    if (d < KICK_RANGE && (claimSpeed < 340 || (isTarget && claimSpeed < 620))) {
      if (match.shotInFlight && p.team !== match.shotInFlight.team) {
        match.shotLog.push({ type: 'shot-claim', team: match.shotInFlight.team, clock: match.clock });
        match.shotInFlight = null;
      }
      match.passTarget = null;
      b.owner = p;
      p.hasBall = true;
      p.protect = 1.0;
      b.vx = 0; b.vy = 0;
      match.lastTouch = p.team;
      break;
    }
  }
}

function awardGoal(match, team) {
  match.score[team]++;
  match.goalTeam = team;
  match.shotLog.push({ type: 'goal', team, clock: match.clock });
  match.shotLog.push({
    type: 'goal-detail', team, clock: match.clock,
    bx: Math.round(match.ball.x), by: Math.round(match.ball.y),
    bvx: Math.round(match.ball.vx), bvy: Math.round(match.ball.vy),
    owner: match.ball.owner ? match.ball.owner.team : null,
    shot: match.shotInFlight ? match.shotInFlight.team : null,
  });
  if (match.shotInFlight) {
    match.shotLog.push({ type: 'shot-goal', team: match.shotInFlight.team, clock: match.clock });
    match.shotInFlight = null;
  }
  const scorer = match.players.find((p) => p.team === team && p.idx === 4) || null;
  match.goalScorer = scorer;
  match.phase = PHASE.GOAL;
  match.phaseTime = 0;
  match.crowdExcite = 1;
  match.shake = 7;
  match.ball.owner = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  const names = team === 0 ? HOME : AWAY;
  match.events.push(`GOAL ${names.short} #${scorer ? scorer.number : ''}`);
}

// Format the match clock as 12:34 of a 90-minute match.
export function clockText(match) {
  const minutes = Math.floor((match.clock / MATCH_SECONDS) * 90);
  const seconds = Math.floor((((match.clock / MATCH_SECONDS) * 90) % 1) * 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function halfText(match) {
  return match.half === 1 ? '1st HALF' : '2nd HALF';
}

// One fixed step of the match. `input` is the human's current actions.
export function stepMatch(match, input) {
  match.phaseTime += STEP;
  if (match.crowdExcite > 0) match.crowdExcite = Math.max(0, match.crowdExcite - STEP * 0.25);
  if (match.shake > 0) match.shake = Math.max(0, match.shake - STEP * 14);

  if (match.phase === PHASE.GOAL) {
    // Celebration: players jog, crowd jumps, then kickoff again.
    if (match.phaseTime > 2.6) {
      resetPositions(match, 1 - match.goalTeam);
      match.phase = PHASE.PLAY;
      match.phaseTime = 0;
    }
    return;
  }

  if (match.phase === PHASE.HALFTIME) {
    if (match.phaseTime > 2.5) {
      resetPositions(match, 1);
      match.half = 2;
      match.phase = PHASE.PLAY;
      match.phaseTime = 0;
    }
    return;
  }

  if (match.phase !== PHASE.PLAY) return;

  match.clock += STEP;

  // Half time and full time.
  if (match.half === 1 && match.clock >= HALF_SECONDS) {
    match.phase = PHASE.HALFTIME;
    match.phaseTime = 0;
    match.events.push('HALF TIME');
    return;
  }
  if (match.clock >= MATCH_SECONDS) {
    match.phase = PHASE.FULLTIME;
    match.phaseTime = 0;
    match.events.push('FULL TIME');
    return;
  }

  refreshControlled(match);

  // Human input drives the controlled player — unless the autopilot is
  // on, in which case the controlled player is just another AI player
  // (the autopilot exists so a test can play a full symmetric match
  // without a keyboard; it adds no new logic).
  const c = match.controlled;
  if (c && !match.autopilot) {
    const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    movePlayer(match, c, dx, dy, input.sprint);
    if (input.passPressed && c.hasBall) passBall(match, c, c.faceX, c.faceY);
    if (input.shootPressed && c.hasBall) shootBall(match, c, input.shootHigh);
    if (input.tacklePressed) tryTackle(match, c);
    if (input.clickPass) {
      if (c.hasBall) passBall(match, c, input.clickX - c.x, input.clickY - c.y);
    }
  }

  // Everyone else is AI — and the controlled player too, on autopilot.
  for (const p of match.players) {
    if (p === c && !match.autopilot) continue;
    updateAi(match, p, input);
  }

  updateBall(match);
}

// Start a match from the title screen.
export function startMatch(match) {
  match.phase = PHASE.PLAY;
  match.phaseTime = 0;
  match.clock = 0;
  match.score = [0, 0];
  match.half = 1;
  match.events = [];
  match.stats = { passes: 0, shots: 0, tackles: 0, saves: 0 };
  match.crowdExcite = 0;
  resetPositions(match, 0);
  match.controlled = match.players[4];
}

// Build a deterministic scene for a screenshot: title, mid-match,
// goal celebration, or the full-time board. No play is simulated; the
// state is posed from the seed so the shot is reproducible.
export function poseForShot(match, shot) {
  const { x, y, w, h } = PITCH;
  if (shot === 'title') {
    match.phase = PHASE.TITLE;
    return;
  }
  if (shot === 'play') {
    startMatch(match);
    match.score = [1, 0];
    match.clock = 68; // 34th minute
    match.half = 1;
    // Ball loose near the away box, both teams converging.
    resetPositions(match, 0);
    match.ball.owner = null;
    match.ball.x = x + w * 0.78;
    match.ball.y = y + h * 0.42;
    match.ball.vx = 260; match.ball.vy = 60;
    const homeFwd = match.players[4];
    homeFwd.x = x + w * 0.72; homeFwd.y = y + h * 0.38;
    const awayDef = match.players[7];
    awayDef.x = x + w * 0.8; awayDef.y = y + h * 0.5;
    const awayGk = match.players[5];
    awayGk.x = x + w - 30; awayGk.y = y + h * 0.42;
    match.controlled = homeFwd;
    match.phase = PHASE.PLAY;
    return;
  }
  if (shot === 'goal') {
    startMatch(match);
    match.score = [2, 1];
    match.clock = 141; // 70th minute
    match.half = 2;
    match.goalTeam = 0;
    match.goalScorer = match.players[4];
    match.phase = PHASE.GOAL;
    match.phaseTime = 1.2;
    match.crowdExcite = 1;
    match.ball.x = x + w + GOAL_W - 6;
    match.ball.y = y + h / 2 - 12;
    match.ball.owner = null;
    match.ball.vx = 0; match.ball.vy = 0;
    const scorer = match.players[4];
    scorer.x = x + w * 0.86; scorer.y = y + h * 0.44;
    return;
  }
  if (shot === 'end') {
    startMatch(match);
    match.score = [2, 1];
    match.clock = MATCH_SECONDS;
    match.half = 2;
    match.phase = PHASE.FULLTIME;
    match.phaseTime = 1;
    match.stats = { passes: 23, shots: 9, tackles: 11, saves: 4 };
    return;
  }
  match.phase = PHASE.TITLE;
}
