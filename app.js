(() => {
  const DURATION_MS = 10_000;
  const TRANSITION_FALLBACK_MS = 1_000;
  const WHEEL_COOLDOWN_MS = 850;
  const WHEEL_DEBOUNCE_MS = 180;
  const WHEEL_DELTA_THRESHOLD = 18;
  const HUD_IDLE_MS = 3_000;
  const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
  const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
  const BUNDLED_ASSET_PATHS = [
    "asset/issue 1/1권호_1.webp",
    "asset/issue 1/1권호_2.webp",
    "asset/issue 1/1권호_3.webp",
    "asset/issue 1/1권호_4.webp",
    "asset/issue 1/1권호_5.webp",
    "asset/issue 2/2권호_1.webp",
    "asset/issue 2/2권호_2.webp",
    "asset/issue 2/2권호_3.webp",
    "asset/issue 2/2권호_4.webp",
    "asset/issue 2/2권호_5.webp",
    "asset/issue 3/3권호_1.webp",
    "asset/issue 3/3권호_2.webp",
    "asset/issue 3/3권호_3.webp",
    "asset/issue 3/3권호_4.webp",
    "asset/issue 3/3권호_5.webp",
  ];

  const app = document.querySelector("#app");
  const slides = document.querySelector("#slides");
  const filePicker = document.querySelector("#filePicker");
  const hud = document.querySelector("#hud");
  const counter = document.querySelector("#counter");
  const progressTrack = document.querySelector(".progress-track");
  const progressFill = document.querySelector("#progressFill");
  const playbackLabel = document.querySelector("#playbackLabel");
  const playButton = document.querySelector("#playButton");
  const fullscreenButton = document.querySelector("#fullscreenButton");
  const helpDialog = document.querySelector("#helpDialog");
  const libraryDialog = document.querySelector("#libraryDialog");
  const manifestUrlInput = document.querySelector("#manifestUrl");
  const fetchLibraryButton = document.querySelector("#fetchLibrary");
  const toast = document.querySelector("#toast");

  const state = {
    images: [],
    index: 0,
    ready: false,
    queue: [],
    transitioning: false,
    playing: false,
    timerId: 0,
    deadline: 0,
    remainingMs: DURATION_MS,
    animationFrame: 0,
    hudTimerId: 0,
    toastTimerId: 0,
    lastWheelAt: -Infinity,
    wheelTimerId: 0,
    wheelDeltaY: 0,
    generation: 0,
    cancelTransition: null,
  };

  function showToast(message) {
    window.clearTimeout(state.toastTimerId);
    toast.textContent = message;
    toast.classList.add("toast-visible");
    state.toastTimerId = window.setTimeout(() => {
      toast.classList.remove("toast-visible");
    }, 3500);
  }

  function showHud() {
    app.classList.add("hud-visible");
    hud.setAttribute("aria-hidden", "false");
    window.clearTimeout(state.hudTimerId);
    if (state.images.length > 0) {
      state.hudTimerId = window.setTimeout(() => {
        if (!helpDialog.open && !libraryDialog.open) {
          app.classList.remove("hud-visible");
          hud.setAttribute("aria-hidden", "true");
        }
      }, HUD_IDLE_MS);
    }
  }

  function updateCounter() {
    counter.textContent = state.images.length
      ? `${state.index + 1} / ${state.images.length}`
      : "0 / 0";
  }

  function updatePlaybackControls() {
    playButton.textContent = state.playing ? "Ⅱ" : "▶";
    playButton.setAttribute("aria-label", state.playing ? "Pause slideshow" : "Resume slideshow");
    playButton.title = state.playing ? "Pause or resume (Space)" : "Resume slideshow (Space)";
    playbackLabel.textContent = state.playing ? "AUTOPLAY · 10 SEC" : "PAUSED";
  }

  function clearPlaybackTimer() {
    window.clearTimeout(state.timerId);
    state.timerId = 0;
  }

  function startPlaybackTimer(delay = state.remainingMs) {
    if (state.timerId || !state.playing || !state.ready || state.images.length < 2) {
      return;
    }
    state.remainingMs = delay;
    state.deadline = performance.now() + delay;
    state.timerId = window.setTimeout(() => {
      state.timerId = 0;
      state.remainingMs = DURATION_MS;
      enqueueSlide(1, false);
      startPlaybackTimer(DURATION_MS);
    }, delay);
  }

  function resetPlaybackTimer() {
    state.remainingMs = DURATION_MS;
    clearPlaybackTimer();
  }

  function updateProgress() {
    if (state.images.length > 0) {
      let progress = 0;
      if (state.playing && state.timerId) {
        progress = 1 - Math.max(0, state.deadline - performance.now()) / DURATION_MS;
      } else if (!state.playing) {
        progress = 1 - state.remainingMs / DURATION_MS;
      }
      const percent = Math.max(0, Math.min(100, progress * 100));
      progressFill.style.width = `${percent}%`;
      progressTrack.setAttribute("aria-valuenow", String(Math.round(percent)));
    }
    state.animationFrame = window.requestAnimationFrame(updateProgress);
  }

  function makeImageLayer(index) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const layer = document.createElement("div");
      layer.className = "slide-layer";
      image.className = "slide-image";
      image.alt = state.images[index].name;
      image.draggable = false;
      image.onload = () => {
        const decoded = typeof image.decode === "function"
          ? image.decode()
          : Promise.resolve();
        decoded.then(() => resolve({ layer, image })).catch(reject);
      };
      image.onerror = () => reject(new Error(`Could not load "${state.images[index].name}".`));
      image.src = state.images[index].url;
      layer.append(image);
    });
  }

  function showInitialImage(generation) {
    makeImageLayer(state.index)
      .then(({ layer }) => {
        if (generation !== state.generation) return;
        slides.replaceChildren(layer);
        state.ready = true;
        updateCounter();
        state.playing = true;
        state.remainingMs = DURATION_MS;
        app.classList.add("has-slides");
        updatePlaybackControls();
        showHud();
        startPlaybackTimer();
      })
      .catch((error) => {
        if (generation === state.generation) showToast(error.message);
      });
  }

  function transitionTo(index, direction, generation, wheel) {
    return makeImageLayer(index).then(({ layer: incoming }) => {
      if (generation !== state.generation) return;
      return new Promise((resolve) => {
        const current = slides.querySelector(".slide-layer");
        if (wheel) incoming.classList.add("wheel-arrival");
        incoming.style.transform = `translate3d(${direction > 0 ? "100%" : "-100%"}, 0, 0)`;
        slides.append(incoming);
        void incoming.offsetWidth;
        incoming.style.transform = "translate3d(0, 0, 0)";
        if (current) {
          current.style.transform = `translate3d(${direction > 0 ? "-100%" : "100%"}, 0, 0)`;
        }

        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(fallbackId);
          incoming.removeEventListener("transitionend", onTransitionEnd);
          if (current) current.remove();
          incoming.style.removeProperty("transform");
          incoming.classList.remove("wheel-arrival");
          if (state.cancelTransition === finish) state.cancelTransition = null;
          resolve();
        };
        const onTransitionEnd = (event) => {
          if (event.target === incoming && event.propertyName === "transform") finish();
        };
        const fallbackId = window.setTimeout(finish, TRANSITION_FALLBACK_MS);
        state.cancelTransition = finish;
        incoming.addEventListener("transitionend", onTransitionEnd);
      });
    });
  }

  async function processQueue() {
    if (state.transitioning || !state.ready || state.images.length === 0) return;
    state.transitioning = true;
    const generation = state.generation;

    while (state.queue.length > 0 && generation === state.generation) {
      const { direction, wheel } = state.queue.shift();
      const nextIndex = (state.index + direction + state.images.length) % state.images.length;
      try {
        await transitionTo(nextIndex, direction, generation, wheel);
        if (generation !== state.generation) return;
        state.index = nextIndex;
        updateCounter();
      } catch (error) {
        if (generation !== state.generation) return;
        showToast(error.message);
      }
    }

    if (generation !== state.generation) return;
    state.transitioning = false;
    if (state.playing && !state.timerId) {
      startPlaybackTimer(DURATION_MS);
    }
  }

  function enqueueSlide(direction, wheel) {
    const slide = { direction, wheel };
    if (state.transitioning) {
      state.queue.splice(0, state.queue.length, slide);
    } else {
      state.queue.push(slide);
    }
    processQueue();
  }

  function changeSlide(direction, { revealControls = true, wheel = false } = {}) {
    if (!state.ready) return;
    if (revealControls) showHud();
    state.playing = true;
    resetPlaybackTimer();
    updatePlaybackControls();
    enqueueSlide(direction, wheel);
    startPlaybackTimer(DURATION_MS);
  }

  function togglePlayback(revealControls = true) {
    if (!state.ready) return;
    if (revealControls) showHud();
    if (state.playing) {
      if (state.timerId) {
        state.remainingMs = Math.max(0, state.deadline - performance.now());
      }
      state.playing = false;
      clearPlaybackTimer();
    } else {
      state.playing = true;
      startPlaybackTimer();
    }
    updatePlaybackControls();
  }

  function openFilePicker() {
    filePicker.click();
  }

  function loadBundledAssets() {
    replaceImages(BUNDLED_ASSET_PATHS.map((path) => ({
      name: path.slice(path.lastIndexOf("/") + 1),
      url: new URL(path.normalize("NFC"), document.baseURI).href,
      owned: false,
    })));
  }

  function replaceImages(images) {
    state.generation += 1;
    const generation = state.generation;
    state.cancelTransition?.();
    state.cancelTransition = null;
    window.clearTimeout(state.wheelTimerId);
    state.wheelTimerId = 0;
    state.wheelDeltaY = 0;
    state.lastWheelAt = -Infinity;
    state.images.forEach((image) => {
      if (image.owned) URL.revokeObjectURL(image.url);
    });
    state.images = images;
    state.index = 0;
    state.ready = false;
    state.queue = [];
    state.transitioning = false;
    clearPlaybackTimer();
    slides.replaceChildren();
    app.classList.remove("has-slides");
    state.playing = false;
    updateCounter();
    showInitialImage(generation);
  }

  function loadFiles(fileList) {
    const files = Array.from(fileList);
    const validFiles = files.filter((file) => (
      ACCEPTED_TYPES.has(file.type) || ACCEPTED_EXTENSIONS.test(file.name)
    ));
    filePicker.value = "";

    if (validFiles.length === 0) {
      showToast("Choose JPG, PNG, or WebP image files.");
      return;
    }

    const rejectedCount = files.length - validFiles.length;
    replaceImages(validFiles.map((file) => ({
      name: file.name,
      url: URL.createObjectURL(file),
      owned: true,
    })));

    if (rejectedCount > 0) {
      showToast(`${validFiles.length} image${validFiles.length === 1 ? "" : "s"} loaded; ${rejectedCount} unsupported file${rejectedCount === 1 ? " was" : "s were"} skipped.`);
    }
  }

  async function loadRemoteLibrary() {
    if (!manifestUrlInput.reportValidity()) return;
    fetchLibraryButton.disabled = true;
    fetchLibraryButton.textContent = "Loading…";
    try {
      const manifestUrl = new URL(manifestUrlInput.value.trim());
      if (manifestUrl.protocol !== "https:") {
        throw new Error("The manifest URL must use HTTPS.");
      }

      const response = await fetch(manifestUrl.href, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`The manifest request returned HTTP ${response.status}.`);
      }
      const manifest = await response.json();
      if (!manifest || typeof manifest !== "object"
        || !Array.isArray(manifest.images) || manifest.images.length === 0) {
        throw new Error('The manifest must contain a non-empty "images" array.');
      }

      const images = manifest.images.map((item, index) => {
        const source = typeof item === "string" ? item : item?.url;
        if (typeof source !== "string" || source.trim() === "") {
          throw new Error(`Image ${index + 1} is missing a URL.`);
        }
        const imageUrl = new URL(source.trim(), manifestUrl);
        if (imageUrl.protocol !== "https:") {
          throw new Error(`Image ${index + 1} must use an HTTPS URL.`);
        }
        const name = item && typeof item === "object" && typeof item.name === "string"
          ? item.name
          : `Page ${index + 1}`;
        return { name, url: imageUrl.href, owned: false };
      });

      replaceImages(images);
      libraryDialog.close();
    } catch (error) {
      libraryDialog.close();
      showToast(`Unable to load online library: ${error.message}`);
    } finally {
      fetchLibraryButton.disabled = false;
      fetchLibraryButton.textContent = "Load library";
    }
  }

  async function toggleFullscreen(revealControls = true) {
    if (revealControls) showHud();
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        showToast("Fullscreen is not supported by this browser.");
      }
    } catch (error) {
      showToast(`Could not change fullscreen mode: ${error.message}`);
    }
  }

  document.querySelector("#chooseImages").addEventListener("click", openFilePicker);
  document.querySelector("#playBundled").addEventListener("click", loadBundledAssets);
  document.querySelector("#playBundledButton").addEventListener("click", loadBundledAssets);
  document.querySelector("#uploadButton").addEventListener("click", openFilePicker);
  document.querySelector("#previousButton").addEventListener("click", () => changeSlide(-1));
  document.querySelector("#nextButton").addEventListener("click", () => changeSlide(1));
  playButton.addEventListener("click", togglePlayback);
  fullscreenButton.addEventListener("click", toggleFullscreen);
  document.querySelector("#helpButton").addEventListener("click", () => {
    showHud();
    helpDialog.showModal();
  });
  helpDialog.addEventListener("close", showHud);
  libraryDialog.addEventListener("close", showHud);
  const openLibraryDialog = () => {
    showHud();
    libraryDialog.showModal();
    manifestUrlInput.focus();
  };
  document.querySelector("#loadLibrary").addEventListener("click", openLibraryDialog);
  document.querySelector("#libraryButton").addEventListener("click", openLibraryDialog);
  fetchLibraryButton.addEventListener("click", loadRemoteLibrary);
  filePicker.addEventListener("change", () => {
    if (filePicker.files?.length) loadFiles(filePicker.files);
  });

  document.addEventListener("fullscreenchange", () => {
    const isFullscreen = Boolean(document.fullscreenElement);
    fullscreenButton.setAttribute("aria-label", isFullscreen ? "Exit fullscreen" : "Enter fullscreen");
    fullscreenButton.title = isFullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)";
  });

  document.addEventListener("keydown", (event) => {
    if (helpDialog.open || libraryDialog.open || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    const isTextEntry = target instanceof HTMLElement
      && (target.isContentEditable
        || target.tagName === "TEXTAREA"
        || target.tagName === "SELECT"
        || (target.tagName === "INPUT" && target.getAttribute("type") !== "file"));
    if (isTextEntry) return;

    const mediaKeys = [event.key, event.code];
    if (event.keyCode === 0xae || mediaKeys.some((key) => ["AudioVolumeDown", "VolumeDown"].includes(key))) {
      event.preventDefault();
      changeSlide(-1, { revealControls: false });
      return;
    }
    if (event.keyCode === 0xaf || mediaKeys.some((key) => ["AudioVolumeUp", "VolumeUp"].includes(key))) {
      event.preventDefault();
      changeSlide(1, { revealControls: false });
      return;
    }

    if (["ArrowLeft", "ArrowRight", " "].includes(event.key)) {
      event.preventDefault();
    }
    if (event.key === "ArrowLeft") changeSlide(-1, { revealControls: false });
    if (event.key === "ArrowRight") changeSlide(1, { revealControls: false });
    if (event.key === " ") togglePlayback(false);
    if (event.key.toLowerCase() === "f" && !event.repeat) toggleFullscreen(false);
  });

  document.addEventListener("wheel", (event) => {
    if (!state.ready || helpDialog.open || libraryDialog.open) return;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    state.wheelDeltaY += event.deltaY * scale;
    window.clearTimeout(state.wheelTimerId);
    state.wheelTimerId = window.setTimeout(() => {
      state.wheelTimerId = 0;
      const deltaY = state.wheelDeltaY;
      state.wheelDeltaY = 0;
      const now = performance.now();
      if (Math.abs(deltaY) < WHEEL_DELTA_THRESHOLD || now - state.lastWheelAt < WHEEL_COOLDOWN_MS) return;
      state.lastWheelAt = now;
      changeSlide(deltaY > 0 ? 1 : -1, { revealControls: false, wheel: true });
    }, WHEEL_DEBOUNCE_MS);
  }, { passive: false });

  document.addEventListener("pointermove", showHud, { passive: true });
  document.addEventListener("pointerdown", showHud, { passive: true });

  window.addEventListener("beforeunload", () => {
    window.cancelAnimationFrame(state.animationFrame);
    clearPlaybackTimer();
    window.clearTimeout(state.wheelTimerId);
    state.images.forEach((image) => {
      if (image.owned) URL.revokeObjectURL(image.url);
    });
  });

  updateCounter();
  updatePlaybackControls();
  updateProgress();
})();
