(function () {
  "use strict";

  let clockInterval = null;
  let scrollAbort = null;
  let keyAbort = null;
  let ytPollTimeout = null;
  let glitchTimeout = null;
  let isHacked = false;
  let activePlayer = null;

  const pageCache = new Map();

  function fetchPageHtml(url) {
    if (pageCache.has(url)) return pageCache.get(url);

    const promise = fetch(url, { cache: "no-cache" })
      .then((res) => {
        if (!res.ok) throw new Error("fetch failed");
        return res.text();
      })
      .catch((err) => {
        pageCache.delete(url);
        throw err;
      });

    pageCache.set(url, promise);
    return promise;
  }

  function prefetchPage(url) {
    if (pageCache.has(url) || url === window.location.href) return;
    fetchPageHtml(url).catch(() => {});
  }

  function stopGlitch(resetState = false) {
    if (glitchTimeout) {
      clearTimeout(glitchTimeout);
      glitchTimeout = null;
    }

    if (resetState) {
      isHacked = false;
      const card = document.querySelector(".home__card");
      if (card) card.classList.remove("is-hacked");
    }

    document
      .querySelectorAll(".home__video-btn, .about__video-btn")
      .forEach((btn) => {
        btn.classList.remove("is-glitching");
        if (btn.dataset.originalHtml) {
          btn.innerHTML = btn.dataset.originalHtml;
        }
      });
  }

  function cleanupPage() {
    stopGlitch(true);

    if (ytPollTimeout) {
      clearTimeout(ytPollTimeout);
      ytPollTimeout = null;
    }
    if (clockInterval) {
      clearInterval(clockInterval);
      clockInterval = null;
    }
    if (scrollAbort) {
      scrollAbort.abort();
      scrollAbort = null;
    }
    if (keyAbort) {
      keyAbort.abort();
      keyAbort = null;
    }
    if (activePlayer && typeof activePlayer.destroy === "function") {
      try {
        activePlayer.destroy();
      } catch (e) {}
      activePlayer = null;
    }
  }

  function ensureYouTubeAPI() {
    if (typeof YT !== "undefined" && YT.Player) return true;
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    }
    return false;
  }

  function initClock() {
    const el = document.getElementById("minsk-time");
    if (clockInterval) {
      clearInterval(clockInterval);
      clockInterval = null;
    }
    if (!el) return;

    function update() {
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const minsk = new Date(utc + 3 * 3600000);
      const hh = String(minsk.getHours()).padStart(2, "0");
      const mm = String(minsk.getMinutes()).padStart(2, "0");
      el.textContent = hh + ":" + mm;
      el.setAttribute("datetime", minsk.toISOString());
    }

    update();
    clockInterval = setInterval(update, 10000);
  }

  function setCardOpen(open) {
    const card = document.querySelector(".home__card, .about__card");
    if (!card) return;
    card.classList.toggle("is-expanded", open);
    card.classList.toggle("is-video-visible", open);
  }

  function initScrollTrigger() {
    if (scrollAbort) scrollAbort.abort();
    scrollAbort = new AbortController();
    const signal = scrollAbort.signal;

    const card = document.querySelector(".home__card, .about__card");
    if (!card) return;

    const THRESHOLD = 15;

    window.addEventListener(
      "wheel",
      function (e) {
        if (window.innerWidth <= 900) return;

        if (e.deltaY > THRESHOLD) {
          setCardOpen(true);
        } else if (e.deltaY < -THRESHOLD && window.scrollY <= 0) {
          setCardOpen(false);
        }
      },
      { passive: true, signal },
    );

    const scrollBtn = document.getElementById("scroll-hint-btn");
    if (scrollBtn) {
      scrollBtn.addEventListener(
        "click",
        function (e) {
          e.preventDefault();
          setCardOpen(true);
        },
        { signal },
      );
    }
  }

  function initKeyboardNav() {
    if (keyAbort) keyAbort.abort();
    keyAbort = new AbortController();

    document.addEventListener(
      "keydown",
      function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        const tag = e.target && e.target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          (e.target && e.target.isContentEditable)
        ) {
          return;
        }

        const card = document.querySelector(".home__card, .about__card");
        if (!card || !card.classList.contains("is-video-visible")) return;

        if (e.key === "ArrowLeft") {
          const prev =
            document.getElementById("home-prev-video") ||
            document.getElementById("prev-video");
          if (prev) {
            e.preventDefault();
            prev.click();
          }
        } else if (e.key === "ArrowRight") {
          const next =
            document.getElementById("home-next-video") ||
            document.getElementById("next-video");
          if (next) {
            e.preventDefault();
            next.click();
          }
        } else if (e.code === "KeyR") {
          const rand = document.getElementById("random-video");
          if (rand) {
            e.preventDefault();
            rand.click();
          }
        }
      },
      { signal: keyAbort.signal },
    );
  }

  function initYouTube() {
    const homeEl = document.getElementById("yt-player-home");
    const aboutEl = document.getElementById("yt-player");

    if (!homeEl && !aboutEl) return;

    if (!ensureYouTubeAPI()) {
      ytPollTimeout = setTimeout(initYouTube, 100);
      return;
    }

    // --- ГЛАВНАЯ СТРАНИЦА ---
    if (homeEl && !homeEl.dataset.ytReady) {
      homeEl.dataset.ytReady = "1";

      const normalVideos = ["Yb5ivvcTvRQ", "fBP4qVW-uw8"];
      const hackedVideos = ["oJxS-0YcllA", "m2o97OBOS44"];
      const validHackedVideos = hackedVideos.filter((id) => id.trim() !== "");

      let normalIndex = 0;
      let hackedIndex = 0;

      const homePlayer = new YT.Player("yt-player-home", {
        videoId: normalVideos[0],
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onReady: function (event) {
            event.target.setVolume(25);

            const prevBtn = document.getElementById("home-prev-video");
            const nextBtn = document.getElementById("home-next-video");
            const avatar = document.querySelector(".home__avatar");

            const preloadedAva = new Image();
            preloadedAva.src = "images/Ava.png";

            if (prevBtn && nextBtn) {
              const newPrev = prevBtn.cloneNode(true);
              const newNext = nextBtn.cloneNode(true);
              prevBtn.replaceWith(newPrev);
              nextBtn.replaceWith(newNext);

              newPrev.addEventListener("click", (e) => {
                e.preventDefault();
                if (isHacked) {
                  if (!validHackedVideos.length) return;
                  hackedIndex =
                    (hackedIndex - 1 + validHackedVideos.length) %
                    validHackedVideos.length;
                  homePlayer.loadVideoById(validHackedVideos[hackedIndex]);
                } else {
                  normalIndex =
                    (normalIndex - 1 + normalVideos.length) %
                    normalVideos.length;
                  homePlayer.loadVideoById(normalVideos[normalIndex]);
                }
              });

              newNext.addEventListener("click", (e) => {
                e.preventDefault();
                if (isHacked) {
                  if (!validHackedVideos.length) return;
                  hackedIndex = (hackedIndex + 1) % validHackedVideos.length;
                  homePlayer.loadVideoById(validHackedVideos[hackedIndex]);
                } else {
                  normalIndex = (normalIndex + 1) % normalVideos.length;
                  homePlayer.loadVideoById(normalVideos[normalIndex]);
                }
              });
            }

            if (avatar && !avatar.dataset.easterEgg) {
              avatar.dataset.easterEgg = "1";

              function runGlitch() {
                if (!isHacked) return;

                const btns = document.querySelectorAll(".home__video-btn");
                if (!btns.length) {
                  stopGlitch(true);
                  return;
                }

                const chars = [
                  "#",
                  "$",
                  "%",
                  "&",
                  "*",
                  "!",
                  "?",
                  "@",
                  "^",
                  "~",
                  "<",
                  ">",
                  "|",
                ];

                btns.forEach((btn) => {
                  if (!btn.dataset.originalHtml) {
                    btn.dataset.originalHtml = btn.innerHTML;
                  }
                  const ch = chars[Math.floor(Math.random() * chars.length)];
                  btn.innerHTML = `<span style="font-family: monospace; font-size: 20px;">${ch}</span>`;
                  btn.classList.add("is-glitching");
                });

                glitchTimeout = setTimeout(() => {
                  btns.forEach((btn) => {
                    btn.classList.remove("is-glitching");
                    if (btn.dataset.originalHtml) {
                      btn.innerHTML = btn.dataset.originalHtml;
                    }
                  });

                  if (isHacked) {
                    glitchTimeout = setTimeout(
                      runGlitch,
                      1000 + Math.random() * 3000,
                    );
                  }
                }, 500);
              }

              avatar.addEventListener("click", () => {
                if (avatar.classList.contains("is-swapping")) return;

                isHacked = !isHacked;
                stopGlitch(false);

                const card = document.querySelector(".home__card");
                if (card) card.classList.toggle("is-hacked", isHacked);

                avatar.classList.add("is-swapping");
                setTimeout(() => {
                  avatar.src = isHacked
                    ? "images/Ava.png"
                    : "images/favicon.png";
                  setTimeout(() => avatar.classList.remove("is-swapping"), 50);
                }, 300);
                if (isHacked) {
                  setCardOpen(true);
                  if (validHackedVideos.length > 0) {
                    hackedIndex = 0;
                    homePlayer.loadVideoById(validHackedVideos[hackedIndex]);
                  }
                  runGlitch();
                } else {
                  normalIndex = 0;
                  homePlayer.loadVideoById(normalVideos[normalIndex]);
                }
              });
            }
          },
          onStateChange: function (event) {
            if (event.data === 0) {
              if (isHacked && validHackedVideos.length) {
                hackedIndex = (hackedIndex + 1) % validHackedVideos.length;
                homePlayer.loadVideoById(validHackedVideos[hackedIndex]);
              } else {
                normalIndex = (normalIndex + 1) % normalVideos.length;
                homePlayer.loadVideoById(normalVideos[normalIndex]);
              }
            }
          },
        },
      });

      activePlayer = homePlayer;
    }

    // --- СТРАНИЦА ABOUT ---
    if (aboutEl && !aboutEl.dataset.ytReady) {
      aboutEl.dataset.ytReady = "1";

      const videoIds = [
        "AcQ3Di2Gewc",
        "bs6ozNR8ZaU",
        "Gk0JszYHSus",
        "Rgfy-cSmgzY",
        "pogzLhe13FQ",
      ];
      let currentVideoIndex = 0;

      const player = new YT.Player("yt-player", {
        videoId: videoIds[0],
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
        events: {
          onReady: function (event) {
            event.target.setVolume(5);

            const prevBtn = document.getElementById("prev-video");
            const randomBtn = document.getElementById("random-video");
            const nextBtn = document.getElementById("next-video");

            if (prevBtn && nextBtn && randomBtn) {
              const newPrev = prevBtn.cloneNode(true);
              const newRandom = randomBtn.cloneNode(true);
              const newNext = nextBtn.cloneNode(true);

              prevBtn.replaceWith(newPrev);
              randomBtn.replaceWith(newRandom);
              nextBtn.replaceWith(newNext);

              newPrev.addEventListener("click", (e) => {
                e.preventDefault();
                currentVideoIndex =
                  (currentVideoIndex - 1 + videoIds.length) % videoIds.length;
                player.loadVideoById(videoIds[currentVideoIndex]);
              });

              newNext.addEventListener("click", (e) => {
                e.preventDefault();
                currentVideoIndex = (currentVideoIndex + 1) % videoIds.length;
                player.loadVideoById(videoIds[currentVideoIndex]);
              });

              newRandom.addEventListener("click", (e) => {
                e.preventDefault();
                const duration = player.getDuration();
                if (duration > 0) {
                  const randomTime = Math.random() * Math.max(0, duration - 5);
                  player.seekTo(randomTime, true);
                }
              });
            }
          },
          onStateChange: function (event) {
            if (event.data === 0) {
              currentVideoIndex = (currentVideoIndex + 1) % videoIds.length;
              player.loadVideoById(videoIds[currentVideoIndex]);
            }
          },
        },
      });

      activePlayer = player;
    }
  }

  function initPage() {
    initClock();
    initScrollTrigger();
    initKeyboardNav();
    setTimeout(initYouTube, 50);
  }

  function isInternalLink(a) {
    if (!a) return false;
    if (a.target && a.target !== "" && a.target !== "_self") return false;
    if (a.hasAttribute("download")) return false;

    const href = a.getAttribute("href");
    if (!href) return false;
    if (href.startsWith("#")) return false;
    if (href.startsWith("mailto:")) return false;
    if (href.startsWith("tel:")) return false;

    if (href.startsWith("http://") || href.startsWith("https://")) {
      try {
        const url = new URL(href);
        return url.origin === window.location.origin;
      } catch (e) {
        return false;
      }
    }

    return true;
  }

  async function navigateTo(url, push) {
    try {
      const text = await fetchPageHtml(url);
      const doc = new DOMParser().parseFromString(text, "text/html");

      const newMain = doc.querySelector("main");
      const newTitle = doc.querySelector("title");
      const currentMain = document.querySelector("main");

      if (!newMain || !currentMain) throw new Error("no main");

      newMain.style.opacity = "0";
      newMain.style.transition = "opacity 0.28s ease";

      currentMain.style.transition = "opacity 0.24s ease";
      currentMain.style.opacity = "0";
      currentMain.style.pointerEvents = "none";

      await new Promise((r) => setTimeout(r, 240));

      cleanupPage();
      currentMain.replaceWith(newMain);

      if (newTitle) document.title = newTitle.textContent;

      const metaKeys = [
        ["name", "description"],
        ["property", "og:title"],
        ["property", "og:description"],
        ["name", "twitter:title"],
        ["name", "twitter:description"],
      ];
      metaKeys.forEach(([attr, val]) => {
        const oldMeta = document.querySelector(`meta[${attr}="${val}"]`);
        const newMeta = doc.querySelector(`meta[${attr}="${val}"]`);
        if (oldMeta && newMeta) {
          oldMeta.setAttribute("content", newMeta.getAttribute("content"));
        }
      });

      if (push) history.pushState({}, "", url);

      window.scrollTo(0, 0);
      initPage();

      window.dispatchEvent(new Event("route:changed"));

      requestAnimationFrame(() => {
        newMain.style.opacity = "1";
        setTimeout(() => {
          newMain.style.transition = "";
          newMain.style.opacity = "";
        }, 320);
      });
    } catch (err) {
      window.location.href = url;
    }
  }

  function handlePrefetch(e) {
    const a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!isInternalLink(a)) return;
    const href = a.getAttribute("href");
    const url = new URL(href, window.location.href).href;
    prefetchPage(url);
  }

  document.addEventListener("mouseover", handlePrefetch, { passive: true });
  document.addEventListener("focusin", handlePrefetch, { passive: true });

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented) return;
    if (e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const a = e.target.closest("a");
    if (!isInternalLink(a)) return;

    const href = a.getAttribute("href");
    e.preventDefault();

    const url = new URL(href, window.location.href).href;
    if (url === window.location.href) return;
    navigateTo(url, true);
  });

  window.addEventListener("popstate", function () {
    navigateTo(window.location.href, false);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPage);
  } else {
    initPage();
  }
})();
