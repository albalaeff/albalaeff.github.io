/* How I build with AI: one graph for Dot and Codex, one for Claude. The text
   and icons stay in the document. Each canvas follows their layout and
   illustrates one trip around its graph. */
(() => {
  "use strict";

  if (!window.Path2D || !window.ResizeObserver) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const turn = 2 * Math.PI;
  const bleed = 16; // Room for glows beyond the first tile and the return path.
  const green = "#16b975";
  const glyphs = {
    idea: "M-6-5H6V4H0L-4 7V4H-6Z",
    code: "M-4-4L-8 0L-4 4M4-4L8 0L4 4M1.5-6L-1.5 6",
    check: "M-6 0L-2 4L6-5",
    back: "M-2-5L-7 0L-2 5M-6 0H7",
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

  /* A graph has one clock, `cycle` seconds long, and is described by
     stops    a color, arrival times and corner shape for every tile, in document order
     routes   the links between them, once the layout is known
     animate  moves the marks inside the tiles
     label    when the return packet passes under the label */
  function createGraph(root, { cycle, stops, routes, animate, label }) {
    const canvas = root?.querySelector(".workflow__graph");
    const ctx = canvas?.getContext("2d");
    if (!ctx) return null;

    const steps = root.querySelector(".workflow__steps");
    // A tile moves inside its slot, so the slot can be measured at any time.
    const slots = [...steps.querySelectorAll(".workflow__node:not(.workflow__node--threads), .workflow__slot")];
    const tiles = slots.map((slot) => slot.firstElementChild);
    const feedback = root.querySelector(".workflow__feedback");
    const merged = root.querySelector(".workflow__merged");
    const check = merged.querySelector("path");
    let mobile, width, height, size, places, links;
    let time = 0, last = 0, frame = 0, visible = false;
    let follower = null;

    // Sample each curve once per resize. Animation then uses distance along the
    // curve, including around corners, without measuring layout on every frame.
    function link({ d, color, start, end, symbol, reverse }) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      const length = path.getTotalLength();
      const count = Math.ceil(length / 2);
      const points = Array.from({ length: count + 1 }, (_, i) => path.getPointAtLength(i * length / count));
      if (reverse) points.reverse();
      const at = (u) => {
        const n = clamp(u) * count;
        const a = points[Math.floor(n)], b = points[Math.ceil(n)];
        const f = n % 1;
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      };
      return { path: new Path2D(d), length, at, color, start, end, symbol };
    }

    function layout() {
      const box = steps.getBoundingClientRect();
      const rects = slots.map((el) => el.getBoundingClientRect());
      if (!box.width || !box.height) return;
      size = rects[0].width;
      mobile = rects[1].top > rects[0].bottom;
      places = rects.map((r) => ({
        x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, w: r.width, h: r.height,
      }));
      const right = Math.max(...places.map((p) => p.x + p.w / 2));
      const bottom = Math.max(...places.map((p) => p.y + p.h / 2));
      width = Math.ceil(mobile ? right + 20 : box.width) + 2 * bleed;
      height = Math.ceil(mobile ? box.height : bottom + 52) + 2 * bleed;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = width + "px";
      canvas.style.height = height + "px";
      canvas.style.left = canvas.style.top = -bleed + "px";
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ctx.translate(bleed, bleed);
      ctx.lineJoin = ctx.lineCap = "round";

      // Work in the direction of travel. On phones the same paths run down
      // the left of the text, with the feedback line on the outside.
      const axis = mobile ? places[0].x : places[0].y;
      const point = (s, offset = 0) => mobile ? (axis + offset) + " " + s : s + " " + (axis + offset);
      const line = places.map((p) => mobile
        ? { s: p.y, offset: p.x - axis, half: p.h / 2 }
        : { s: p.x, offset: p.y - axis, half: p.w / 2 });
      const radius = mobile ? 18 : 32;
      const outer = (mobile ? 6 : 22) - axis;
      const from = line[line.length - 1].s, to = line[0].s;
      const back = "M" + point(from) + "L" + point(from, outer + radius) +
        "Q" + point(from, outer) + " " + point(from - radius, outer) +
        "L" + point(to + radius, outer) + "Q" + point(to, outer) + " " + point(to, outer + radius) +
        "L" + point(to);
      links = routes({ line, point, back, size, mobile }).map(link);
      root.classList.add("is-drawn");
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
      const { path, at, color, symbol } = edge;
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
        const scale = (mobile ? 0.65 : 1) * clamp((Math.min(u, 1 - u) - 0.075) * 4.5);
        const pop = symbol === "check" ? 0.2 * Math.sin(clamp((u - 0.5) * 7) * Math.PI) : 0;
        badge(p.x, p.y, symbol === "check" && u < 0.5 ? "code" : symbol, color, scale + pop);
      }
      ctx.restore();
    }

    // Each receiver lights up on every arrival. A green check appears on
    // GitHub with the first branch and stays until the last one is in.
    function receive(place, i) {
      const { at, color, delay, corner } = stops[i];
      const arrivals = at.map((t) => {
        const age = (time + cycle - t) % cycle;
        const energy = reduce.matches ? 0 : clamp(age / 0.15) * clamp(1 - age / 1.55);
        return { age, energy, lift: Math.sin(clamp(age / 0.84) * Math.PI) * energy, t: clamp((age - delay) / 0.88) };
      });
      const energy = Math.max(...arrivals.map((a) => a.energy));
      const lift = Math.max(...arrivals.map((a) => a.lift));
      const offsetY = -5 * lift;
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
        // Leave room for the sparks in the 20px between the tile and the text on phones.
        const gap = (6 + t * (mobile ? 7 : 26)) * Math.min(1, halfH / (size / 2));
        const w = halfW + gap, h = halfH + gap;
        ctx.globalAlpha = (1 - t) ** 2;
        ctx.beginPath();
        // Offset the tile's own corners by the same gap as its sides.
        ctx.roundRect(x - w, y - h, w * 2, h * 2, halfH * corner + gap);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        // Keep the sparks outside the stroke, including at the rounded corners.
        for (let k = 0; k < 10; k++) {
          const a = k * turn / 10 + 0.28;
          const dx = Math.cos(a), dy = Math.sin(a);
          const edge = corner === 1 ? h : Math.min(w / Math.abs(dx), h / Math.abs(dy));
          const d = edge + 5 + (k % 2 && !mobile ? t * 12 : 0);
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
        merged.style.transform = "scale(" + (reduce.matches ? 1 : (appear + 0.32 * pop) * fade) + ")";
        check.style.strokeDasharray = (reduce.matches ? 1 : clamp((first - 0.58) * 4)) + " 1";
      }
    }

    const beat = (t, duration) => Math.sin(Math.PI * clamp((time - t) / duration)) ** 2;

    function draw() {
      if (!places) return;
      animate({ time, beat, phase: turn * time / cycle, mobile: mobile && !follower?.visible, still: reduce.matches });
      if (follower && (follower.visible || reduce.matches)) follower.draw(reduce.matches ? cycle : time);
      if (!visible && !reduce.matches) return;
      ctx.clearRect(-bleed, -bleed, width, height);
      links.forEach(track);
      places.forEach(receive);
      if (!reduce.matches) links.forEach(packet);
      feedback.classList.toggle("is-active", !reduce.matches && time > label[0] && time < label[1]);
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
      draw();
      if ((visible || follower?.visible) && !reduce.matches && !document.hidden) frame = requestAnimationFrame(tick);
    }

    new ResizeObserver(layout).observe(steps);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(root);
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", sync);
    dark.addEventListener("change", draw);

    // Another view can share the clock. It runs when either view is visible,
    // without painting a hidden canvas.
    function follow(element, drawView) {
      follower = { visible: false, draw: drawView };
      new IntersectionObserver(([entry]) => { follower.visible = entry.isIntersecting; sync(); }).observe(element);
    }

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

  /* ---------- Dot and Codex ---------- */
  const codexRoot = document.querySelector(".workflow--codex");
  const blue = "#147aff";
  const codexMarks = parts(codexRoot, ["plush", "gaze", "eyes", "cloud", "prompt", "cursor"]);
  const codexCat = parts(codexRoot, catParts);

  const codex = createGraph(codexRoot, {
    cycle: 9.6,
    label: [7.79, 8.44],
    stops: [
      { at: [0], color: blue, delay: 0.2, corner: 1 },
      { at: [1.4], color: "#138ceb", delay: 0.15, corner: 0.5 },
      { at: [3.42], color: "#7859ff", delay: 0.22, corner: 0.5 },
      { at: [5.7], color: green, delay: 0.36, corner: 0.5 },
    ],

    // One idea fans into three independent branches. The right curves mirror
    // the left, so their packets traverse the samples backwards.
    routes({ line, point, back, size, mobile }) {
      const [alex, dot, builder, github] = line.map((p) => p.s);
      const links = [{ d: "M" + point(alex) + "L" + point(dot), color: blue, start: 0.1, end: 1.65, symbol: "idea" }];
      ["#009fd9", "#5260ff", "#9852ef"].forEach((color, i) => {
        const spread = (i - 1) * size * (mobile ? 0.39 : 0.64);
        const inlet = spread * 0.42;
        const fork = (from, to) => {
          const pos = (f, y) => point(from + (to - from) * f, y);
          return "M" + pos(0, 0) + "C" + pos(0.35, 0) + " " + pos(0.31, spread) + " " + pos(0.55, spread) +
            "S" + pos(0.8, inlet) + " " + pos(1, inlet);
        };
        links.push({ d: fork(dot, builder), color, start: 1.85 + i * 0.17, end: 3.65 + i * 0.17, symbol: "code" });
        links.push({
          d: fork(github, builder), color, start: 4.12 + i * 0.19, end: 5.86 + i * 0.19, symbol: "check", reverse: true,
        });
      });
      links.push({ d: back, color: blue, start: 6.62, end: 9.56, symbol: "back" });
      return links;
    },

    // Keep the marks on the same clock as the handoffs across the entire loop.
    animate({ time, beat, phase, mobile, still }) {
      const { plush, gaze, eyes, cloud, prompt, cursor } = codexMarks;
      if (still) return rest([...Object.values(codexMarks), ...Object.values(codexCat)]);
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

      animateCat(codexCat, { beat, phase }, {
        waiting: [4.68, 1.75], done: [6.07, 1.15],
        left: [[1, 0.44], [5.47, 0.36]], right: [[5.66, 0.36], [7.84, 0.48]],
      });
    },
  });

  // The résumé uses the same SVG marks as the larger graph, so it follows its clock.
  const resume = document.querySelector(".cv-flow");
  if (codex && resume) {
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

    codex.follow(resume, (t) => {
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

  /* ---------- Claude on Everest ---------- */
  const claudeRoot = document.querySelector(".workflow--claude");
  const coral = "#d97757";
  const claudeCycle = 11.4;
  // Three threads start together, but each works and merges at its own pace.
  const threads = [
    { color: "#d18a1c", symbol: "car", sent: 1.9, starts: 3.2, ends: 5.7 },
    { color: coral, symbol: "bag", sent: 2.1, starts: 3.4, ends: 5 },
    { color: "#b05a9e", symbol: "people", sent: 2.3, starts: 3.6, ends: 6.4 },
  ];
  const travel = 1.5;
  const merges = threads.map(({ ends }) => ends + travel - 0.14).sort((a, b) => a - b);
  const { core } = parts(claudeRoot, ["core"]);
  const claudeCat = parts(claudeRoot, catParts);
  const cards = [...(claudeRoot?.querySelectorAll(".workflow__card") || [])].map((card) => ({
    card,
    bar: card.querySelector("[data-bar]"),
    legs: card.querySelectorAll("[data-leg]"),
    ...parts(card, ["bot", "look", "arm-left", "arm-right"]),
  }));

  createGraph(claudeRoot, {
    cycle: claudeCycle,
    label: [9.52, 10.2],
    stops: [
      { at: [0], color: coral, delay: 0.2, corner: 1 },
      { at: [1.4], color: coral, delay: 0.15, corner: 0.5 },
      ...threads.map(({ color, starts }) => ({ at: [starts], color, delay: 0.12, corner: 0.6 })),
      { at: merges, color: green, delay: 0.3, corner: 0.5 },
    ],

    routes({ line, point, back }) {
      const alex = line[0], claude = line[1], github = line[line.length - 1];
      const rows = line.slice(2, -1);
      const near = Math.min(...rows.map((p) => p.s - p.half));
      const far = Math.max(...rows.map((p) => p.s + p.half));
      // Leave and arrive along the direction of travel, and bend only between the tiles.
      const lane = (a, start, end, b) => {
        const mid = (start + end) / 2;
        return "M" + point(a.s, a.offset) + "L" + point(start, a.offset) +
          "C" + point(mid, a.offset) + " " + point(mid, b.offset) + " " + point(end, b.offset) +
          "L" + point(b.s, b.offset);
      };
      const links = [{ d: "M" + point(alex.s) + "L" + point(claude.s), color: coral, start: 0.1, end: 1.65, symbol: "idea" }];
      threads.forEach(({ color, symbol, sent, ends }, i) => {
        links.push({ d: lane(claude, claude.s + claude.half, near, rows[i]), color, start: sent, end: sent + travel, symbol });
        links.push({
          d: lane(rows[i], far, github.s - github.half, github), color, start: ends, end: ends + travel, symbol: "check",
        });
      });
      links.push({ d: back, color: coral, start: 8.36, end: claudeCycle - 0.04, symbol: "peak" });
      return links;
    },

    animate({ time, beat, phase, still }) {
      if (still) {
        rest([core, ...Object.values(claudeCat)]);
        for (const { card, bar, bot, look, legs, "arm-left": left, "arm-right": right } of cards) {
          rest([bot, look, left, right, ...legs]);
          bar.style.transform = bar.style.opacity = "";
          card.classList.remove("is-running");
        }
        return;
      }

      // The spark opens up for the message, then gives a small push to every task.
      const push = threads.reduce((sum, { sent }) => sum + beat(sent - 0.12, 0.42), 0);
      const swell = 1 + 0.17 * beat(1.36, 0.7) + 0.09 * push;
      move(core, `translate(64 64) rotate(${30 * smooth(clamp((time - 1.36) / 1.5)) * (1 - smooth(clamp((time - 8) / 2)))}) scale(${swell}) translate(-64 -64)`);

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
        bar.style.opacity = String(clamp((claudeCycle - 0.2 - time) / 0.5));
        card.classList.toggle("is-running", u < 1);
      });

      animateCat(claudeCat, { beat, phase }, {
        waiting: [merges[0] - 1, 2.6], done: [merges[2] + 0.35, 1.15],
        left: [[1.6, 0.44], [merges[0] - 0.2, 0.36]], right: [[merges[1] - 0.1, 0.36], [9.7, 0.48]],
      });
    },
  });
})();
