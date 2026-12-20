// LoopHound landing page and presenter. Plain JavaScript, no requests.
// Loaded in <head>: the first part runs before the page paints, the rest on DOMContentLoaded.
(function () {
  "use strict";

  var root = document.documentElement;
  var params = new URLSearchParams(location.search);
  var isNotes = params.has("notes");
  var isDemo = params.has("demo") && !isNotes;
  var CHANNEL = "loophound-present";
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  root.classList.remove("no-js");
  root.classList.add("js");
  if (!reduceMotion.matches) root.classList.add("motion");
  if (isNotes) root.classList.add("is-notes");
  if (isDemo) root.classList.add("is-demo");
  // In the presenter we put the reader back at the section in the hash ourselves.
  if (isDemo && "scrollRestoration" in history) history.scrollRestoration = "manual";

  document.addEventListener("DOMContentLoaded", function () {
    if (isNotes) {
      initNotes();
      return;
    }
    initMedia();
    initCopy();
    initTabs();
    initWalk();
    initLightbox();
    initReveal();
    initCounters();
    if (isDemo) initPresenter();
  });

  /* ---------- Shared helpers ---------- */

  function each(selector, fn, scope) {
    Array.prototype.forEach.call((scope || document).querySelectorAll(selector), fn);
  }

  function openChannel(onMessage) {
    var bc = null;
    try {
      bc = new BroadcastChannel(CHANNEL);
      bc.onmessage = function (e) { onMessage(e.data || {}); };
    } catch (err) {
      bc = null;
    }
    return {
      post: function (msg) {
        if (!bc) return;
        try { bc.postMessage(msg); } catch (err) { /* window closing */ }
      }
    };
  }

  function sectionTitle(s) {
    var h = s.querySelector("h1, h2");
    var text = h ? h.textContent : (s.getAttribute("aria-label") || s.id);
    return text.replace(/\s+/g, " ").trim();
  }

  function allSections() {
    return Array.prototype.slice.call(document.querySelectorAll("main > section[id]"));
  }

  // Sections shown in the presenter: demo-only ones in, public-only ones out.
  function presenterSections() {
    return allSections().filter(function (s) { return !s.hasAttribute("data-public-only"); });
  }

  function notesFor(id) {
    var notes = window.LOOPHOUND_NOTES || {};
    return Object.prototype.hasOwnProperty.call(notes, id) ? String(notes[id]) : "";
  }

  /* ---------- Notes view (?notes) ---------- */

  function initNotes() {
    var view = document.getElementById("notes-view");
    var titleEl = document.getElementById("notes-title");
    var bodyEl = document.getElementById("notes-body");
    var nextEl = document.getElementById("notes-next");
    view.hidden = false;
    document.title = "LoopHound notes";

    function show(id, title, next) {
      titleEl.textContent = title;
      bodyEl.textContent = notesFor(id);
      nextEl.textContent = next ? "next: " + next : "";
    }

    // Until the main window answers, show the section from this window's own hash (or the first one).
    var list = presenterSections();
    var wanted = decodeURIComponent(location.hash.slice(1));
    var i = Math.max(0, list.findIndex(function (s) { return s.id === wanted; }));
    if (list.length) show(list[i].id, sectionTitle(list[i]), list[i + 1] ? sectionTitle(list[i + 1]) : "");

    var channel = openChannel(function (msg) {
      if (msg.type === "section" && typeof msg.id === "string") {
        show(msg.id, String(msg.title || msg.id), msg.next ? String(msg.next) : "");
      }
    });
    channel.post({ type: "hello" });
  }

  /* ---------- Images: grey box with the file name when missing; GIF pause ---------- */

  function initMedia() {
    each(".media", function (box) {
      var img = box.querySelector("img");
      if (!img) return;
      if (img.complete) {
        if (img.naturalWidth === 0) markMissing(box, img); else imageReady(box, img);
      } else {
        img.addEventListener("error", function () { markMissing(box, img); }, { once: true });
        img.addEventListener("load", function () { imageReady(box, img); }, { once: true });
      }
    });
  }

  function markMissing(box, img) {
    if (box.classList.contains("is-missing")) return;
    var file = box.getAttribute("data-file") || img.getAttribute("src");
    var small = box.classList.contains("media-logo");
    var ph = document.createElement("span");
    ph.className = "media-placeholder";
    ph.setAttribute("role", "img");
    ph.setAttribute("aria-label", img.alt);
    ph.title = file;
    ph.textContent = small ? file.split("/").pop() : file;
    img.hidden = true;
    box.classList.add("is-missing");
    box.appendChild(ph);
  }

  function imageReady(box, img) {
    if (box.classList.contains("media-gif")) initGifToggle(box, img);
  }

  // WCAG 2.2.2: a long animation needs a pause control. With reduced motion it starts paused.
  function initGifToggle(box, img) {
    var canvas = document.createElement("canvas");
    var button = document.createElement("button");
    canvas.className = "media-still";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", img.alt);
    canvas.hidden = true;
    button.type = "button";
    button.className = "gif-toggle";
    box.appendChild(canvas);
    box.appendChild(button);

    function pause() {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      try { canvas.getContext("2d").drawImage(img, 0, 0); } catch (err) { /* still shows the box */ }
      canvas.hidden = false;
      img.hidden = true;
      button.textContent = "play";
      button.setAttribute("aria-label", "Play animation");
    }
    function play() {
      img.hidden = false;
      canvas.hidden = true;
      button.textContent = "pause";
      button.setAttribute("aria-label", "Pause animation");
    }
    button.addEventListener("click", function () {
      if (img.hidden) play(); else pause();
    });
    if (reduceMotion.matches) pause(); else play();
  }

  /* ---------- Copy buttons ---------- */

  function initCopy() {
    var live = document.getElementById("live");
    each(".command", function (box) {
      var button = box.querySelector(".copy");
      var source = box.querySelector(".command-text");
      if (!button || !source) return;
      var timer = 0;
      button.setAttribute("aria-label", "Copy: " + source.textContent.trim().split("\n")[0]);
      button.addEventListener("click", function () {
        var text = source.textContent.trim();
        copyText(text).then(function () {
          flash("copied", "Copied to clipboard");
        }, function () {
          selectText(source);
          flash("copy failed", "Copy failed. The text is selected so you can copy it.");
        });
      });
      function flash(label, message) {
        button.textContent = label;
        button.classList.add("is-done");
        live.textContent = message;
        clearTimeout(timer);
        timer = setTimeout(function () {
          button.textContent = "copy";
          button.classList.remove("is-done");
          live.textContent = "";
        }, 2000);
      }
    });
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.className = "copy-buffer";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      document.body.removeChild(area);
      if (ok) resolve(); else reject(new Error("copy failed"));
    });
  }

  function selectText(node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /* ---------- Tabs (walkthrough, result sets, getting started) ---------- */

  // Without JavaScript every panel shows. With it, one panel per group, WAI-ARIA tab keys.
  function initTabs() {
    each("[data-tabs]", function (box) {
      var tabs = Array.prototype.slice.call(box.querySelectorAll("[role='tab']"));
      if (!tabs.length) return;
      var current = 0;

      function select(i, focus) {
        current = (i + tabs.length) % tabs.length;
        tabs.forEach(function (t, j) {
          var on = j === current;
          t.setAttribute("aria-selected", on ? "true" : "false");
          t.tabIndex = on ? 0 : -1;
          var panel = document.getElementById(t.getAttribute("aria-controls"));
          if (panel) panel.hidden = !on;
        });
        if (focus) tabs[current].focus();
      }

      tabs.forEach(function (t, i) {
        t.addEventListener("click", function () {
          select(i, false);
          box.dispatchEvent(new CustomEvent("tabs:user"));
        });
        t.addEventListener("keydown", function (e) {
          var to = -1;
          switch (e.key) {
            case "ArrowRight": case "ArrowDown": to = current + 1; break;
            case "ArrowLeft": case "ArrowUp": to = current - 1; break;
            case "Home": to = 0; break;
            case "End": to = tabs.length - 1; break;
            default: return;
          }
          e.preventDefault(); // also keeps the presenter's arrow keys out of it
          select(to, true);
          box.dispatchEvent(new CustomEvent("tabs:user"));
        });
      });

      var start = tabs.findIndex(function (t) { return t.getAttribute("aria-selected") === "true"; });
      select(Math.max(0, start), false);
      box.tabsNext = function () { select(current + 1, false); };
    });
  }

  /* ---------- Walkthrough autoplay ---------- */

  function initWalk() {
    each(".walk", function (walk) {
      var button = walk.querySelector("[data-play]");
      var ms = parseInt(walk.getAttribute("data-autoplay"), 10) || 6000;
      var timer = 0;
      if (!button || !walk.tabsNext) return;
      walk.style.setProperty("--walk-ms", ms + "ms");

      function restartBar() {
        // Re-trigger the progress bar animation on the newly selected tab.
        walk.classList.remove("is-playing");
        void walk.offsetWidth;
        walk.classList.add("is-playing");
      }
      function play() {
        clearInterval(timer);
        restartBar();
        timer = setInterval(function () { walk.tabsNext(); restartBar(); }, ms);
        button.textContent = "Pause";
        button.setAttribute("aria-pressed", "true");
      }
      function stop() {
        clearInterval(timer);
        timer = 0;
        walk.classList.remove("is-playing");
        button.textContent = "Play";
        button.setAttribute("aria-pressed", "false");
      }

      button.addEventListener("click", function () { if (timer) stop(); else play(); });
      walk.addEventListener("tabs:user", stop);

      // Start once when it scrolls into view, on the public page only and only with motion allowed.
      if (isDemo || reduceMotion.matches || !("IntersectionObserver" in window)) return;
      var started = false;
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting && !started) { started = true; play(); }
          else if (!en.isIntersecting && timer) stop();
        });
      }, { threshold: 0.5 });
      io.observe(walk);
    });
  }

  /* ---------- Lightbox for screenshots ---------- */

  function initLightbox() {
    var dialog = document.getElementById("lightbox");
    var big = document.getElementById("lightbox-img");
    if (!dialog || typeof dialog.showModal !== "function") return;
    each("[data-lightbox]", function (button) {
      button.addEventListener("click", function () {
        var img = button.querySelector("img");
        if (!img || img.hidden) return;
        big.src = img.currentSrc || img.src;
        big.alt = img.alt;
        dialog.showModal();
      });
    });
    // A click on the dark area around the image closes it.
    dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  }

  /* ---------- Scroll reveal and counters ---------- */

  function initReveal() {
    var items = document.querySelectorAll(".reveal");
    if (isDemo || reduceMotion.matches || !("IntersectionObserver" in window)) {
      each(".reveal", function (el) { el.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add("is-in");
        io.unobserve(en.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    Array.prototype.forEach.call(items, function (el) { io.observe(el); });
  }

  function initCounters() {
    if (reduceMotion.matches || !("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        countUp(en.target);
      });
    }, { threshold: 0.6 });
    each("[data-count]", function (el) { io.observe(el); });
  }

  function countUp(el) {
    var end = parseInt(el.getAttribute("data-count"), 10);
    if (!(end > 0)) return;
    var t0 = 0;
    var dur = 900;
    function frame(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / dur);
      el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    // Whatever happens to animation frames, end on the real number.
    setTimeout(function () { el.textContent = String(end); }, dur + 100);
  }

  /* ---------- Presenter (?demo): keys, hash, part marker, notes sync ---------- */

  function initPresenter() {
    var sections = allSections();
    sections.forEach(function (s) {
      if (s.hasAttribute("data-demo-only")) s.hidden = false;
      if (s.hasAttribute("data-public-only")) s.hidden = true;
    });
    var marker = document.getElementById("part-marker");
    var parts = sections.reduce(function (max, s) {
      return Math.max(max, parseInt(s.getAttribute("data-part"), 10) || 0);
    }, 0);
    marker.hidden = false;

    var current = null;
    var lockUntil = 0;     // while our own smooth scroll runs, scroll events do not change the section
    var userMoved = false; // the reader scrolled before images finished loading

    function list() {
      return sections.filter(function (s) { return !s.hidden; });
    }

    function stateOf(s) {
      var l = list();
      var next = l[l.indexOf(s) + 1];
      return { type: "section", id: s.id, title: sectionTitle(s), next: next ? sectionTitle(next) : "", part: s.getAttribute("data-part") };
    }

    var channel = openChannel(function (msg) {
      if (msg.type === "hello" && current) channel.post(stateOf(current));
    });

    function setCurrent(s, writeHash) {
      if (!s || s === current) return;
      current = s;
      marker.textContent = s.getAttribute("data-part") + "/" + parts;
      if (writeHash && !(s === list()[0] && !location.hash)) {
        try { history.replaceState(history.state, "", location.search + "#" + s.id); } catch (err) { /* keep going */ }
      }
      channel.post(stateOf(s));
    }

    // The current section is the last one whose top has passed 35% of the screen.
    function fromScroll() {
      var l = list();
      var doc = document.documentElement;
      if (window.scrollY + window.innerHeight >= doc.scrollHeight - 2) return l[l.length - 1];
      var line = window.innerHeight * 0.35;
      var found = l[0];
      for (var i = 0; i < l.length; i++) {
        if (l[i].getBoundingClientRect().top <= line) found = l[i];
      }
      return found;
    }

    function scrollToSection(s, behavior) {
      if (s === list()[0]) window.scrollTo({ top: 0, behavior: behavior });
      else s.scrollIntoView({ block: "start", behavior: behavior });
    }

    function goTo(index) {
      var l = list();
      var s = l[index];
      if (!s) return false;
      var behavior = reduceMotion.matches ? "instant" : "smooth";
      lockUntil = Date.now() + (behavior === "smooth" ? 1200 : 100);
      scrollToSection(s, behavior);
      setCurrent(s, true);
      // Move the keyboard starting point too, without a visible ring or extra scroll.
      s.setAttribute("tabindex", "-1");
      s.focus({ preventScroll: true });
      return true;
    }

    function isTextField(el) {
      if (!el || el === document.body) return false;
      if (el.isContentEditable) return true;
      var tag = el.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return true;
      if (tag === "INPUT") {
        var type = (el.getAttribute("type") || "text").toLowerCase();
        return ["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image"].indexOf(type) === -1;
      }
      return false;
    }

    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (isTextField(e.target)) return;
      if (document.querySelector("dialog[open]")) return;
      var dir = 0;
      switch (e.key) {
        case "ArrowRight": case "ArrowDown": case "PageDown": dir = 1; break;
        case "ArrowLeft": case "ArrowUp": case "PageUp": dir = -1; break;
        case " ": case "Spacebar":
          // Space still presses a focused button.
          if (e.target.closest && e.target.closest("button, summary, [role='button']")) return;
          dir = 1;
          break;
        default: return;
      }
      var l = list();
      var at = Math.max(0, l.indexOf(current || fromScroll()));
      if (goTo(at + dir)) e.preventDefault();
    });

    function onUserScroll() {
      userMoved = true;
      lockUntil = 0;
    }
    window.addEventListener("wheel", onUserScroll, { passive: true });
    window.addEventListener("touchstart", onUserScroll, { passive: true });
    window.addEventListener("scrollend", function () { lockUntil = 0; });

    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking || Date.now() < lockUntil) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        if (Date.now() >= lockUntil) setCurrent(fromScroll(), true);
      });
    }, { passive: true });

    // Start at the section in the hash (reload stays in place), or wherever the page is.
    var wanted = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    var start = wanted && list().indexOf(wanted) !== -1 ? wanted : null;
    if (start) {
      scrollToSection(start, "instant");
      setCurrent(start, false);
    } else {
      setCurrent(fromScroll(), false);
    }
    // Images can change the page height after this; line the section up again once they are in.
    window.addEventListener("load", function () {
      if (start && !userMoved && current === start) scrollToSection(start, "instant");
    });
  }
})();
