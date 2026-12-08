// Sundown Strikers — tuning constants. One clear job: every number the
// match runs on lives here, so difficulty and feel are tuned in one place.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// HUD strip at the top; the pitch fills the rest.
export const HUD_H = 64;
export const PITCH = {
  x: 40, y: HUD_H + 24, w: 1200, h: 560,
};
export const GOAL_W = 26;          // goal mouth depth drawn outside the pitch
export const GOAL_H = 170;         // goal mouth height
export const BALL_R = 9;
export const PLAYER_R = 16;

// Match: 180 real seconds of play, clocked as a 90-minute match.
export const MATCH_SECONDS = 180;
export const HALF_SECONDS = 90;
export const STEP = 1 / 60;        // fixed 60 Hz simulation step

// Movement (pitch units per second).
export const WALK_SPEED = 200;
export const SPRINT_SPEED = 300;
export const SPRINT_DRAIN = 34;    // stamina points per second while sprinting
export const STAMINA_REGEN = 16;   // stamina points per second otherwise
export const STAMINA_MAX = 100;

// Ball physics.
export const BALL_FRICTION = 0.92; // velocity kept per second (exponential)
export const BALL_MAX_SPEED = 780;
export const PASS_SPEED = 520;
export const SHOT_SPEED = 760;
export const SHOT_LIFT = 260;      // vertical speed of a rising shot
export const BALL_GRAVITY = 520;   // vertical deceleration of a lifted ball
export const KICK_RANGE = 34;      // how close a player must be to touch the ball
export const TACKLE_RANGE = 30;

// Teams: Sundown Strikers (home, amber) vs Riverside Rovers (away, teal).
export const HOME = {
  name: 'Sundown Strikers', short: 'SUN', color: '#f59e0b', trim: '#7c2d12',
  numbers: [1, 4, 5, 9, 10],
};
export const AWAY = {
  name: 'Riverside Rovers', short: 'RIV', color: '#14b8a6', trim: '#134e4a',
  numbers: [1, 2, 6, 7, 11],
};

// Formation spots, as fractions of the pitch (x from own goal, y across).
// [goalkeeper, defender, defender, forward, forward]
export const FORMATION = [
  { x: 0.06, y: 0.50 },
  { x: 0.30, y: 0.22 },
  { x: 0.30, y: 0.78 },
  { x: 0.62, y: 0.30 },
  { x: 0.62, y: 0.70 },
];

export const DEFAULT_SEED = 20261207;
