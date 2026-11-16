# 🎬 BattleFlame: Presentation Script

A script for showing the browser shooter to a customer, in a live demo or a screen-recorded
video. It runs about **3 minutes**. Shorter versions for a quick pitch or a social post are at
the end.

> **Live link:** https://ngothanhnam96.github.io/portfolio-AI-BattleFlame/
> (check the link before you present)

---

## Before you start

- [ ] Open the live link in Chrome or Edge, full screen (F11), sound **on**, a mouse plugged in.
- [ ] Clear saved records (DevTools → Application → Local Storage, keys starting `battleflame:`) so the menu shows no stars.
- [ ] Open **⚙ Cài đặt** and set the mouse sensitivity you like before the call.
- [ ] Have a phone ready with the same link, to show touch mode.
- [ ] Optional safety net: open a second tab with `?debug&play=ridge,waves,normal`. In the console, `__bf.god()` stops you dying mid-demo and `__bf.killAll()` clears a wave if time runs short.
- [ ] Practise once: the robots on **Huyền Thoại** shoot back hard. Demo on **Chiến Binh**.

---

## Main script (≈ 3 min)

### Scene 1: The hook (0:00 – 0:20)

**On screen:** the menu, with the arena slowly flying past behind it.

**Say (EN):**
> "This is BattleFlame, a first-person shooter that runs in a browser tab. There's no download,
> no plugin and no game engine. Every wall, robot and gun you'll see is built from code, and
> every sound is synthesised live."

**Say (VI):**
> "Đây là BattleFlame, một game bắn súng góc nhìn thứ nhất chạy ngay trong tab trình duyệt.
> Không cần cài, không plugin, không game engine. Mọi bức tường, robot và khẩu súng đều được
> dựng bằng code, mọi âm thanh đều tổng hợp trực tiếp."

---

### Scene 2: Choose the fight (0:20 – 0:40)

**On screen:** hover the mode cards, then the three arenas, then the difficulty buttons.

**Say:**
> "There are two modes. In Survival you hold out alone against waves of robots. In Capture
> you and three AI teammates fight five enemies over three points. There are three arenas:
> a refinery, a foggy container port and an open wind-farm ridge. Each one changes how you
> play: tight corners, short sight lines or long-range fights."

**Action:** choose **Sinh Tồn**, **Đồi Phong Điện**, **Chiến Binh**, then click **▶ Vào trận**.

---

### Scene 3: Move and shoot (0:40 – 1:20)

**On screen:** the camera drops into the ridge. Look around, sprint, jump onto a crate, crouch behind it.

**Say:**
> "It controls like a desktop shooter: mouse look, WASD, sprint, crouch and jump. You can jump
> onto crates and crouch behind them, and you slide along walls instead of sticking to them."

**Action:** when the "Đợt 1" banner appears, wait for the robots and fire short rifle bursts.

> "The rifle's spread opens up if you hold the trigger, which you can see in the crosshair.
> Short bursts are accurate. A headshot gets an orange hit marker, and a kill turns it red."

**Action:** take a hit on purpose and point at the red arc on screen.

> "When you're hit, this arc shows where the shot came from, and the minimap shows enemies
> for a moment after they fire."

---

### Scene 4: The arsenal (1:20 – 1:50)

**Action:** press **2** for the shotgun up close, **3** for the flamer, then **G** to throw a grenade.

**Say:**
> "There are four weapons: a rifle, a shotgun for close range, a flamethrower that sets robots
> on fire so they keep losing health, and a grenade that bounces off walls. Walls really block
> the blast, so cover matters for you and for them."

---

### Scene 5: The robots think (1:50 – 2:25)

**On screen:** a robot ducks behind cover when hurt, then peeks out.

**Say:**
> "The enemies aren't scripted. Each robot patrols and has a field of view. It reacts after a
> delay set by the difficulty, hears gunfire, takes cover when it's hurt and works out a route
> to you around the walls. On the hardest setting they react faster, aim better and hide more."

**Action:** press **Tab** to show the scoreboard, then **Esc** to show the pause menu and settings.

> "There's a scoreboard, a pause menu and settings for sensitivity, field of view and volume.
> Your best scores and rank are saved."

---

### Scene 6: Phone and close (2:25 – 3:00)

**On screen:** the phone. Open the link, tap **▶ Vào trận**, then use the move stick and the **BẮN** button.

> "On a phone you get twin-stick touch controls and a lighter graphics option. It's best with a
> mouse, but it plays anywhere."

**Closing line:**
> "BattleFlame shows what a browser can do with a small, clean codebase: real 3D, thinking
> enemies and a game that feels good to play, backed by 74 automated tests. We can build the
> same for your brand, your training scenario or your event: a game people open from a link
> and play in seconds."

---

## Selling points to have ready

Use these when the customer asks questions.

| They ask | You answer |
|----------|-----------|
| "Is this Unity or Unreal?" | Neither. It's hand-written WebGL and JavaScript with zero dependencies, so it loads fast and runs on any modern browser. |
| "Does it need an install or an account?" | No. You open a link and play. It can be hosted anywhere static files can go. |
| "Can it carry our brand?" | Yes. The arenas are plain text grids, and the colours, textures, weapon names and enemies are all defined in code. A branded arena or a themed event map is a small change. |
| "How smart are the enemies?" | They see within a field of view, hear shots, react with human-like delays, take cover and find paths around walls. There are three difficulty levels. |
| "Is it stable?" | 74 automated tests cover collision, hit detection, AI decisions, path finding, weapons, game modes and saves. A seeded match replays identically. |
| "Does it work on phones?" | Yes, with touch controls and a lighter graphics mode. A mouse and keyboard play best. |
| "Is it violent?" | The enemies are scrap robots. There's no blood and no human targets, so it suits a wide audience. |

---

## Short versions

### 30-second pitch

> "BattleFlame is a first-person shooter that runs straight from a link: no download, no
> engine, all hand-written WebGL. You fight waves of scrap robots or capture points with AI
> teammates across three arenas, with four weapons including a flamethrower. The robots take
> cover and hunt you down. It works on desktop and phones, and we can build one around your
> brand or event."

### Social post / message to a client

> 🔥 **BattleFlame**: a first-person shooter that runs in your browser.
>
> No download, no game engine. Real 3D written from scratch in WebGL.
>
> 🤖 Robots that see, hear, take cover and hunt you down
> 🔫 4 weapons, including a flamethrower and bouncing grenades
> 🗺️ 3 arenas, wave survival and capture-point battles with AI teammates
> 📱 Plays on desktop and phones, nothing to install
>
> Play it here: https://ngothanhnam96.github.io/portfolio-AI-BattleFlame/
> Want a game like this for your brand or event? Message me.

### Bài đăng tiếng Việt

> 🔥 **BattleFlame — Trận Chiến Lửa**: game bắn súng góc nhìn thứ nhất chơi ngay trên trình duyệt.
>
> Năm 2091, bầy robot Quân Tro chiếm các trạm nhiên liệu của châu thổ. Cùng đội Hộ Lửa cầm súng
> trường, súng phun lửa và lựu đạn giành lại từng cứ điểm. Robot biết nấp, biết nghe tiếng súng
> và biết tìm đường vòng tới chỗ bạn.
>
> Không cần cài đặt, chơi được cả trên điện thoại.
>
> Chơi ngay: https://ngothanhnam96.github.io/portfolio-AI-BattleFlame/
