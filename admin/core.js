/* HP管理画面：サイトのHTMLを書き換える処理（画面や GitHub には依存しない）。
   ファイル全体は作り直さず、対象の部分だけを差し替える。 */
(() => {
  "use strict";

  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const unesc = (s) =>
    String(s)
      .replace(/<br\s*\/?>\r?\n?/g, "\n")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&");
  const pick = (s, re) => {
    const m = re.exec(s);
    return m ? unesc(m[1].trim()) : "";
  };
  /* 置換先が必ず1か所あることを保証する（見つからないまま公開しない） */
  const swap = (s, re, fn) => {
    if (!re.test(s)) throw new Error("ページの構成が想定と違うため、書き換えできません。");
    return s.replace(re, fn);
  };

  /* ---------- 物件 ---------- */
  const CARD_RE = /<article class="property-card[^>]*>[\s\S]*?<\/article>/g;
  const cardRe = (id) =>
    new RegExp('[ \\t]*<article class="property-card[^>]*id="property-' + id + '"[^>]*>[\\s\\S]*?</article>[ \\t]*\\r?\\n(?:[ \\t]*\\r?\\n)?');

  const formatPrice = (man) => {
    const oku = Math.floor(man / 10000);
    const rest = man % 10000;
    return {
      num: (oku ? oku.toLocaleString("en-US") + "億" : "") + (rest || !oku ? rest.toLocaleString("en-US") : ""),
      unit: rest || !oku ? "万円" : "円",
    };
  };
  const parsePrice = (text) => {
    const m = /(?:([\d,]+)億)?([\d,]*)/.exec(text);
    return Number((m[1] || "0").replace(/,/g, "")) * 10000 + Number((m[2] || "0").replace(/,/g, ""));
  };
  const priceHtml = (p) => {
    const f = formatPrice(p.price);
    return f.num + "<small>" + f.unit + (p.taxIncluded ? "（税込）" : "") + "</small>";
  };

  const areaFromAddress = (address) => {
    const rest = address.trim().replace(/^(北海道|東京都|京都府|大阪府|.{2,3}県)/, "");
    const m = /^福岡市(.+?区)/.exec(rest) || /^(.+?市)/.exec(rest) || /^(.+?郡.+?[町村])/.exec(rest) || /^(.+?区)/.exec(rest);
    return m ? m[1] : "";
  };

  const META = [
    ["所在地", "address"],
    ["構造", "structure"],
    ["築年月", "built"],
    ["総戸数", "units"],
  ];

  const listProperties = (bukkenHtml) =>
    (bukkenHtml.match(CARD_RE) || []).map((block) => {
      const meta = {};
      META.forEach(([label, key]) => {
        meta[key] = pick(block, new RegExp("<span>" + label + "：<strong>([\\s\\S]*?)</strong>"));
      });
      const priceBlock = pick(block, /class="property-price">([\s\S]*?)<\/div>/);
      return {
        id: pick(block, /id="property-([^"]+)"/),
        area: pick(block, /data-area="([^"]*)"/),
        published: pick(block, /data-published="([^"]*)"/),
        image: pick(block, /src="\.\.\/assets\/img\/([^"]+)"/),
        width: Number(pick(block, /width="(\d+)"/)),
        height: Number(pick(block, /height="(\d+)"/)),
        name: pick(block, /class="property-name">([\s\S]*?)<\/p>/),
        status: pick(block, /class="property-status[^"]*">([\s\S]*?)<\/span>/),
        yield: pick(block, /class="property-yield-inline">[\s\S]*?<strong>([\d.]+)%<\/strong>/),
        price: parsePrice(priceBlock),
        taxIncluded: priceBlock.includes("税込"),
        ...meta,
      };
    });

  const newCard = (p) =>
    [
      `        <article class="property-card reveal" data-area="${esc(p.area)}" id="property-${p.id}" data-published="${p.published}">`,
      `          <div class="property-photo">`,
      `            <img`,
      `              src="../assets/img/${p.image}"`,
      `              alt="${esc(p.name)}"`,
      `              width="${p.width}"`,
      `              height="${p.height}"`,
      `              loading="lazy"`,
      `            />`,
      `          </div>`,
      `          <div class="property-body">`,
      `            <div class="property-badges">`,
      `              <span class="property-status">${esc(p.status)}</span>`,
      `            </div>`,
      `            <p class="property-name">${esc(p.name)}</p>`,
      `            <p class="property-yield-inline">満室想定利回り <strong>${p.yield}%</strong></p>`,
      `            <div class="property-price">${priceHtml(p)}</div>`,
      `            <div class="property-meta">`,
      ...META.map(([label, key]) => `              <span>${label}：<strong>${esc(p[key])}</strong></span>`),
      `            </div>`,
      `            <a href="contact.html?type=sale&amp;property=${p.id}#contact-form" class="btn btn-gold btn-sm btn-block property-cta">詳細資料を問い合わせる</a>`,
      `            <p class="property-note">物件名・詳細所在地はお問い合わせ後にご案内します。</p>`,
      `            <p class="property-disclaimer">記載内容および稼働状況は掲載時点の情報です。現況と異なる場合は現況を優先しますので、最新状況はお問い合わせください。満室想定年間賃料および利回りは、将来の賃料収入を保証するものではありません。</p>`,
      `          </div>`,
      `        </article>`,
      "",
      "",
    ].join("\n");

  /* 絞り込みボタンと件数を、掲載中のカードに合わせる */
  const syncToolbar = (html) => {
    const cards = listProperties(html);
    const areas = [...new Set(cards.map((c) => c.area))];
    const toolbarRe = /(<div class="bukken-toolbar[^>]*>)([\s\S]*?)(\r?\n[ \t]*<\/div>)/;
    html = swap(html, toolbarRe, (_, open, inner, close) => {
      const current = [...inner.matchAll(/<button[^>]*data-area="([^"]*)"/g)].map((m) => unesc(m[1])).filter((a) => a !== "all");
      const next = current.filter((a) => areas.includes(a)).concat(areas.filter((a) => !current.includes(a)));
      const nl = close.startsWith("\r\n") ? "\r\n" : "\n";
      const buttons = ['<button class="is-active" data-area="all">すべて</button>']
        .concat(next.map((a) => `<button data-area="${esc(a)}">${esc(a)}</button>`))
        .map((b) => nl + "        " + b)
        .join("");
      return open + buttons + close;
    });
    return swap(html, /(class="bukken-count[^"]*"><strong>)\d+(<\/strong>)/, (_, a, b) => a + cards.length + b);
  };

  const addProperty = (html, p) => {
    const at = html.search(/[ \t]*<article class="property-card/);
    if (at < 0) {
      html = swap(html, /(<div class="bukken-grid">[ \t]*\r?\n)/, (m) => m + newCard(p));
    } else {
      html = html.slice(0, at) + newCard(p) + html.slice(at);
    }
    return syncToolbar(html);
  };

  const updateProperty = (html, p) => {
    const old = listProperties(html).find((c) => c.id === p.id);
    if (!old) throw new Error("この物件は、すでに削除されています。再読み込みしてください。");
    html = swap(html, cardRe(p.id), (block) => {
      block = swap(block, /data-area="[^"]*"/, () => `data-area="${esc(p.area)}"`);
      block = swap(block, /data-published="[^"]*"/, () => `data-published="${p.published}"`);
      if (p.image !== old.image) {
        block = swap(block, /src="\.\.\/assets\/img\/[^"]+"/, () => `src="../assets/img/${p.image}"`);
        block = swap(block, /width="\d+"/, () => `width="${p.width}"`);
        block = swap(block, /height="\d+"/, () => `height="${p.height}"`);
      }
      if (p.image !== old.image || p.name !== old.name) {
        block = swap(block, /alt="[^"]*"/, () => `alt="${esc(p.name)}"`);
      }
      block = swap(block, /(class="property-name">)[\s\S]*?(<\/p>)/, (_, a, b) => a + esc(p.name) + b);
      block = swap(block, /(class="property-status[^"]*">)[\s\S]*?(<\/span>)/, (_, a, b) => a + esc(p.status) + b);
      block = swap(block, /(class="property-yield-inline">[\s\S]*?<strong>)[\d.]+(%<\/strong>)/, (_, a, b) => a + p.yield + b);
      block = swap(block, /(class="property-price">)[\s\S]*?(<\/div>)/, (_, a, b) => a + priceHtml(p) + b);
      META.forEach(([label, key]) => {
        block = swap(block, new RegExp("(<span>" + label + "：<strong>)[\\s\\S]*?(</strong>)"), (_, a, b) => a + esc(p[key]) + b);
      });
      return block;
    });
    return syncToolbar(html);
  };

  const removeProperty = (html, id) => {
    if (!cardRe(id).test(html)) throw new Error("この物件は、すでに削除されています。再読み込みしてください。");
    return syncToolbar(html.replace(cardRe(id), ""));
  };

  /* ---------- お知らせ ---------- */
  /* 先頭の news-list が実際の表示分（後ろにあるコメント内の見本には触れない） */
  const NEWS_LIST_RE = /(<div class="news-list reveal">)([\s\S]*?)(\r?\n[ \t]*<\/div>)/;
  const ARTICLE_MARK = "<!-- admin-article -->";

  const listNews = (newsHtml) => {
    const list = NEWS_LIST_RE.exec(newsHtml);
    if (!list) throw new Error("お知らせ一覧が見つかりません。");
    return [...list[2].matchAll(/<a class="news-item" href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
      href: unesc(m[1]),
      date: pick(m[2], /class="news-date">([\s\S]*?)<\/span>/).replace(/\./g, "-"),
      tag: pick(m[2], /class="news-tag">([\s\S]*?)<\/span>/),
      title: pick(m[2], /class="news-title">([\s\S]*?)<\/span>/),
    }));
  };

  /* 外部サイトへのリンク（取材記事など）は、そのままのアドレスで新しいタブに開く */
  const isExternal = (href) => /^https?:\/\//.test(href);

  const writeNewsList = (html, items, prefix) =>
    swap(html, NEWS_LIST_RE, (_, open, __, close) => {
      const nl = close.startsWith("\r\n") ? "\r\n" : "\n";
      const body = items
        .map((n) =>
          [
            isExternal(n.href)
              ? `        <a class="news-item" href="${esc(n.href)}" target="_blank" rel="noopener noreferrer">`
              : `        <a class="news-item" href="${prefix}${n.href}">`,
            `          <span class="news-date">${n.date.replace(/-/g, ".")}</span>`,
            `          <span class="news-tag">${esc(n.tag)}</span>`,
            `          <span class="news-title">${esc(n.title)}</span>`,
            `          <span class="news-arrow">›</span>`,
            `        </a>`,
          ].join(nl)
        )
        .join(nl);
      return open + (body ? nl + body : "") + close;
    });

  /* news.html が全件、トップページは新しい順に3件 */
  const writeNews = (files, items) => {
    const sorted = items
      .map((n, i) => [n, i])
      .sort((a, b) => b[0].date.localeCompare(a[0].date) || a[1] - b[1])
      .map(([n]) => n);
    return {
      news: writeNewsList(files.news, sorted, ""),
      index: writeNewsList(files.index, sorted.slice(0, 3), "pages/"),
    };
  };

  const articleBody = (text) =>
    text
      .trim()
      .split(/\r?\n\s*\r?\n/)
      .map((para) => "        <p>" + esc(para.trim()).replace(/\r?\n/g, "<br />\n") + "</p>")
      .join("\n");

  const readArticleBody = (html) => {
    if (!html.includes(ARTICLE_MARK)) return null;
    const inner = pick(html, /<div class="prose" data-admin-body>([\s\S]*?)\n[ \t]*<\/div>/);
    return inner.replace(/^\s*<p>/, "").replace(/<\/p>\s*<p>/g, "\n\n").replace(/<\/p>\s*$/, "");
  };

  /* お知らせ一覧ページをひな形にして、記事ページを作る（ヘッダー・フッターは同じもの） */
  const buildArticle = (template, n, body, versions) => {
    const title = esc(n.title) + "｜株式会社リアライフ";
    const desc = esc(body.replace(/\s+/g, " ").trim().slice(0, 110));
    const url = "https://realife-group.jp/pages/" + n.href;
    let html = template;
    html = swap(html, /<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`);
    [
      [/(<meta name="description" content=")[^"]*/, desc],
      [/(<link rel="canonical" href=")[^"]*/, url],
      [/(<meta property="og:type" content=")[^"]*/, "article"],
      [/(<meta property="og:title" content=")[^"]*/, title],
      [/(<meta property="og:description" content=")[^"]*/, desc],
      [/(<meta property="og:url" content=")[^"]*/, url],
      [/(<meta name="twitter:title" content=")[^"]*/, title],
      [/(<meta name="twitter:description" content=")[^"]*/, desc],
    ].forEach(([re, value]) => {
      html = swap(html, re, (_, a) => a + value);
    });
    html = html.replace(/style\.css\?v=\d+/, versions.css).replace(/main\.js\?v=\d+/, versions.js);
    const main = [
      "<main>",
      ARTICLE_MARK,
      `  <section class="page-hero">`,
      `    <div class="container">`,
      `      <nav class="breadcrumb"><a href="../index.html">ホーム</a><span class="sep">/</span><a href="news.html">お知らせ</a><span class="sep">/</span><span>${esc(n.title)}</span></nav>`,
      `      <p class="eyebrow">NEWS</p>`,
      `      <h1>${esc(n.title)}</h1>`,
      `      <p style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:18px;">`,
      `        <span class="news-date" style="color:rgba(255,255,255,0.72);">${n.date.replace(/-/g, ".")}</span>`,
      `        <span class="news-tag" style="border-color:rgba(255,255,255,0.4);color:rgba(255,255,255,0.85);">${esc(n.tag)}</span>`,
      `      </p>`,
      `    </div>`,
      `  </section>`,
      "",
      `  <section class="section-pad">`,
      `    <div class="container">`,
      `      <div class="prose" data-admin-body>`,
      articleBody(body),
      `      </div>`,
      "",
      `      <div class="news-more" style="margin-top:56px;">`,
      `        <a href="news.html" class="btn btn-outline" style="border-color:var(--navy-900);color:var(--navy-900);">お知らせ一覧に戻る</a>`,
      `      </div>`,
      `    </div>`,
      `  </section>`,
      "</main>",
    ].join("\n");
    return swap(html, /<main>[\s\S]*?<\/main>/, () => main);
  };

  window.SiteCore = {
    esc,
    formatPrice,
    areaFromAddress,
    listProperties,
    newCard,
    addProperty,
    updateProperty,
    removeProperty,
    listNews,
    isExternal,
    writeNews,
    readArticleBody,
    buildArticle,
  };
})();
