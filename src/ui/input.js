// Keyboard, mouse (pointer lock) and touch twin-stick input, turned into the simulation's
// input object once per frame.

export const BINDINGS = [
  ["W A S D", "Di chuyển"], ["Chuột", "Nhìn / ngắm"], ["Chuột trái", "Bắn"], ["Shift", "Chạy nhanh"],
  ["Space", "Nhảy"], ["Ctrl / C", "Ngồi"], ["R", "Nạp đạn"], ["1–4 / lăn chuột", "Đổi vũ khí"],
  ["Q", "Vũ khí trước"], ["G", "Ném lựu đạn nhanh"], ["Tab", "Bảng điểm"], ["Esc / P", "Tạm dừng"],
];

const WEAPON_KEYS = { Digit1: "rifle", Digit2: "shotgun", Digit3: "flamer", Digit4: "grenade" };

export function createInput(canvas, touchRoot, settings) {
  const keys = new Set();
  const edges = new Set();
  let look = [0, 0];
  let mouseDown = false;
  let cycle = 0;
  let switchTo = null;
  let enabled = false;
  const touch = { active: false, stick: null, stickVec: [0, 0], lookId: null, lookLast: null, fire: false, crouch: false };
  const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;

  const onKey = (down) => (e) => {
    if (!enabled) return;
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (down) {
      if (!keys.has(e.code)) edges.add(e.code);
      keys.add(e.code);
      if (WEAPON_KEYS[e.code]) switchTo = WEAPON_KEYS[e.code];
    } else keys.delete(e.code);
  };
  window.addEventListener("keydown", onKey(true));
  window.addEventListener("keyup", onKey(false));
  window.addEventListener("blur", () => { keys.clear(); mouseDown = false; });

  canvas.addEventListener("mousedown", (e) => {
    if (!enabled || isTouch) return;
    if (document.pointerLockElement !== canvas) { lock(); return; }
    if (e.button === 0) { mouseDown = true; edges.add("Fire"); }
  });
  window.addEventListener("mouseup", (e) => { if (e.button === 0) mouseDown = false; });
  window.addEventListener("mousemove", (e) => {
    if (!enabled || document.pointerLockElement !== canvas) return;
    look[0] += e.movementX;
    look[1] += e.movementY;
  });
  canvas.addEventListener("wheel", (e) => {
    if (!enabled) return;
    e.preventDefault();
    cycle += e.deltaY > 0 ? 1 : -1;
  }, { passive: false });

  function lock() {
    if (isTouch) return;
    try {
      const p = canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    } catch { /* not allowed right now */ }
  }

  // ---- touch ---------------------------------------------------------------------------
  const stickEl = touchRoot?.querySelector(".stick");
  const knobEl = touchRoot?.querySelector(".knob");
  function onTouchStart(e) {
    if (!enabled) return;
    for (const t of e.changedTouches) {
      const btn = t.target.closest?.("[data-btn]");
      if (btn) {
        const b = btn.dataset.btn;
        if (b === "fire") { touch.fire = true; edges.add("Fire"); }
        else if (b === "jump") edges.add("Space");
        else if (b === "reload") edges.add("KeyR");
        else if (b === "swap") cycle += 1;
        else if (b === "nade") edges.add("KeyG");
        else if (b === "crouch") touch.crouch = !touch.crouch;
        else if (b === "pause") edges.add("KeyP");
        btn.classList.add("on");
        if (b === "fire") touch.fireId = t.identifier;
        e.preventDefault();
        continue;
      }
      if (t.clientX < window.innerWidth * 0.45 && touch.stick == null) {
        touch.stick = { id: t.identifier, x: t.clientX, y: t.clientY };
        if (stickEl) { stickEl.style.left = `${t.clientX}px`; stickEl.style.top = `${t.clientY}px`; stickEl.classList.add("on"); }
      } else if (touch.lookId == null) {
        touch.lookId = t.identifier;
        touch.lookLast = [t.clientX, t.clientY];
      }
      e.preventDefault();
    }
  }
  function onTouchMove(e) {
    for (const t of e.changedTouches) {
      if (touch.stick && t.identifier === touch.stick.id) {
        let dx = t.clientX - touch.stick.x, dy = t.clientY - touch.stick.y;
        const l = Math.hypot(dx, dy), R = 56;
        if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
        touch.stickVec = [dx / R, dy / R];
        if (knobEl) knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      } else if (t.identifier === touch.lookId) {
        look[0] += (t.clientX - touch.lookLast[0]) * 2.2;
        look[1] += (t.clientY - touch.lookLast[1]) * 2.2;
        touch.lookLast = [t.clientX, t.clientY];
      }
    }
    e.preventDefault();
  }
  function onTouchEnd(e) {
    for (const t of e.changedTouches) {
      if (touch.stick && t.identifier === touch.stick.id) {
        touch.stick = null; touch.stickVec = [0, 0];
        if (knobEl) knobEl.style.transform = "";
        stickEl?.classList.remove("on");
      }
      if (t.identifier === touch.lookId) touch.lookId = null;
      if (t.identifier === touch.fireId) { touch.fire = false; touch.fireId = null; }
    }
    touchRoot?.querySelectorAll("[data-btn].on").forEach((b) => { if (b.dataset.btn !== "crouch" || !touch.crouch) b.classList.remove("on"); });
  }
  if (touchRoot) {
    touchRoot.addEventListener("touchstart", onTouchStart, { passive: false });
    touchRoot.addEventListener("touchmove", onTouchMove, { passive: false });
    touchRoot.addEventListener("touchend", onTouchEnd);
    touchRoot.addEventListener("touchcancel", onTouchEnd);
  }

  /** Read and reset this frame's input. */
  function poll() {
    const s = settings();
    const k = (c) => keys.has(c);
    const sens = 0.0022 * s.sensitivity;
    const out = {
      forward: (k("KeyW") || k("ArrowUp") ? 1 : 0) - (k("KeyS") || k("ArrowDown") ? 1 : 0) - touch.stickVec[1],
      strafe: (k("KeyD") || k("ArrowRight") ? 1 : 0) - (k("KeyA") || k("ArrowLeft") ? 1 : 0) + touch.stickVec[0],
      look: [-look[0] * sens, -look[1] * sens * (s.invertY ? -1 : 1)],
      jump: edges.has("Space") || k("Space"),
      crouch: k("ControlLeft") || k("KeyC") || touch.crouch,
      sprint: k("ShiftLeft") || k("ShiftRight") || Math.hypot(...touch.stickVec) > 0.95,
      fire: mouseDown || touch.fire,
      firePressed: edges.has("Fire"),
      reload: edges.has("KeyR"),
      switchTo: switchTo ?? (edges.has("KeyQ") ? "__last" : null),
      cycle: Math.sign(cycle),
      quickThrow: edges.has("KeyG"),
      scoreboard: k("Tab"),
      pause: edges.has("KeyP") || edges.has("Escape"),
    };
    look = [0, 0];
    cycle = 0;
    switchTo = null;
    edges.clear();
    return out;
  }

  return {
    poll, lock, isTouch,
    get locked() { return document.pointerLockElement === canvas; },
    enable(on) {
      enabled = on;
      keys.clear(); edges.clear(); mouseDown = false; look = [0, 0];
      touch.fire = false; touch.stickVec = [0, 0]; touch.stick = null; touch.lookId = null;
      if (!on && document.pointerLockElement === canvas) document.exitPointerLock?.();
    },
  };
}
