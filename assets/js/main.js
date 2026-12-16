(() => {
  "use strict";

  /* Header: scrolled state */
  const header = document.querySelector(".site-header");
  const onScroll = () => {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 40);
  };
  document.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Mobile nav toggle */
  const navToggle = document.querySelector(".nav-toggle");
  const mobileNav = document.querySelector(".mobile-nav");
  if (navToggle && mobileNav) {
    const closeNav = () => {
      navToggle.classList.remove("is-active");
      navToggle.setAttribute("aria-label", "メニューを開く");
      navToggle.setAttribute("aria-expanded", "false");
      mobileNav.classList.remove("is-open");
      header && header.classList.remove("is-open");
      document.body.style.overflow = "";
    };
    navToggle.addEventListener("click", () => {
      const willOpen = !mobileNav.classList.contains("is-open");
      navToggle.classList.toggle("is-active", willOpen);
      navToggle.setAttribute("aria-label", willOpen ? "メニューを閉じる" : "メニューを開く");
      navToggle.setAttribute("aria-expanded", willOpen ? "true" : "false");
      mobileNav.classList.toggle("is-open", willOpen);
      header && header.classList.toggle("is-open", willOpen);
      document.body.style.overflow = willOpen ? "hidden" : "";
    });
    mobileNav.querySelectorAll("a").forEach((a) => a.addEventListener("click", closeNav));
  }

  /* Contact form: preselect inquiry type from ?type= query param */
  const contactTypeMap = {
    management: "type-management",
    sale: "type-sale",
    recruit: "type-recruit",
    tenant: "type-tenant",
  };
  const contactTypeParam = new URLSearchParams(location.search).get("type");
  if (contactTypeParam && contactTypeMap[contactTypeParam]) {
    const radio = document.getElementById(contactTypeMap[contactTypeParam]);
    if (radio) radio.checked = true;
  }

  /* Contact form: note which listing an inquiry came from via ?property=,
     using only the public display name (never the internal building name
     or exact address) so the message body still exposes nothing more than
     what's already shown on the listing card. */
  const contactPropertyMap = {
    "fukuoka-iikura": "【お問い合わせ物件】福岡市早良区飯倉5丁目 一棟収益マンション",
    "kurume-nishimachi": "【お問い合わせ物件】久留米市西町 一棟収益アパート",
    "kasuga-yayoi": "春日市弥生5丁目の一棟収益アパートについて",
    "fukuoka-wajirohigashi": "福岡市東区和白東5丁目の一棟収益アパートについて",
    "fukuoka-odo": "福岡市西区小戸4丁目の一棟収益アパートについて",
    "munakata-ishimaru": "宗像市石丸2丁目の一棟収益アパートについて",
    "kitakyushu-kasuga": "北九州市門司区春日町の一棟収益アパートについて",
    "kitakyushu-kusuhashi": "北九州市八幡西区楠橋下方2丁目の一棟収益アパートについて",
    "osaka-owada": "大阪市西淀川区大和田3丁目の一棟収益アパートについて",
    "osaka-yakino": "大阪市鶴見区焼野2丁目の一棟収益アパートについて",
    "hokkaido-sapporo": "札幌市北区北二十六条西5丁目の一棟収益マンションについて",
    "saga-kanno": "佐賀市神野西3丁目の一棟収益アパート3棟について",
    "fukuoka-hakozaki": "福岡市東区箱崎ふ頭3丁目の一棟収益マンションについて",
    "munakata-hinosato": "宗像市日の里7丁目の収益アパート2棟について",
    "munakata-hirai": "宗像市平井2丁目の一棟収益アパートについて",
    "chikugo-mizuta": "筑後市大字水田の一棟収益アパートについて",
  };
  const contactPropertyParam = new URLSearchParams(location.search).get("property");
  const prefillProperty = (text) => {
    const messageEl = document.getElementById("contact-message");
    if (messageEl && !messageEl.value) {
      messageEl.value = text + "\n\n";
    }
  };
  /* Listings added from the admin page are not in the maps above: their public
     name is read from the listing card on bukken.html instead. */
  let listedPropertyName = "";
  if (contactPropertyParam && contactPropertyMap[contactPropertyParam]) {
    prefillProperty(contactPropertyMap[contactPropertyParam]);
  } else if (
    /^[a-z0-9-]+$/.test(contactPropertyParam || "") &&
    document.getElementById("contact-message")
  ) {
    fetch("bukken.html", { cache: "no-cache" })
      .then((res) => (res.ok ? res.text() : ""))
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const nameEl = doc.querySelector("#property-" + contactPropertyParam + " .property-name");
        if (!nameEl) return;
        listedPropertyName = nameEl.textContent.trim();
        prefillProperty(listedPropertyName.replace(" ", "の") + "について");
      })
      .catch(() => {});
  }

  /* Contact form: prefill a ready-made message for non-property inquiries
     (e.g. an event/news CTA) via ?topic=, same guarded pattern as ?property=. */
  const contactTopicMap = {
    "ooyasan-festa": "大家さんフェスタの事前面談予約を希望します。",
  };
  const contactTopicParam = new URLSearchParams(location.search).get("topic");
  if (contactTopicParam && contactTopicMap[contactTopicParam]) {
    const messageEl = document.getElementById("contact-message");
    if (messageEl && !messageEl.value) {
      messageEl.value = contactTopicMap[contactTopicParam];
    }
  }

  /* Contact form: submit via Web3Forms. GitHub Pages serves static files
     only, so a third-party relay handles the actual email delivery — the
     destination inbox is configured on the Web3Forms account itself, never
     written here. Only the account's own access key lives in this file. */
  const WEB3FORMS_ACCESS_KEY = "0b78429e-818a-4edd-8200-29b1d0100537";
  const contactForm = document.querySelector(".contact-form");
  if (contactForm) {
    const submitBtn = contactForm.querySelector('button[type="submit"]');
    const errorBox = document.getElementById("contact-form-error");
    const successBox = document.getElementById("contact-form-success");

    /* Clean display names for the "対象物件" line in the notification email —
       kept separate from contactPropertyMap above, whose values are the
       full sentences pre-filled into the editable message textarea. */
    const contactPropertyNames = {
      "fukuoka-iikura": "福岡市早良区飯倉5丁目 一棟収益マンション",
      "kurume-nishimachi": "久留米市西町 一棟収益アパート",
      "kasuga-yayoi": "春日市弥生5丁目 一棟収益アパート",
      "fukuoka-wajirohigashi": "福岡市東区和白東5丁目 一棟収益アパート",
      "fukuoka-odo": "福岡市西区小戸4丁目 一棟収益アパート",
      "munakata-ishimaru": "宗像市石丸2丁目 一棟収益アパート",
      "kitakyushu-kasuga": "北九州市門司区春日町 一棟収益アパート",
      "kitakyushu-kusuhashi": "北九州市八幡西区楠橋下方2丁目 一棟収益アパート",
      "osaka-owada": "大阪市西淀川区大和田3丁目 一棟収益アパート",
      "osaka-yakino": "大阪市鶴見区焼野2丁目 一棟収益アパート",
      "hokkaido-sapporo": "札幌市北区北二十六条西5丁目 一棟収益マンション",
      "saga-kanno": "佐賀市神野西3丁目 一棟収益アパート3棟",
      "fukuoka-hakozaki": "福岡市東区箱崎ふ頭3丁目 一棟収益マンション",
      "munakata-hinosato": "宗像市日の里7丁目 収益アパート2棟",
      "munakata-hirai": "宗像市平井2丁目 一棟収益アパート",
      "chikugo-mizuta": "筑後市大字水田 一棟収益アパート",
    };
    let isSubmitting = false;
    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (isSubmitting) return;

      // Honeypot: real visitors never see or fill this field, so a checked
      // box means an automated submission — drop it without any feedback.
      const honeypot = contactForm.elements["botcheck"];
      if (honeypot && honeypot.checked) return;

      const val = (id) => (document.getElementById(id) || {}).value?.trim() || "";
      const typeInput = contactForm.querySelector('input[name="type"]:checked');
      const sentAt = new Date().toLocaleString("ja-JP", {
        timeZone: "Asia/Tokyo",
        dateStyle: "medium",
        timeStyle: "short",
      });

      const lastName = val("contact-last-name");
      const firstName = val("contact-first-name");
      const email = val("contact-email");

      const lines = [
        `姓：${lastName}（${val("contact-last-name-kana")}）`,
        `名：${firstName}（${val("contact-first-name-kana")}）`,
        `メールアドレス：${email}`,
        `電話番号：${val("contact-tel")}`,
        `住所：${val("contact-address") || "（未入力）"}`,
        `お問い合わせ種別：${typeInput ? typeInput.value : "（未選択）"}`,
      ];
      const contactPropertyName =
        (contactPropertyParam && contactPropertyNames[contactPropertyParam]) || listedPropertyName;
      if (contactPropertyName) lines.push(`対象物件：${contactPropertyName}`);
      lines.push(`相談しようと思った一番の理由：${val("contact-reason")}`);
      lines.push("", "お問い合わせ内容：", val("contact-message"), "", `送信日時：${sentAt}`);

      const payload = {
        access_key: WEB3FORMS_ACCESS_KEY,
        subject: `【HPお問い合わせ】${typeInput ? typeInput.value : "お問い合わせ"}`,
        from_name: `${lastName} ${firstName}`,
        email,
        replyto: email,
        message: lines.join("\n"),
      };

      isSubmitting = true;
      if (errorBox) errorBox.hidden = true;
      const originalLabel = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "送信中…";
      }

      try {
        const res = await fetch("https://api.web3forms.com/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.success) throw new Error("submit failed");

        contactForm.hidden = true;
        if (successBox) {
          successBox.hidden = false;
          successBox.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      } catch (err) {
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = originalLabel;
        }
        if (errorBox) {
          errorBox.hidden = false;
          errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    });
  }

  /* Contact form: single deliberate jump to the real form, once the page
     layout has actually settled — the hash was already stripped inline in
     <head> so the browser's own anchor jump never fires and fights with
     this one. Web font swaps can keep reflowing the page slightly even
     after "load" and after document.fonts.ready resolves, so instead of
     scrolling on a fixed signal, poll layout height until it stops
     changing across a few animation frames, then scroll exactly once. */
  if (window.__scrollToContactForm) {
    // #contact-form carries the sitewide .reveal fade-in (translateY until
    // it intersects the viewport). That transform shifts the element's own
    // rendered position after scrollIntoView has already measured/landed on
    // it, undoing the careful offset above. Skip the entrance animation only
    // for this direct-link flow so the landing position is final immediately.
    const contactFormEl = document.getElementById("contact-form");
    if (contactFormEl) contactFormEl.classList.add("is-visible");
    const scrollToContactForm = () => {
      const target = document.getElementById("contact-form");
      if (!target) return;
      // html has scroll-behavior: smooth sitewide, and scrollIntoView's
      // behavior: "auto" means "honor the element's CSS scroll-behavior" —
      // not "instant". Force instant here so the landing position is exact.
      const root = document.documentElement;
      const prevBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      target.scrollIntoView({ behavior: "auto", block: "start" });
      root.style.scrollBehavior = prevBehavior;
    };
    const waitForStableLayout = (callback) => {
      const maxFrames = 90; // ~1.5s at 60fps safety cap
      let lastHeight = -1;
      let stableFrames = 0;
      let frame = 0;
      const check = () => {
        const height = document.documentElement.scrollHeight;
        if (height === lastHeight) {
          stableFrames++;
        } else {
          stableFrames = 0;
          lastHeight = height;
        }
        frame++;
        if (stableFrames >= 5 || frame >= maxFrames) {
          callback();
        } else {
          requestAnimationFrame(check);
        }
      };
      requestAnimationFrame(check);
    };
    const runScroll = () => {
      const afterFonts =
        document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      afterFonts.then(() => waitForStableLayout(scrollToContactForm));
    };
    if (document.readyState === "complete") {
      runScroll();
    } else {
      window.addEventListener("load", runScroll, { once: true });
    }
  }

  /* Scroll reveal */
  const revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && revealEls.length) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  /* Count-up numbers */
  const counters = document.querySelectorAll("[data-count]");
  const animateCount = (el) => {
    const target = parseFloat(el.dataset.count);
    const decimals = el.dataset.decimals ? parseInt(el.dataset.decimals, 10) : 0;
    const noGroup = el.hasAttribute("data-no-group");
    const format = (n) => {
      if (decimals) return n.toFixed(decimals);
      const rounded = Math.floor(n);
      return noGroup ? String(rounded) : rounded.toLocaleString();
    };
    const duration = 1600;
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = format(target * eased);
      if (progress < 1) requestAnimationFrame(step);
      else el.textContent = decimals ? target.toFixed(decimals) : noGroup ? String(target) : target.toLocaleString();
    };
    requestAnimationFrame(step);
  };
  if ("IntersectionObserver" in window && counters.length) {
    counters.forEach((el) => { el.textContent = "0"; });
    const ioCount = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateCount(entry.target);
            ioCount.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.4 }
    );
    counters.forEach((el) => ioCount.observe(el));
  }

  /* FAQ accordion */
  document.querySelectorAll(".faq-item").forEach((item) => {
    const q = item.querySelector(".faq-q");
    const a = item.querySelector(".faq-a");
    if (!q || !a) return;
    q.addEventListener("click", () => {
      const isOpen = item.classList.contains("is-open");
      document.querySelectorAll(".faq-item.is-open").forEach((open) => {
        if (open !== item) {
          open.classList.remove("is-open");
          open.querySelector(".faq-a").style.maxHeight = null;
        }
      });
      item.classList.toggle("is-open", !isOpen);
      a.style.maxHeight = !isOpen ? a.scrollHeight + "px" : null;
    });
  });

  /* Shared by the property listing and the top-page teaser: the "新着物件"
     rule. Dates are judged in Japan time; a property is "new" while at most
     30 days have passed since its publish date (data-published="YYYY-MM-DD"),
     and from the 31st day on only the badge is dropped. */
  const NEW_DAYS = 30;
  const dayNumber = (ymd) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN;
  };
  const todayNum = dayNumber(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  const syncNewBadge = (card, published) => {
    const badges = card.querySelector(".property-badges");
    if (!badges) return;
    const existing = badges.querySelector(".property-new");
    const isNew = !Number.isNaN(published) && todayNum - published <= NEW_DAYS;
    if (isNew && !existing) {
      const badge = document.createElement("span");
      badge.className = "property-new";
      badge.textContent = "新着物件";
      badges.insertBefore(badge, badges.firstChild);
    } else if (!isNew && existing) {
      existing.remove();
    }
  };

  /* Property listing (bukken page): newest-first order and the automatic
     "新着物件" badge, both driven by each card's data-published. Ties keep the
     existing DOM order, and since the filter below only toggles visibility,
     filtered views stay sorted. */
  const bukkenGrid = document.querySelector(".bukken-grid");
  if (bukkenGrid) {
    const items = [...bukkenGrid.querySelectorAll(":scope > .property-card")].map((el, index) => ({
      el,
      index,
      published: dayNumber(el.dataset.published),
    }));

    items.forEach(({ el, published }) => syncNewBadge(el, published));

    items
      .slice()
      .sort((a, b) => {
        const pa = Number.isNaN(a.published) ? -Infinity : a.published;
        const pb = Number.isNaN(b.published) ? -Infinity : b.published;
        return pb - pa || a.index - b.index;
      })
      .forEach(({ el }) => bukkenGrid.appendChild(el));
  }

  /* Top-page teaser: show up to 3 random properties out of those currently
     listed on pages/bukken.html (the single source of truth, so adding or
     removing a listing there is reflected here with no edit to this page).
     Cards are cloned from the list page, so price / yield / location /
     photo / contact link always match it. Sold, hidden or ended listings
     (hidden attribute, or data-status of sold / closed / ended / private)
     are skipped. The grid stays invisible (space reserved) until the cards
     are in place, so nothing swaps or jumps after the page is shown. */
  const teaserGrid = document.querySelector(".property-teaser-grid");
  if (teaserGrid && "fetch" in window && "DOMParser" in window) {
    const TEASER_COUNT = 3;
    const INACTIVE = ["sold", "closed", "ended", "private", "hidden"];
    teaserGrid.classList.add("is-loading");

    const listUrl = new URL("pages/bukken.html", window.location.href);
    const docBase = new URL(".", window.location.href).href;
    const rebase = (value) => {
      if (!value || /^(#|mailto:|tel:|javascript:)/i.test(value)) return value;
      const abs = new URL(value, listUrl).href;
      return abs.startsWith(docBase) ? abs.slice(docBase.length) : abs;
    };
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    /* "no-cache" = revalidate every time (cheap 304), so a newly added listing
       shows up on the top page right away instead of after the 10-minute cache. */
    fetch(listUrl.href, { credentials: "same-origin", cache: "no-cache" })
      .then((res) => {
        if (!res.ok) throw new Error("list unavailable");
        return res.text();
      })
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const listed = [...doc.querySelectorAll(".bukken-grid > .property-card")].filter((el) => {
          const status = (el.dataset.status || "").toLowerCase();
          return !el.hidden && !INACTIVE.includes(status) && el.querySelector(".property-cta");
        });
        if (!listed.length) throw new Error("no listings");

        const fragment = document.createDocumentFragment();
        shuffle(listed)
          .slice(0, TEASER_COUNT)
          .forEach((src) => {
            const card = src.cloneNode(true);
            const walker = document.createTreeWalker(card, NodeFilter.SHOW_COMMENT);
            const comments = [];
            while (walker.nextNode()) comments.push(walker.currentNode);
            comments.forEach((c) => c.remove());
            card.classList.remove("reveal", "is-visible");
            ["id", "data-area", "data-published", "data-status"].forEach((a) => card.removeAttribute(a));
            card.querySelectorAll("[src]").forEach((el) => el.setAttribute("src", rebase(el.getAttribute("src"))));
            card.querySelectorAll("[href]").forEach((el) => el.setAttribute("href", rebase(el.getAttribute("href"))));
            card.querySelectorAll("img").forEach((img) => img.setAttribute("loading", "lazy"));
            syncNewBadge(card, dayNumber(src.dataset.published));
            fragment.appendChild(card);
          });
        teaserGrid.appendChild(fragment);
        teaserGrid.classList.remove("is-loading");
        teaserGrid.classList.add("is-ready");
      })
      .catch(() => {
        /* Leave the grid empty; the "掲載物件一覧を見る" button below still works. */
        teaserGrid.classList.remove("is-loading");
      });
  }

  /* Property listing filter (bukken page) */
  const toolbar = document.querySelector(".bukken-toolbar");
  if (toolbar) {
    const buttons = toolbar.querySelectorAll("button");
    const cards = document.querySelectorAll(".bukken-grid [data-area]");
    const countEl = document.querySelector(".bukken-count strong");
    const emptyEl = document.querySelector(".bukken-empty");
    const applyFilter = (area) => {
      let visible = 0;
      cards.forEach((card) => {
        const match = area === "all" || card.dataset.area === area;
        card.style.display = match ? "" : "none";
        if (match) visible++;
      });
      if (countEl) countEl.textContent = visible;
      if (emptyEl) emptyEl.classList.toggle("is-visible", visible === 0);
    };
    /* The initial count always reflects the cards actually on the page. */
    if (countEl) countEl.textContent = cards.length;
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        buttons.forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        applyFilter(btn.dataset.area);
      });
    });
  }

  /* Back to top */
  const toTop = document.querySelector(".to-top");
  if (toTop) {
    document.addEventListener(
      "scroll",
      () => toTop.classList.toggle("is-visible", window.scrollY > 700),
      { passive: true }
    );
    toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }
})();
