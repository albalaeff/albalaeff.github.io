/* How I build with AI. Both paths share the goal, the checks and the
   return trip. The canvas follows the positions of the HTML and SVGs. */
(() => {
  "use strict";

  if (!window.Path2D || !window.ResizeObserver || !window.IntersectionObserver) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let still = reduce.matches;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const turn = 2 * Math.PI;
  const bleed = 16; // Room for glows beyond the first tile and the return path.
  const green = "#16b975";
  const glyphs = {
    idea: "M-6-5H6V4H0L-4 7V4H-6Z",
    code: "M-4-4L-8 0L-4 4M4-4L8 0L4 4M1.5-6L-1.5 6",
    check: "M-6 0L-2 4L6-5",
    car: "M-7.5 3V-.5L-5-1.3L-3.2-4.6H2.8L5.2-1.3L7.5-.5V3ZM-5.6 4.1a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0M2.2 4.1a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0",
    bag: "M-5.2-2.6H5.2L6 6H-6ZM-2.7-.4V-3.8a2.7 2.7 0 0 1 5.4 0V-.4",
    people: "M-5-3.4a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M-7.4 5.6V4.7a4 4 0 0 1 4-4H-1.6a4 4 0 0 1 4 4V5.6M2.8-5.7a2.5 2.5 0 0 1 0 4.6M4.6 1a4 4 0 0 1 2.9 3.7V5.6",
    peak: "M-8 5.4L-1.8-6L2 .8L3.8-2L8 5.4ZM-4.2-1.4L-2-.2L.4-2",
  };
  const detailed = ["car", "bag", "people", "peak"]; // Drawn with a finer line.
  const symbols = Object.fromEntries(Object.entries(glyphs).map(([k, d]) => [k, new Path2D(d)]));
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const smooth = (t) => t * t * (3 - 2 * t);
  const move = (el, value) => el.setAttribute("transform", value);

  const root = document.querySelector(".workflow");
  if (!root) return;
  const cycle = 11.8;
  const blue = "#147aff";
  const coral = "#d97757";
  const travel = 1.5;
  const codexCheck = 6.05;
  // Launch the two outside tasks first so their icons separate before
  // the middle task leaves Claude. Keep the entries in diagram order.
  const threads = [
    { color: "#d18a1c", symbol: "car", sent: 1.97, starts: 3.27, ends: 5.85 },
    { color: coral, symbol: "bag", sent: 2.55, starts: 3.85, ends: 5.18 },
    { color: "#b05a9e", symbol: "people", sent: 2.22, starts: 3.52, ends: 6.55 },
  ];
  const merges = [codexCheck, ...threads.map(({ ends }) => ends + travel)].sort((a, b) => a - b);
  // One arrival effect per tile, in the same order as the slots in the HTML.
  const stops = [
    { at: [0], color: blue, delay: 0.2, corner: 1 },
    { at: [1.4], color: blue, delay: 0.15, corner: 0.5 },
    { at: [1.62], color: coral, delay: 0.15, corner: 0.5 },
    { at: [3.42], color: "#7859ff", delay: 0.22, corner: 0.5 },
    ...threads.map(({ color, starts }) => ({ at: [starts], color, delay: 0.12, corner: 0.6, card: true })),
    { at: merges, color: green, delay: 0.24, corner: 0.5 },
  ];

  // The paths use distance along the workflow (s) and offset across it.
  // On a phone the two rows become two columns to the left of the copy.
  function routes({ line, point, back, mobile, size }) {
    const [alex, dot, claude, codex] = line;
    const rows = line.slice(4, -1), github = line.at(-1);
    const links = [];
    function lane(a, b) {
      const start = a.s + a.half * 0.8, end = b.s - b.half * 0.8;
      const mid = (start + end) / 2;
      return "M" + point(start, a.offset) +
        "C" + point(mid, a.offset) + " " + point(mid, b.offset) + " " + point(end, b.offset);
    }

    links.push({ d: lane(alex, dot), color: blue, start: 0.1, end: 1.65, symbol: "idea" });
    links.push({ d: lane(alex, claude), color: coral, start: 0.36, end: 1.91, symbol: "idea" });

    ["#009fd9", "#5260ff", "#9852ef"].forEach((color, i) => {
      const spread = (i - 1) * size * (mobile ? 0.23 : 0.53);
      const pos = (f, y) => point(dot.s + (codex.s - dot.s) * f, dot.offset + y);
      const d = "M" + pos(0, 0) + "C" + pos(0.28, 0) + " " + pos(0.26, spread) + " " + pos(0.5, spread) +
        "S" + pos(0.72, 0) + " " + pos(1, 0);
      links.push({ d, color, start: 1.85 + i * 0.21, end: 3.65 + i * 0.21, symbol: "code" });
    });
    links.push({ d: lane(codex, github), color: "#5260ff", start: 4.42, end: codexCheck, symbol: "check" });

    // On small screens the agents sit in a triangle. Open the paths
    // above their icons, then send all three checks down a shared line.
    const group = { ...codex, offset: claude.offset };
    const exit = lane(group, github);
    threads.forEach(({ color, symbol, sent, ends }, i) => {
      const row = rows[i];
      let d = lane(claude, row);
      if (mobile) {
        const mid = (claude.s + group.s) / 2;
        const spread = claude.offset + (i - 1) * size * 0.23;
        d = "M" + point(claude.s, claude.offset) +
          "C" + point(mid, claude.offset) + " " + point(mid - 38, spread) + " " + point(mid, spread) +
          "S" + point(row.s - 34, row.offset) + " " + point(row.s, row.offset);
      }
      links.push({ d, color, start: sent, end: sent + travel, symbol });
      links.push({
        d: mobile ? exit : lane(row, github), color, start: ends, end: ends + travel, symbol: "check",
        // Only stroke the shared path once, in Claude’s color.
        packetOnly: mobile && i !== 1,
      });
    });
    links.push({ d: back, color: blue, start: 8.55, end: cycle - 0.04, symbol: "peak" });
    return links;
  }

  function createGraph() {
    const canvas = root.querySelector(".workflow__graph");
    const ctx = canvas?.getContext("2d");
    if (!ctx) return null;

    const steps = root.querySelector(".workflow__steps");
    // A tile moves inside its slot, so the slot can be measured at any time.
    const slots = [...steps.querySelectorAll("[data-node], .workflow__slot")];
    const tiles = slots.map((slot) => slot.firstElementChild);
    const feedback = root.querySelector(".workflow__feedback");
    const merged = root.querySelector(".workflow__merged");
    const check = merged.querySelector("path");
    const toggle = root.querySelector(".workflow__toggle");
    const progress = toggle.querySelector(".workflow__progress");
    let mobile, width, height, places, links, top, badgeScale;
    let pausedAt = null;
    let time = 0, last = 0, frame = 0, visible = false;
    let follower = null;

    // Sample each curve once per resize. Animation then uses distance along the
    // curve, including around corners, without measuring layout on every frame.
    function link({ d, ...details }) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      const length = path.getTotalLength();
      const count = Math.max(1, Math.ceil(length / 2));
      const points = Array.from({ length: count + 1 }, (_, i) => path.getPointAtLength(i * length / count));
      const at = (u) => {
        const n = clamp(u) * count;
        const a = points[Math.floor(n)], b = points[Math.ceil(n)];
        const f = n % 1;
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      };
      return { path: new Path2D(d), length, at, ...details };
    }

    function layout() {
      const box = steps.getBoundingClientRect();
      const rects = slots.map((el) => el.getBoundingClientRect());
      if (!box.width || !box.height) return;
      mobile = rects[1].top > rects[0].bottom;
      const size = rects[0].width;
      badgeScale = mobile ? 0.52 : Math.min(1, box.width / 1050);
      places = rects.map((r) => ({
        x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, w: r.width, h: r.height,
      }));
      const right = Math.max(...places.map((p) => p.x + p.w / 2));
      const bottom = Math.max(...places.map((p) => p.y + p.h / 2));
      const label = feedback.getBoundingClientRect();
      const returnY = label.top + label.height / 2 - box.top;
      top = mobile ? 0 : Math.floor(returnY) - 16;
      width = Math.ceil(mobile ? right + 16 : box.width) + 2 * bleed;
      height = Math.ceil(mobile ? box.height : bottom + 52 - top) + 2 * bleed;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      canvas.style.left = -bleed + "px";
      canvas.style.top = top - bleed + "px";
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.translate(bleed, bleed - top);
      ctx.lineJoin = ctx.lineCap = "round";

      // Work in the direction of travel. On phones the same paths run down
      // the left of the text, with the feedback line on the outside.
      const axis = mobile ? places[0].x : places[0].y;
      const point = (s, offset = 0) => mobile ? (axis + offset) + " " + s : s + " " + (axis + offset);
      const line = places.map((p) => mobile
        ? { s: p.y, offset: p.x - axis, half: p.h / 2 }
        : { s: p.x, offset: p.y - axis, half: p.w / 2 });
      const radius = mobile ? 18 : 32;
      const outer = (mobile ? 2 : returnY) - axis;
      const from = line[line.length - 1].s, to = line[0].s;
      const back = "M" + point(from) + "L" + point(from, outer + radius) +
        "Q" + point(from, outer) + " " + point(from - radius, outer) +
        "L" + point(to + radius, outer) + "Q" + point(to, outer) + " " + point(to, outer + radius) +
        "L" + point(to);
      links = routes({ line, point, back, size, mobile }).map(link);
      draw();
    }

    function circle(x, y, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, turn);
      ctx.fill();
    }

    function glow(x, y, r, color) {
      const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, color);
      fill.addColorStop(1, color.slice(0, 7) + "00");
      circle(x, y, r, fill);
    }

    function badge(x, y, symbol, color, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      circle(0, 0, 15, dark.matches ? "#161617" : "#ffffff");
      circle(0, 0, 13, color);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = detailed.includes(symbol) ? 1.7 : 2;
      ctx.stroke(symbols[symbol]);
      ctx.restore();
    }

    function track(edge) {
      if (edge.packetOnly) return;
      const { path, at, color } = edge;
      ctx.strokeStyle = color + (dark.matches ? "88" : "59");
      ctx.lineWidth = 1.8;
      ctx.stroke(path);
      // Chevrons also convey direction when motion is disabled.
      const marks = edge === links[links.length - 1] ? [0.28, 0.72] : [0.5];
      for (const n of marks) {
        const p = at(n);
        const a = at(n - 0.01), b = at(n + 0.01);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
        ctx.beginPath();
        ctx.moveTo(-3, -4);
        ctx.lineTo(1, 0);
        ctx.lineTo(-3, 4);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // A soft comet trail follows each packet. The checks turn it green on the way.
    function packet(edge) {
      const { start, end, at, symbol, length } = edge;
      const u = (time - start) / (end - start);
      if (u <= 0 || u >= 1) return;
      const back = edge === links[links.length - 1];
      const color = symbol === "check" && u >= 0.5 ? green : edge.color;
      const p = at(u);
      // Keep the disappearing tail continuous as the symbol passes under a tile.
      ctx.save();
      ctx.globalAlpha = clamp((1 - u) * 7);
      const tail = Math.max(0, u - (mobile ? 70 : 132) / length);
      const q = at(tail);
      const trail = ctx.createLinearGradient(q.x, q.y, p.x, p.y);
      trail.addColorStop(0, color + "00");
      trail.addColorStop(0.7, color + "a8");
      trail.addColorStop(1, color);
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      for (let k = 1; k <= 32; k++) {
        const v = at(tail + (u - tail) * k / 32);
        ctx.lineTo(v.x, v.y);
      }
      ctx.strokeStyle = trail;
      ctx.save();
      ctx.globalAlpha *= 0.14;
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 3.2;
      ctx.stroke();
      glow(p.x, p.y, mobile ? 17 : 30, color + "66");
      if (back && mobile) {
        circle(p.x, p.y, 4.5, color);
        circle(p.x, p.y, 2, "#fff");
      } else {
        const scale = badgeScale * clamp(Math.min(u, 1 - u) * 3.2);
        const pop = symbol === "check" ? 0.18 * badgeScale * Math.sin(clamp((u - 0.5) * 7) * Math.PI) : 0;
        badge(p.x, p.y, symbol === "check" && u < 0.5 ? "code" : symbol, color, scale + pop);
      }
      ctx.restore();
    }

    // Each receiver lights up on every arrival. A green check appears on
    // GitHub with the first branch and stays until the last one is in.
    function receive(place, i) {
      const { at, color, delay, corner, card } = stops[i];
      const arrivals = at.map((t) => {
        const age = (time + cycle - t) % cycle;
        const energy = still ? 0 : clamp(age / 0.15) * clamp(1 - age / 1.55);
        return { age, energy, lift: Math.sin(clamp(age / 0.84) * Math.PI) * energy, t: clamp((age - delay) / 0.88) };
      });
      const energy = Math.max(...arrivals.map((a) => a.energy));
      const lift = Math.max(...arrivals.map((a) => a.lift));
      const offsetY = (mobile ? -2 : -5) * lift;
      const tileScale = 1 + lift * 0.10;
      const { x } = place;
      const y = place.y + offsetY;
      const halfW = place.w * tileScale / 2, halfH = place.h * tileScale / 2;

      if (energy > 0) {
        ctx.save();
        ctx.globalAlpha = energy;
        // The glow follows the shape of a wide card as well as a square tile.
        ctx.translate(x, y);
        ctx.scale(halfW / halfH, 1);
        glow(0, 0, mobile ? halfH + 20 : halfH * 2.1, color + "b0");
        ctx.restore();
      }
      for (const { energy: strength, t } of arrivals) {
        if (strength <= 0 || t <= 0 || t >= 1 || !ctx.roundRect) continue;
        ctx.save();
        // Keep the ripples between the cards and clear of the captions.
        const gap = card ? 2 + t * 5 : 5 + t * (mobile ? 5 : 12);
        const w = halfW + gap, h = halfH + gap;
        ctx.globalAlpha = (1 - t) ** 2;
        ctx.beginPath();
        // Offset the tile's own corners by the same gap as its sides.
        ctx.roundRect(x - w, y - h, w * 2, h * 2, halfH * corner + gap);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        // Keep the sparks outside the stroke, including at the rounded corners.
        if (card) {
          ctx.restore();
          continue;
        }
        for (let k = 0; k < 10; k++) {
          const a = k * turn / 10 + 0.28;
          const dx = Math.cos(a), dy = Math.sin(a);
          const edge = corner === 1 ? h : Math.min(w / Math.abs(dx), h / Math.abs(dy));
          const d = edge + 4 + (k % 2 && !mobile ? t * 5 : 0);
          circle(x + dx * d, y + dy * d, 2.4 - t, color);
        }
        ctx.restore();
      }

      tiles[i].style.transform = lift > 0 ? "translateY(" + offsetY + "px) scale(" + tileScale + ")" : "";

      if (i === stops.length - 1) {
        const first = arrivals[0].age, final = arrivals[arrivals.length - 1].age;
        const appear = clamp((first - 0.46) / 0.32);
        const fade = final > first ? 1 : clamp((2.3 - final) / 0.24);
        const pop = Math.max(...arrivals.map(({ age }) => Math.sin(clamp((age - 0.46) / 0.32) * Math.PI)));
        merged.style.transform = "scale(" + (still ? 1 : (appear + 0.32 * pop) * fade) + ")";
        check.style.strokeDasharray = (still ? 1 : clamp((first - 0.58) * 4)) + " 1";
      }
    }

    const beat = (t, duration) => Math.sin(Math.PI * clamp((time - t) / duration)) ** 2;

    function draw() {
      if (!places) return;
      const state = { time, beat, phase: turn * time / cycle, mobile: mobile && visible, still };
      animateShared(state);
      if (follower && (follower.visible || still)) follower.draw(still ? cycle : time);
      if (!visible && !still) return;
      animateClaude(state);
      ctx.clearRect(-bleed, top - bleed, width, height);
      links.forEach(track);
      places.forEach(receive);
      if (!still) links.forEach(packet);
      feedback.classList.toggle("is-active", !still && time > 9.84 && time < 10.48);
      progress.style.strokeDasharray = time / cycle + " 1";
    }

    function tick(now) {
      if (last) time = (time + Math.min(now - last, 64) / 1000) % cycle;
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      // The résumé can still animate its shared marks while this view is paused off screen.
      if (visible && pausedAt !== null) time = pausedAt;
      toggle.hidden = still;
      draw();
      const playing = visible ? pausedAt === null : follower?.visible;
      if (playing && !still && !document.hidden) frame = requestAnimationFrame(tick);
    }

    toggle.addEventListener("click", () => {
      const pause = pausedAt === null;
      pausedAt = pause ? time : null;
      root.classList.toggle("is-paused", pause);
      toggle.setAttribute("aria-label", pause ? "Play workflow animation" : "Pause workflow animation");
      root.dispatchEvent(new Event("workflowmotion"));
      sync();
    });
    new ResizeObserver(layout).observe(steps);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(root);
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", (event) => {
      still = event.matches;
      sync();
    });
    dark.addEventListener("change", draw);

    // Another view can share the clock. It runs when either view is visible,
    // without painting a hidden canvas.
    function follow(element, drawView) {
      follower = { visible: false, draw: drawView };
      new IntersectionObserver(([entry]) => { follower.visible = entry.isIntersecting; sync(); }).observe(element);
    }

    root.classList.add("is-drawn");
    layout();
    return { follow };
  }

  const parts = (root, names) => Object.fromEntries(names.map((name) => [name, root?.querySelector(`[data-${name}]`)]));
  const rest = (elements) => {
    for (const el of elements) {
      el.removeAttribute("transform");
      el.removeAttribute("opacity");
    }
  };

  // The Octocat follows the checks and looks up as the merge returns.
  function animateCat(cat, { beat, phase }, { waiting, done, left, right }) {
    const wait = beat(...waiting), cheer = beat(...done);
    const angle = 3 * Math.sin(phase * 3) - 10 * wait + 8 * cheer;
    move(cat.octocat, `translate(${-2 * wait} ${1.6 * Math.sin(phase * 4) - 4 * cheer}) rotate(${angle} 50 65)`);
    move(cat["ear-left"], `rotate(${-20 * (beat(...left[0]) + beat(...left[1]))} 32 36)`);
    move(cat["ear-right"], `rotate(${18 * (beat(...right[0]) + beat(...right[1]))} 68 36)`);
    move(cat.tail, `rotate(${3 + 10 * Math.sin(phase * 5) + 19 * cheer} 40 81)`);
  }
  const catParts = ["octocat", "tail", "ear-left", "ear-right"];

  const codexMarks = parts(root, ["plush", "gaze", "eyes", "cloud", "prompt", "cursor"]);
  const cat = parts(root, catParts);

  function animateShared({ time, beat, phase, mobile, still }) {
    const { plush, gaze, eyes, cloud, prompt, cursor } = codexMarks;
    if (still) return rest([...Object.values(codexMarks), ...Object.values(cat)]);
    // Dot looks towards the incoming message, blinks and turns to Codex.
    const nod = beat(1.38, 0.62);
    const look = 5 * beat(1.55, 2.4) - 4.5 * beat(0, 1.65) + Math.sin(phase * 2);
    const blink = beat(1.49, 0.24) + beat(4.83, 0.22) + beat(5.14, 0.19) + beat(8.13, 0.23);
    const bob = 2.7 * Math.sin(3 * phase) + 3 * nod;
    const tilt = 5 * Math.sin(2 * phase) + 10 * beat(1.8, 1.2);
    move(plush, `translate(0 ${bob}) rotate(${tilt} 50 50)`);
    move(gaze, mobile ? `translate(0 ${look})` : `translate(${look} ${1.4 * Math.cos(phase * 3)})`);
    move(eyes, `translate(0 43) scale(1 ${1 - 0.95 * blink}) translate(0 -43)`);

    // The shell rolls around the stationary terminal as the branches arrive.
    const spin = 360 * smooth(clamp((time - 3.18) / 2.26)) + 6 * Math.sin(2 * phase);
    const build = beat(3.1, 2.4);
    const type = beat(3.48, 0.44) + beat(3.92, 0.44) + beat(4.36, 0.44);
    const pulse = 1 + 0.06 * build + 0.026 * Math.sin(phase * 4);
    move(cloud, `translate(12 12) rotate(${spin}) scale(${pulse}) translate(-12 -12)`);
    move(prompt, `translate(${type * 1.55} 0)`);
    move(cursor, `translate(16.2 0) scale(${1 - 0.5 * type} 1) translate(-16.2 0)`);
    cursor.setAttribute("opacity", String(1 - 0.86 * Math.sin(phase * 4) ** 8));

    animateCat(cat, { beat, phase }, {
      waiting: [merges[0] - 1.2, 2.8], done: [merges.at(-1), 1.15],
      left: [[1.6, 0.44], [merges[0] - 0.2, 0.36]], right: [[merges[2] - 0.1, 0.36], [9.7, 0.48]],
    });
  }

  const { core } = parts(root, ["core"]);
  const cards = [...root.querySelectorAll(".workflow__card")].map((card) => ({
    card,
    bar: card.querySelector("[data-bar]"),
    legs: card.querySelectorAll("[data-leg]"),
    ...parts(card, ["bot", "look", "arm-left", "arm-right"]),
  }));

  function animateClaude({ time, beat, phase, still }) {
    if (still) {
      rest([core]);
      for (const { card, bar, bot, look, legs, "arm-left": left, "arm-right": right } of cards) {
        rest([bot, look, left, right, ...legs]);
        bar.style.transform = bar.style.opacity = "";
        card.classList.remove("is-running");
      }
      return;
    }

    // The spark opens up for the message, then gives a small push to every task.
    const push = threads.reduce((sum, { sent }) => sum + beat(sent - 0.12, 0.42), 0);
    const swell = 1 + 0.17 * beat(1.58, 0.7) + 0.09 * push;
    move(core, `translate(64 64) rotate(${30 * smooth(clamp((time - 1.58) / 1.5)) * (1 - smooth(clamp((time - 8) / 2)))}) scale(${swell}) translate(-64 -64)`);

    // Each agent types and shuffles while its bar fills, then jumps when the work is done.
    threads.forEach(({ starts, ends }, i) => {
      const { card, bar, bot, look, legs, "arm-left": left, "arm-right": right } = cards[i];
      const u = clamp((time - starts) / (ends - starts));
      const busy = clamp((time - starts) / 0.2) * clamp((ends - time) / 0.2);
      const jump = beat(ends - 0.06, 0.62);
      const step = Math.sin(time * 15 + i * 2);
      const blink = beat(0.9 + i * 0.7, 0.2) + beat(ends + 1.1, 0.2) + beat(9.4 - i * 0.5, 0.2);
      const breath = 1.2 * Math.sin(phase * 4 + i * 1.7);
      move(bot, `translate(0 ${breath - 3 * Math.abs(step) * busy - 17 * jump})`);
      move(look, `translate(${5 * busy * Math.sin(time * 4 + i)} ${4 * busy}) translate(0 48) scale(1 ${1 - 0.9 * blink}) translate(0 -48)`);
      move(left, `translate(0 ${7 * step * busy - 20 * jump})`);
      move(right, `translate(0 ${-7 * step * busy - 20 * jump})`);
      legs.forEach((leg, k) => {
        const lift = Math.max(0, k % 2 ? step : -step) * busy;
        move(leg, `translate(0 86) scale(1 ${1 - 0.55 * lift + 0.25 * jump}) translate(0 -86)`);
      });
      // Work comes in bursts, so the bar slows down twice on the way.
      bar.style.transform = `scaleX(${clamp(u - 0.05 * Math.sin(u * 2 * turn))})`;
      bar.style.opacity = String(clamp((cycle - 0.2 - time) / 0.5));
      card.classList.toggle("is-running", u < 1);
    });
  }

  const workflow = createGraph();
  // The résumé uses the same SVG marks as the larger graph, so it follows its clock.
  const resume = document.querySelector(".cv-flow");
  if (workflow && resume) {
    const status = resume.querySelector(".cv-flow__status");
    const progress = resume.querySelector(".cv-flow__progress");
    const branches = [...resume.querySelectorAll("[data-route]")].map((path) => {
      const packet = document.createElementNS(path.namespaceURI, "circle");
      packet.setAttribute("r", "4.5");
      packet.setAttribute("stroke", "var(--mist)");
      packet.setAttribute("stroke-width", "1.5");
      path.after(packet);
      return { path, packet, length: path.getTotalLength(), color: path.getAttribute("stroke") };
    });

    workflow.follow(resume, (t) => {
      const label = t < 2.4 ? "Dot assigns tasks" :
        t < 4.4 ? "Codex builds and tests" :
        t < 6.1 ? "GitHub runs checks" :
        t < 7.8 ? "Dot reviews the code" : "Pull request merged";
      if (status.textContent !== label) status.textContent = label;
      resume.style.color = t < 7.8 ? "var(--run)" : "var(--ok)";
      progress.setAttribute("width", 76 * clamp(t / 7.8));

      branches.forEach(({ path, packet, length, color }, i) => {
        const start = 1.15 + i * 0.19;
        const send = clamp((t - start) / 2);
        const test = clamp((t - 4.1 - i * 0.19) / 1.8);
        const review = smooth(clamp((t - 6 - i * 0.15) / 1.7));
        const pos = path.getPointAtLength(length * ((send + test) / 2 - review));
        move(packet, `translate(${pos.x} ${pos.y})`);
        packet.setAttribute("fill", test >= 0.5 ? "var(--ok)" : color);
      });
    });
  }
})();
