/* How I build with AI. The text and icons stay in the document. The canvas
   follows their layout and illustrates one trip around the graph. */
(() => {
  "use strict";

  const root = document.querySelector(".workflow");
  const canvas = root?.querySelector(".workflow__graph");
  const ctx = canvas?.getContext("2d");
  if (!ctx || !window.Path2D || !window.ResizeObserver) return;

  const steps = root.querySelector(".workflow__steps");
  const nodes = [...steps.querySelectorAll(".workflow__node")];
  const tiles = nodes.map((node) => node.firstElementChild);
  const feedback = root.querySelector(".workflow__feedback");
  const merged = root.querySelector(".workflow__merged");
  const check = merged.querySelector("path");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const turn = 2 * Math.PI;
  const cycle = 9.6;
  const bleed = 16; // Room for glows beyond the first tile and the return path.
  const blue = "#147aff";
  const green = "#16b975";
  const lanes = ["#009fd9", "#5260ff", "#9852ef"];
  const glyphs = {
    idea: "M-6-5H6V4H0L-4 7V4H-6Z",
    code: "M-4-4L-8 0L-4 4M4-4L8 0L4 4M1.5-6L-1.5 6",
    check: "M-6 0L-2 4L6-5",
    back: "M-2-5L-7 0L-2 5M-6 0H7",
  };
  const symbols = Object.fromEntries(Object.entries(glyphs).map(([k, d]) => [k, new Path2D(d)]));
  const clamp = (n) => Math.max(0, Math.min(1, n));
  let mobile, width, height, size, centers, links;
  let time = 0, last = 0, frame = 0, visible = false;

  // Sample each curve once per resize. Animation then uses distance along the
  // curve, including around corners, without measuring layout on every frame.
  function link(d, color, start, end, symbol) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    const length = path.getTotalLength();
    const count = Math.ceil(length / 2);
    const points = Array.from({ length: count + 1 }, (_, i) => path.getPointAtLength(i * length / count));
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
    const rects = nodes.map((el) => el.getBoundingClientRect());
    if (!box.width || !box.height) return;
    size = rects[0].width;
    mobile = rects[1].top > rects[0].bottom;
    centers = rects.map((r) => ({ x: r.left - box.left + size / 2, y: r.top - box.top + size / 2 }));
    width = Math.ceil(mobile ? centers[0].x + size / 2 + 20 : box.width) + 2 * bleed;
    height = Math.ceil(mobile ? box.height : centers[0].y + size / 2 + 52) + 2 * bleed;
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
    const [alex, dot, codex, github] = centers.map((p) => mobile ? p.y : p.x);
    const axis = mobile ? centers[0].x : centers[0].y;
    const point = (s, offset = 0) => mobile ? (axis + offset) + " " + s : s + " " + (axis + offset);
    const radius = mobile ? 18 : 32;
    const outer = (mobile ? 6 : 22) - axis;
    const back = "M" + point(github) + "L" + point(github, outer + radius) +
      "Q" + point(github, outer) + " " + point(github - radius, outer) +
      "L" + point(alex + radius, outer) + "Q" + point(alex, outer) + " " + point(alex, outer + radius) +
      "L" + point(alex);
    links = [link("M" + point(alex) + "L" + point(dot), blue, 0.1, 1.65, "idea")];
    lanes.forEach((color, i) => {
      const spread = (i - 1) * size * (mobile ? 0.39 : 0.64);
      const inlet = spread * 0.42;
      const fork = (from, to) => {
        const pos = (f, y) => point(from + (to - from) * f, y);
        return "M" + pos(0, 0) + "C" + pos(0.35, 0) + " " + pos(0.31, spread) + " " + pos(0.55, spread) +
          "S" + pos(0.8, inlet) + " " + pos(1, inlet);
      };
      links.push(link(fork(dot, codex), color, 1.85 + i * 0.17, 3.65 + i * 0.17, "code"));
      links.push(link(fork(github, codex), color, 4.12 + i * 0.19, 5.86 + i * 0.19, "check"));
    });
    links.push(link(back, blue, 6.62, 9.56, "back"));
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
    ctx.lineWidth = 2;
    ctx.stroke(symbols[symbol]);
    ctx.restore();
  }

  function track(edge) {
    const { path, at, color, symbol } = edge;
    ctx.strokeStyle = color + (dark.matches ? "88" : "59");
    ctx.lineWidth = 1.8;
    ctx.stroke(path);
    // Chevrons also convey direction when motion is disabled.
    const marks = symbol === "back" ? [0.28, 0.72] : [0.5];
    for (const n of marks) {
      const p = at(n);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((mobile ? Math.PI / 2 : 0) + (symbol === "back" ? Math.PI : 0));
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

  // A soft comet trail fans into three independent branches. The right
  // curves mirror the left, so their packets traverse the samples backwards.
  function packet(edge) {
    const { start, end, at, symbol, length } = edge;
    const u = (time - start) / (end - start);
    if (u <= 0 || u >= 1) return;
    const get = symbol === "check" ? (n) => at(1 - n) : at;
    const color = symbol === "check" && u >= 0.5 ? green : edge.color;
    const p = get(u);
    // Keep the disappearing tail continuous as the symbol passes under a tile.
    ctx.save();
    ctx.globalAlpha = clamp((1 - u) * 7);
    const tail = Math.max(0, u - (mobile ? 70 : 132) / length);
    const q = get(tail);
    const trail = ctx.createLinearGradient(q.x, q.y, p.x, p.y);
    trail.addColorStop(0, color + "00");
    trail.addColorStop(0.7, color + "a8");
    trail.addColorStop(1, color);
    ctx.beginPath();
    ctx.moveTo(q.x, q.y);
    for (let k = 1; k <= 32; k++) {
      const v = get(tail + (u - tail) * k / 32);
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
    if (symbol === "back" && mobile) {
      circle(p.x, p.y, 4.5, color);
      circle(p.x, p.y, 2, "#fff");
    } else {
      const scale = (mobile ? 0.65 : 1) * clamp((Math.min(u, 1 - u) - 0.075) * 4.5);
      const pop = symbol === "check" ? 0.2 * Math.sin(clamp((u - 0.5) * 7) * Math.PI) : 0;
      badge(p.x, p.y, symbol === "check" && u < 0.5 ? "code" : symbol, color, scale + pop);
    }
    ctx.restore();
  }

  // Each receiver lights up on arrival. Dot nods as it dispatches the work,
  // and a green check appears when all the branches have arrived.
  function receive(p, i) {
    const age = (time + cycle - [0, 1.4, 3.42, 5.7][i]) % cycle;
    const color = [blue, "#138ceb", "#7859ff", green][i];
    const energy = reduce.matches ? 0 : clamp(age / 0.15) * clamp(1 - age / 1.55);
    const lift = Math.sin(clamp(age / 0.84) * Math.PI) * energy;
    const offsetY = -5 * lift;
    const tileScale = 1 + lift * 0.10;
    const y = p.y + offsetY;
    const radius = size * tileScale / 2;
    const delay = [0.2, 0.15, 0.22, 0.36][i];
    const t = clamp((age - delay) / 0.88);

    if (energy > 0) {
      ctx.save();
      ctx.globalAlpha = energy;
      glow(p.x, y, mobile ? radius + 20 : radius * 2.1, color + "b0");
      if (t > 0 && t < 1 && ctx.roundRect) {
        // Leave room for the sparks in the 20px between the tile and the text on phones.
        const gap = 6 + t * (mobile ? 7 : 26);
        const r = radius + gap;
        // Offset the tile's 25% corners (50% for the photo) by the same gap as the sides.
        const corner = i ? radius / 2 + gap : r;
        ctx.globalAlpha = (1 - t) ** 2;
        ctx.beginPath();
        ctx.roundRect(p.x - r, y - r, r * 2, r * 2, corner);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        // Keep the sparks outside the stroke, including at the rounded corners.
        for (let k = 0; k < 10; k++) {
          const a = k * turn / 10 + 0.28;
          const dx = Math.cos(a), dy = Math.sin(a);
          const edge = i ? r / Math.max(Math.abs(dx), Math.abs(dy)) : r;
          const d = edge + 5 + (k % 2 && !mobile ? t * 12 : 0);
          circle(p.x + dx * d, y + dy * d, 2.4 - t, color);
        }
      }
      ctx.restore();
    }

    const tile = tiles[i];
    tile.style.transform = lift > 0 ? "translateY(" + offsetY + "px) scale(" + tileScale + ")" : "";

    if (i === 3) {
      const appear = clamp((age - 0.46) / 0.32);
      const fade = clamp((2.3 - age) / 0.24);
      const scale = appear + 0.32 * Math.sin(appear * Math.PI);
      merged.style.transform = "scale(" + (reduce.matches ? 1 : scale * fade) + ")";
      check.style.strokeDasharray = (reduce.matches ? 1 : clamp((age - 0.58) * 4)) + " 1";
    }
  }

  // Keep the marks on the same clock as the handoffs across the entire loop.
  const part = (name) => root.querySelector("[data-" + name + "]");
  const plush = part("plush"), gaze = part("gaze"), eyes = part("eyes");
  const cloud = part("cloud"), prompt = part("prompt"), cursor = part("cursor");
  const cat = part("octocat"), tail = part("tail"), left = part("ear-left"), right = part("ear-right");
  const move = (el, value) => el.setAttribute("transform", value);
  const smooth = (t) => t * t * (3 - 2 * t);
  const beat = (t, duration) => Math.sin(Math.PI * clamp((time - t) / duration)) ** 2;

  function animateMarks() {
    if (reduce.matches) {
      for (const el of [plush, gaze, eyes, cloud, prompt, cursor, cat, tail, left, right]) {
        el.removeAttribute("transform");
      }
      cursor.removeAttribute("opacity");
      return;
    }
    const phase = turn * time / cycle;
    // Dot looks towards the incoming message, blinks and turns to Codex.
    const nod = beat(1.38, 0.62);
    const look = 5 * beat(1.55, 2.4) - 4.5 * beat(0, 1.65) + Math.sin(phase * 2);
    const blink = beat(1.49, 0.24) + beat(4.83, 0.22) + beat(5.14, 0.19) + beat(8.13, 0.23);
    const bob = 2.7 * Math.sin(3 * phase) + 3 * nod;
    const tilt = 5 * Math.sin(2 * phase) + 10 * beat(1.8, 1.2);
    move(plush, `translate(0 ${bob}) rotate(${tilt} 50 50)`);
    move(gaze, mobile && !resumeVisible ? `translate(0 ${look})` : `translate(${look} ${1.4 * Math.cos(phase * 3)})`);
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

    // The Octocat follows the checks and looks up as the merge returns.
    const waiting = beat(4.68, 1.75), done = beat(6.07, 1.15);
    const angle = 3 * Math.sin(phase * 3) - 10 * waiting + 8 * done;
    move(cat, `translate(${-2 * waiting} ${1.6 * Math.sin(phase * 4) - 4 * done}) rotate(${angle} 50 65)`);
    move(left, `rotate(${-20 * (beat(1, 0.44) + beat(5.47, 0.36))} 32 36)`);
    move(right, `rotate(${18 * (beat(5.66, 0.36) + beat(7.84, 0.48))} 68 36)`);
    move(tail, `rotate(${3 + 10 * Math.sin(phase * 5) + 19 * done} 40 81)`);
  }

  // The résumé uses the same SVG marks as the larger graph. Run their
  // shared clock when either view is visible, without painting a hidden canvas.
  const resume = document.querySelector(".cv-flow");
  const status = resume?.querySelector(".cv-flow__status");
  const progress = resume?.querySelector(".cv-flow__progress");
  let resumeVisible = false;
  const branches = [...(resume?.querySelectorAll("[data-route]") || [])].map((path) => {
    const packet = document.createElementNS(path.namespaceURI, "circle");
    packet.setAttribute("r", "4.5");
    packet.setAttribute("stroke", "var(--mist)");
    packet.setAttribute("stroke-width", "1.5");
    path.after(packet);
    return { path, packet, length: path.getTotalLength(), color: path.getAttribute("stroke") };
  });

  function drawResume() {
    const t = reduce.matches ? cycle : time;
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
  }

  function draw() {
    if (!centers) return;
    animateMarks();
    if (resumeVisible || (resume && reduce.matches)) drawResume();
    if (!visible && !reduce.matches) return;
    ctx.clearRect(-bleed, -bleed, width, height);
    links.forEach(track);
    centers.forEach(receive);
    if (!reduce.matches) links.forEach(packet);
    feedback.classList.toggle("is-active", !reduce.matches && time > 7.79 && time < 8.44);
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
    if ((visible || resumeVisible) && !reduce.matches && !document.hidden) frame = requestAnimationFrame(tick);
  }

  new ResizeObserver(layout).observe(steps);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(root);
  if (resume) {
    new IntersectionObserver(([entry]) => { resumeVisible = entry.isIntersecting; sync(); }).observe(resume);
  }
  document.addEventListener("visibilitychange", sync);
  reduce.addEventListener("change", sync);
  dark.addEventListener("change", draw);
  layout();
})();
