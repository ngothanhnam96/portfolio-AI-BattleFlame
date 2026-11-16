// Bot brains. `decide` is a pure state machine: the game hands it what the bot can sense and it
// returns what the bot wants to do. Movement, path finding and shooting happen in game.js.
//
//   patrol ──sees/hears──▶ alert ──reaction time──▶ shoot ◀──▶ cover
//      ▲                     │ (nothing in sight)     │ lost sight
//      └──── reached last known position ── chase ◀───┘

export const DIFFICULTY = {
  easy: { id: "easy", name: "Tân Binh", reaction: 0.85, aimError: 0.075, fireMul: 1.45, hpMul: 0.85, damageMul: 0.55, coverChance: 0.25, sight: 32 },
  normal: { id: "normal", name: "Chiến Binh", reaction: 0.5, aimError: 0.048, fireMul: 1.15, hpMul: 1, damageMul: 0.8, coverChance: 0.5, sight: 40 },
  hard: { id: "hard", name: "Huyền Thoại", reaction: 0.28, aimError: 0.03, fireMul: 1, hpMul: 1.2, damageMul: 1.05, coverChance: 0.75, sight: 50 },
};
export const difficultyById = (id) => DIFFICULTY[id] ?? DIFFICULTY.normal;

export const BOT_TYPES = {
  grunt: { id: "grunt", name: "Lính Tro", hp: 100, speed: 3.6, radius: 0.4, height: 1.8, damage: 9, interval: 0.3, burst: 3, burstGap: 0.9, range: 38, score: 100, holdRange: 0 },
  scout: { id: "scout", name: "Én Tro", hp: 65, speed: 5.4, radius: 0.35, height: 1.6, damage: 6, interval: 0.17, burst: 4, burstGap: 0.8, range: 28, score: 150, holdRange: 0 },
  brute: { id: "brute", name: "Khổng Tro", hp: 280, speed: 2.6, radius: 0.55, height: 2.3, damage: 20, interval: 0.9, burst: 1, burstGap: 0.4, range: 18, score: 250, holdRange: 7 },
};

export const STATES = ["patrol", "alert", "shoot", "cover", "chase", "dead"];

export function createBrain() {
  return { state: "patrol", since: 0, alertUntil: 0, lastKnown: null, lastSeen: -Infinity, coverUntil: 0, coverReadyAt: 0, strafe: 1, strafeAt: 0 };
}

function enter(brain, state, now) {
  brain.state = state;
  brain.since = now;
}

/**
 * Decide what a bot wants this tick.
 * @param brain  the bot's brain (mutated: state transitions)
 * @param sense  { target: {pos, eye}|null, heard: pos|null, hpFrac, objective: pos|null,
 *                 atGoal, dist (to target), coverSpot: pos|null }
 * @returns intent { goal, face, fire, crouch, strafe, wantCover }
 */
export function decide(brain, sense, now, rng, diff, type = BOT_TYPES.grunt) {
  const intent = { goal: null, face: null, fire: false, crouch: false, strafe: 0, wantCover: false };
  if (brain.state === "dead") return intent;
  const t = sense.target;
  if (t) {
    brain.lastKnown = t.pos;
    brain.lastSeen = now;
  }

  switch (brain.state) {
    case "patrol": {
      intent.goal = sense.objective;
      if (t) {
        enter(brain, "alert", now);
        brain.alertUntil = now + diff.reaction * (0.7 + 0.6 * rng.next());
      } else if (sense.heard) {
        brain.lastKnown = sense.heard;
        enter(brain, "alert", now);
        brain.alertUntil = now + diff.reaction;
      }
      break;
    }
    case "alert": {
      intent.face = t ? t.eye : brain.lastKnown;
      if (now >= brain.alertUntil) enter(brain, t ? "shoot" : "chase", now);
      break;
    }
    case "shoot": {
      if (t) {
        intent.face = t.eye;
        intent.fire = (sense.dist ?? 0) <= type.range;
        if (type.holdRange && (sense.dist ?? 0) > type.holdRange) intent.goal = t.pos;
        if ((sense.dist ?? 0) > type.range) intent.goal = t.pos;
        if (now >= brain.strafeAt) {
          brain.strafe = rng.chance(0.5) ? 1 : -1;
          brain.strafeAt = now + 0.8 + rng.next() * 1.2;
        }
        intent.strafe = type.holdRange ? 0 : brain.strafe;
        if (sense.hpFrac < 0.45 && now >= brain.coverReadyAt) {
          brain.coverReadyAt = now + 8;
          if (rng.next() < diff.coverChance) {
            enter(brain, "cover", now);
            brain.coverUntil = now + 2.2 + rng.next() * 1.2;
          }
        }
      } else if (now - brain.lastSeen > 0.8) {
        enter(brain, "chase", now);
      } else {
        intent.face = brain.lastKnown;
      }
      break;
    }
    case "cover": {
      intent.wantCover = true;
      intent.goal = sense.coverSpot;
      intent.crouch = Boolean(sense.atGoal);
      if (t && sense.atGoal) {
        // Cover that does not hide you is no cover: fight back.
        enter(brain, "shoot", now);
      } else if (now >= brain.coverUntil) {
        brain.coverReadyAt = now + 6;
        enter(brain, t ? "shoot" : "chase", now);
      }
      break;
    }
    case "chase": {
      intent.goal = brain.lastKnown;
      if (t) {
        enter(brain, "shoot", now);
        intent.face = t.eye;
      } else if (sense.atGoal || now - brain.lastSeen > 10 || !brain.lastKnown) {
        enter(brain, "patrol", now);
      }
      break;
    }
    default:
      enter(brain, "patrol", now);
  }
  return intent;
}

/** A bot that takes damage turns toward where it came from. */
export function onDamaged(brain, from, now, diff) {
  if (brain.state === "dead") return;
  brain.lastKnown = from;
  if (brain.state === "patrol") {
    enter(brain, "alert", now);
    brain.alertUntil = now + diff.reaction * 0.6;
  }
}

export function kill(brain, now) {
  enter(brain, "dead", now);
}
