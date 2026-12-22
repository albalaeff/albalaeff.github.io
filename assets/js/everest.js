/* Everest screenshots. Leave the static grid intact in the site editor. */
(() => {
  "use strict";

  const gallery = document.querySelector(".game__gallery");
  if (!gallery || gallery.querySelector("[data-cms-img]")) return;

  const viewer = gallery.querySelector(".game__viewer");
  const track = viewer.querySelector(".game__shots");
  const slides = [...track.children];
  const thumbs = gallery.querySelector(".game__thumbs");
  const dialog = gallery.querySelector("dialog");
  const expand = viewer.querySelector(".game__expand");
  const close = viewer.querySelector(".game__close");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const captions = slides.map((slide) => slide.querySelector("figcaption").textContent);
  let current = 0;
  let slideWidth = 0;

  // Native scroll snapping handles touch and trackpad gestures.
  function goTo(index) {
    const next = (index + slides.length) % slides.length;
    const animate = !reduced.matches && Math.abs(next - current) === 1;
    slideWidth = track.getBoundingClientRect().width;
    track.scrollTo({ left: next * slideWidth, behavior: animate ? "smooth" : "instant" });
  }

  const buttons = slides.map((slide, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `Screenshot ${i + 1} of ${slides.length}, ${captions[i]}`);
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.src = slide.dataset.thumb;
    button.append(image);
    button.addEventListener("click", () => goTo(i));
    thumbs.append(button);
    return button;
  });

  function centerThumbnail() {
    const button = buttons[current];
    thumbs.scrollTo({
      left: button.offsetLeft + (button.offsetWidth - thumbs.clientWidth) / 2,
      behavior: reduced.matches ? "instant" : "smooth",
    });
  }

  function select(index) {
    current = index;
    const number = (n) => String(n).padStart(2, "0");
    viewer.querySelector(".game__position").textContent =
      `${number(index + 1)} / ${number(slides.length)}  ·  ${slides[index].dataset.scene}`;
    viewer.querySelector(".game__title").textContent = captions[index];
    buttons.forEach((button, i) => {
      button.setAttribute("aria-current", String(i === index));
      button.tabIndex = i === index ? 0 : -1;
      slides[i].setAttribute("aria-hidden", String(i !== index));
    });
    if (thumbs.contains(document.activeElement)) buttons[index].focus({ preventScroll: true });
    centerThumbnail();
  }

  track.addEventListener("scroll", () => {
    // Rotation can trigger a scroll at the old pixel offset before the resize event.
    if (track.clientWidth !== Math.round(slideWidth)) return goTo(current);
    const index = Math.round(track.scrollLeft / slideWidth);
    if (index !== current && slides[index]) select(index);
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (track.clientWidth !== Math.round(slideWidth)) goTo(current);
    centerThumbnail();
  });

  // Some touch releases leave the strip between frames without starting a snap.
  track.addEventListener("touchend", () => {
    const offset = track.scrollLeft;
    setTimeout(() => {
      if (track.scrollLeft !== offset || Math.abs(offset - current * slideWidth) < 1) return;
      track.scrollTo({ left: current * slideWidth, behavior: reduced.matches ? "instant" : "smooth" });
    }, 120);
  }, { passive: true });

  viewer.querySelector(".game__prev").addEventListener("click", () => goTo(current - 1));
  viewer.querySelector(".game__next").addEventListener("click", () => goTo(current + 1));
  gallery.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft") goTo(current - 1);
    else if (event.key === "ArrowRight") goTo(current + 1);
    else if (event.key === "Home") goTo(0);
    else if (event.key === "End") goTo(slides.length - 1);
    else return;
    event.preventDefault();
  });

  // Keep the page in place and use the same controls and image in the dialog.
  let galleryTop;
  function enlarge() {
    galleryTop = gallery.getBoundingClientRect().top;
    gallery.style.height = `${gallery.offsetHeight}px`;
    dialog.append(viewer);
    dialog.showModal();
    document.body.classList.add("is-locked");
    goTo(current);
    close.focus({ preventScroll: true });
  }

  if (dialog.showModal) {
    expand.addEventListener("click", enlarge);
    close.addEventListener("click", () => dialog.close());
    track.addEventListener("click", () => dialog.open ? dialog.close() : enlarge());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      document.body.classList.remove("is-locked");
      gallery.prepend(viewer);
      gallery.style.height = "";
      goTo(current);
      // The content above the gallery may have reflowed during a rotation.
      window.scrollBy({ top: gallery.getBoundingClientRect().top - galleryTop, behavior: "instant" });
      expand.focus({ preventScroll: true });
    });
  } else {
    expand.remove();
    track.style.cursor = "auto";
  }

  gallery.classList.add("is-ready");
  viewer.querySelector(".game__controls").hidden = false;
  goTo(0);
  select(0);
})();
