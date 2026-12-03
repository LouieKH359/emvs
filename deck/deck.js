/* Keeps the 1280×720 stage fitted to the window, and moves between slides. */

const stage = document.getElementById("stage");
const slides = [...document.querySelectorAll(".slide")];
const counter = document.getElementById("count");
let current = 0;

function fit() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720) * 0.94;
  stage.style.transform = `scale(${scale})`;
}

function show(index) {
  current = Math.max(0, Math.min(slides.length - 1, index));
  slides.forEach((slide, position) => {
    slide.classList.toggle("is-active", position === current);
  });
  counter.textContent = `${current + 1} / ${slides.length}`;
  if (location.hash !== `#${current + 1}`) {
    history.replaceState(null, "", `#${current + 1}`);
  }
}

document.getElementById("prev").addEventListener("click", () => show(current - 1));
document.getElementById("next").addEventListener("click", () => show(current + 1));

window.addEventListener("keydown", (event) => {
  if (["ArrowRight", "PageDown", " "].includes(event.key)) {
    event.preventDefault();
    show(current + 1);
  }
  if (["ArrowLeft", "PageUp"].includes(event.key)) {
    event.preventDefault();
    show(current - 1);
  }
});

// 標籤只是示範當前段的樣子，真正的播放由 GIF 播放器負責。
document.querySelectorAll(".labels").forEach((bar) => {
  bar.addEventListener("click", (event) => {
    const label = event.target.closest(".label");
    if (!label) return;
    bar.querySelectorAll(".label").forEach((item) => item.classList.remove("is-active"));
    label.classList.add("is-active");
  });
});

const fromHash = Number(location.hash.replace("#", ""));
show(Number.isInteger(fromHash) && fromHash > 0 ? fromHash - 1 : 0);
fit();
window.addEventListener("resize", fit);
