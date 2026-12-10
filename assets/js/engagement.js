/* Engagement + CTR instrumentation. No dependencies. */
(function () {
  "use strict";
  var s = document.currentScript || {};
  var d = s.dataset || {};
  var EV = {
    image: d.evImage || "image_click",
    anchor: d.evAnchor || "affiliate_click",
    scroll: d.evScroll || "scroll_depth",
    read: d.evRead || "read_complete",
  };
  var stickyAfter = parseFloat(d.stickyAfter || "18");

  /* ---- SeriouslySimpleAnalytics: which events to forward -------------------------------------
     wa.js already records pageviews, dwell/engaged time and max scroll depth natively (and every
     outbound click, with its data-* attributes), so we only forward the events it cannot derive:
       affiliate_click -> which slot + whether an IMAGE or TEXT earned it   (the whole point of the site)
       image_click     -> clicks on internal image links (cards)
       read_complete   -> reached the end of the article
     scroll_depth and time_on_page are deliberately NOT sent: SSA measures both itself, so they
     would only add duplicate rows. */
  var SSA_EVENTS = {};
  SSA_EVENTS[EV.anchor] = SSA_EVENTS[EV.image] = SSA_EVENTS[EV.read] = true;

  /* ---- generic event sink: GTM (dataLayer), Plausible, PostHog, SeriouslySimpleAnalytics ----
     Google is reached through the dataLayer and nothing else. A second,
     parallel emission used to sit on the line above this one --
     window.gtag("event", name, props) -- left over from when the page
     carried its own gtag.js for property G-BL273NJ30V. Google Tag Manager
     owns that path now, and the gtag shim inside the GTM snippet pushes to
     THIS SAME dataLayer, so keeping both put every event in twice: ten
     scroll milestones arrived as twenty entries, one plain object and one
     gtag command argument list. It was invisible while the container had no
     triggers, and would have double-counted every affiliate click the moment
     one was added. One event, one push. */
  function track(name, props) {
    props = props || {};
    try { (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name }, props)); } catch (e) {}
    try { if (typeof window.plausible === "function") window.plausible(name, { props: props }); } catch (e) {}
    try { if (window.posthog) window.posthog.capture(name, props); } catch (e) {}
    // Same account as the wa.js tag (data-site); absent on dev previews and behind ad-blockers, hence the guards.
    try { if (SSA_EVENTS[name] && window.__webAnalytics && typeof window.__webAnalytics.track === "function") window.__webAnalytics.track(name, props); } catch (e) {}
    if (window.__CTR_DEBUG) console.debug("[track]", name, props);
  }

  /* ---- reading progress bar ---- */
  var bar = document.querySelector("#read-progress span");
  var article = document.querySelector(".post-body") || document.querySelector("main");

  function scrollPct() {
    var h = document.documentElement;
    var max = (h.scrollHeight - h.clientHeight) || 1;
    var top = h.scrollTop || window.pageYOffset;
    /* Fractional device pixels and browser zoom routinely leave scrollTop a
       hair short of max at the very bottom, which would strand the 100%
       milestone permanently out of reach. One pixel of tolerance closes it,
       and it rounds the progress bar off to a full 100% too. */
    if (top >= max - 1) return 100;
    return Math.min(100, Math.max(0, top / max * 100));
  }

  /* ---- sticky CTA + back-to-top ---- */
  var sticky = document.querySelector("#sticky-cta");
  var toTop = document.querySelector(".to-top");
  if (sticky) sticky.hidden = false;

  /* ---- scroll-depth milestones + read-complete ----
     10% resolution: one milestone every 10% of the page, 100% included.
     This was [25, 50, 75, 90], which could not tell "bounced at the hero"
     apart from "read a quarter" and never recorded reaching the real bottom
     at all. Ten evenly spaced steps make the drop-off curve readable and
     keep every bucket the same width, so figures compare across pages.
     Semantics are "reached at least this far", so a jump to an anchor near
     the foot of the page legitimately fires every milestone it passed. */
  var milestones = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  var hit = {};
  var readFired = false;

  /* ---- engaged time, accumulated at 1-second resolution ----
     What ships as time_on_page is a count of whole seconds the page was
     actually VISIBLE. It is deliberately not a wall-clock subtraction, which
     is what this used to be (`Date.now() - startTime`) and which was wrong
     twice over:
       * it counted time the tab spent hidden, so a page parked in a
         background tab reported hours of attentive "reading";
       * it was read exactly once, on the FIRST visibilitychange, so tabbing
         away at three seconds and coming back to read for ten minutes
         reported three seconds.
     Accumulating across visibility changes and quantising to whole seconds
     only when reporting is exact to the second: there is no 1Hz timer, so
     nothing drifts and nothing runs while the reader is elsewhere. */
  var engagedMs = 0;
  var visibleSince = (document.visibilityState === "visible") ? Date.now() : null;

  function engagedSeconds() {
    var open = (visibleSince === null) ? 0 : Date.now() - visibleSince;
    return Math.round((engagedMs + open) / 1000);
  }

  function onScroll() {
    var p = scrollPct();
    if (bar) bar.style.width = p.toFixed(1) + "%";

    if (sticky) sticky.classList.toggle("is-in", p >= stickyAfter);
    if (toTop) toTop.classList.toggle("is-in", p >= 40);

    milestones.forEach(function (m) {
      if (!hit[m] && p >= m) {
        hit[m] = true;
        track(EV.scroll, { percent: m, path: location.pathname });
      }
    });

    if (!readFired && article) {
      var end = article.getBoundingClientRect().bottom;
      if (end - window.innerHeight < 120) {
        readFired = true;
        track(EV.read, {
          path: location.pathname,
          seconds: engagedSeconds(),
        });
      }
    }
  }
  var ticking = false;
  window.addEventListener("scroll", function () {
    if (!ticking) { requestAnimationFrame(function () { onScroll(); ticking = false; }); ticking = true; }
  }, { passive: true });
  onScroll();

  /* ---- click instrumentation for images + anchors ---- */
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a");
    if (!a) return;

    var isImageClick = !!e.target.closest("img, .fig-link, .card-media, .pick-media, .offer-card-media, [data-cta$='image']");
    var affiliate = a.getAttribute("data-affiliate");
    var slot = a.getAttribute("data-cta") || "unknown";
    var outbound = a.hostname && a.hostname !== location.hostname;

    if (affiliate || (outbound && a.rel && /sponsored|nofollow/.test(a.rel))) {
      track(EV.anchor, {
        affiliate: affiliate || a.hostname,
        slot: slot,
        surface: isImageClick ? "image" : "text",
        anchor_text: (a.textContent || "").trim().slice(0, 80),
        href: a.href,
      });
    } else if (isImageClick) {
      track(EV.image, { slot: slot, href: a.href, internal: !outbound });
    }
  }, true);

  /* ---- TOC scroll-spy: keeps the sidebar feeling alive => more dwell ---- */
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".toc nav a[href^='#']"));
  if (tocLinks.length && "IntersectionObserver" in window) {
    var map = {};
    tocLinks.forEach(function (l) {
      var id = decodeURIComponent(l.getAttribute("href").slice(1));
      var el = document.getElementById(id);
      if (el) map[id] = l;
    });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          tocLinks.forEach(function (l) { l.classList.remove("is-active"); });
          var active = map[en.target.id];
          if (active) active.classList.add("is-active");
        }
      });
    }, { rootMargin: "-80px 0px -70% 0px" });
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) io.observe(el);
    });
  }

  /* ---- time on page: reported whenever the page goes away ----
     There is no single reliable "the visit ended" event. pagehide and unload
     are unreliable on mobile, and visibilitychange -> hidden can fire several
     times in one visit, so this reports on each of them and sends both shapes
     of the number:
       seconds       -- cumulative engaged seconds, so take the MAX per page
       seconds_delta -- only what has not been reported yet, so SUM is right
     Pick one in GA4 and stay with it; mixing the two double-counts. When a
     visit ends the ordinary way, with a single hide, the two are identical. */
  var reportedSec = 0;

  function logExit() {
    var total = engagedSeconds();
    var delta = total - reportedSec;
    /* Report nothing when there is nothing to report. A page opened in a
       background tab -- middle-clicked, "open in new tab", or simply loaded
       while the reader was on another tab -- fires visibilitychange at once,
       and this used to emit time_on_page with seconds 0 and max_scroll 0
       before anybody had looked at the page. Those zeros are not reading
       time, they are the absence of it, and averaged into GA4 they drag
       every dwell figure down. Holding out for a whole second of visible
       time also means the first record carries a real max_scroll rather
       than 0. A second hide with no reading in between is likewise silent. */
    if (delta <= 0) return;
    reportedSec = total;
    track("time_on_page", {
      path: location.pathname,
      seconds: total,
      seconds_delta: delta,
      max_scroll: Math.round(scrollPct()),
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") {
      if (visibleSince === null) visibleSince = Date.now();
      return;
    }
    // Bank the stretch just ended BEFORE reporting, so the figure includes it.
    if (visibleSince !== null) {
      engagedMs += Date.now() - visibleSince;
      visibleSince = null;
    }
    logExit();
  });
  window.addEventListener("pagehide", logExit);
})();
