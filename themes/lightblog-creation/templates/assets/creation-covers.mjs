const storageKey = "lightblog-creation.cover";

export function readCoverPreference(storage, choices) {
  try {
    const id = storage?.getItem(storageKey);
    return choices.find((choice) => choice.id === id) ?? choices[0];
  } catch {
    return choices[0];
  }
}

export function createImageLoader(ImageType = Image) {
  const images = new Map();

  return function loadImage(source) {
    if (images.has(source)) return images.get(source);

    const image = new ImageType();
    image.decoding = "async";
    const pending = new Promise((resolve, reject) => {
      image.onload = async () => {
        try {
          await image.decode?.();
        } catch {
          // A browser may reject decode after successfully loading a usable image.
        }
        if (image.naturalWidth) {
          resolve(image);
        } else {
          reject(new Error("The cover image has no usable pixels."));
        }
      };
      image.onerror = () => reject(new Error("The cover image could not be loaded."));
      image.src = source;
    }).catch((error) => {
      images.delete(source);
      throw error;
    });

    images.set(source, pending);
    return pending;
  };
}

function initCoverPicker(dialog) {
  const openButton = document.querySelector("[data-cover-open]");
  let heroImage = document.querySelector("[data-hero-image]");
  if (!openButton || !heroImage || typeof dialog.showModal !== "function") return;

  const closeButton = dialog.querySelector("[data-cover-close]");
  const preview = dialog.querySelector("[data-cover-preview]");
  const mosaic = [...dialog.querySelectorAll(".cover-mosaic img")];
  const pickerNumber = dialog.querySelector("[data-cover-number]");
  const pickerLabel = dialog.querySelector("[data-cover-label]");
  const heroNumber = document.querySelector("[data-hero-number]");
  const heroLabel = document.querySelector("[data-hero-label]");
  const feedback = dialog.querySelector("[data-cover-status]");
  const choices = [...dialog.querySelectorAll("[data-cover]")].map((button) => ({
    button,
    id: button.dataset.cover,
    label: button.dataset.label,
    source: button.dataset.src,
    thumbnail: button.dataset.thumb,
  }));
  const loadImage = createImageLoader();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const desktop = matchMedia("(min-width: 761px)");
  let selected = choices[0];
  let pointerChoice, focusedChoice, lastPreview, reveal;
  let revision = 0;

  const initialImage = heroImage;
  function restoreDefaultImage() {
    if (initialImage.getAttribute("src") !== initialImage.dataset.fallback) {
      initialImage.src = initialImage.dataset.fallback;
    }
  }

  initialImage.addEventListener("error", restoreDefaultImage, { once: true });
  if (initialImage.complete && !initialImage.naturalWidth) restoreDefaultImage();

  function paintHero(choice, image) {
    if (heroImage !== image) {
      image.className = "hero-image";
      image.dataset.heroImage = "";
      image.alt = "";
      heroImage.replaceWith(image);
      heroImage = image;
    }
    selected = choice;
    heroNumber.textContent = choice.id.padStart(2, "0");
    heroLabel.textContent = choice.label;
  }

  function paintPreview() {
    const choice = pointerChoice ?? focusedChoice ?? selected;
    pickerNumber.textContent = choice.id.padStart(2, "0");
    pickerLabel.textContent = choice.label;
    for (const item of choices) {
      item.button.setAttribute("aria-pressed", String(item === selected));
      item.button.classList.toggle("is-preview", item === choice && item !== selected);
    }
    if (lastPreview === choice) return;

    lastPreview = choice;
    preview.classList.remove("is-visible");
    loadImage(choice.thumbnail).then(() => {
      if (dialog.open && lastPreview === choice) {
        preview.src = choice.thumbnail;
        preview.classList.add("is-visible");
      }
    }).catch(() => {
      if (lastPreview === choice) lastPreview = undefined;
    });
  }

  function clearReveal() {
    reveal?.animation.cancel();
    reveal?.image.remove();
    reveal = undefined;
  }

  async function expandCover(choice) {
    if (reducedMotion.matches || !desktop.matches || !Element.prototype.animate) return;

    const rect = choice.button.getBoundingClientRect();
    const top = Math.max(rect.top, 0);
    const right = Math.max(document.documentElement.clientWidth - rect.right, 0);
    const bottom = Math.max(innerHeight - rect.bottom, 0);
    const left = Math.max(rect.left, 0);
    const image = document.createElement("img");
    image.src = choice.source;
    image.alt = "";
    image.className = "cover-reveal";
    dialog.append(image);
    const animation = image.animate([
      { clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round 20% 20% 45% 45%)`, opacity: .68 },
      { clipPath: "inset(0 round 0)", opacity: 1 },
    ], { duration: 420, easing: "cubic-bezier(.22,.8,.24,1)", fill: "forwards" });
    reveal = { animation, image };
    await animation.finished.catch(() => {});
  }

  async function selectCover(choice) {
    const request = ++revision;
    clearReveal();
    feedback.textContent = "正在载入封面…";

    try {
      const image = choice === selected && heroImage.complete && heroImage.naturalWidth
        ? heroImage
        : await loadImage(choice.source);
      if (request !== revision || !dialog.open) return;
      if (choice !== selected) await expandCover(choice);
      if (request !== revision || !dialog.open) return;

      paintHero(choice, image);
      try {
        localStorage.setItem(storageKey, choice.id);
      } catch {
        // Applying a cover still works when browser storage is unavailable.
      }
      dialog.close();
    } catch {
      if (request === revision && dialog.open) {
        feedback.textContent = "封面加载失败，已保留当前封面。可再次点选重试。";
      }
    }
  }

  function openPicker() {
    if (dialog.open) return;
    ++revision;
    for (const [index, choice] of choices.entries()) {
      choice.button.querySelector("img").src = choice.thumbnail;
      mosaic[index].src = choice.thumbnail;
    }
    dialog.showModal();
    paintPreview();
  }

  for (const choice of choices) {
    choice.button.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      pointerChoice = choice;
      paintPreview();
    });
    choice.button.addEventListener("pointerleave", () => {
      if (pointerChoice !== choice) return;
      pointerChoice = undefined;
      paintPreview();
    });
    choice.button.addEventListener("focus", () => {
      if (!choice.button.matches(":focus-visible")) return;
      focusedChoice = choice;
      pointerChoice = undefined;
      paintPreview();
    });
    choice.button.addEventListener("blur", () => {
      if (focusedChoice !== choice) return;
      focusedChoice = undefined;
      paintPreview();
    });
    choice.button.addEventListener("click", () => selectCover(choice));
  }

  openButton.hidden = false;
  openButton.addEventListener("click", openPicker);
  closeButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    ++revision;
    clearReveal();
    pointerChoice = focusedChoice = lastPreview = undefined;
    preview.classList.remove("is-visible");
    feedback.textContent = "";
    openButton.focus({ preventScroll: true });
  });

  let saved;
  try {
    saved = readCoverPreference(window.localStorage, choices);
  } catch {
    saved = selected;
  }
  if (saved !== selected) {
    const request = revision;
    loadImage(saved.source).then((image) => {
      if (request === revision && !dialog.open) paintHero(saved, image);
    }).catch(() => {});
  }
}

if (typeof document !== "undefined") {
  const dialog = document.querySelector("#cover-picker");
  if (dialog) initCoverPicker(dialog);
}
