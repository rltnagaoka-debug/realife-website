/* HP管理画面：画面の操作と、GitHub への保存。
   鍵（アクセストークン）はこのブラウザにだけ置き、api.github.com 以外には送らない。 */
(() => {
  "use strict";

  const C = window.SiteCore;
  const REPO = "rltnagaoka-debug/realife-website";
  const BRANCH = "master";
  const TOKEN_KEY = "rl-admin-token";
  const PATHS = { bukken: "pages/bukken.html", index: "index.html", news: "pages/news.html" };

  const $ = (sel) => document.querySelector(sel);
  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());

  let token = "";
  let demo = false;
  let files = null; // { bukken, index, news }
  const localImages = {}; // 追加直後で、まだ公開サイトに届いていない写真

  const message = (text, isError) => {
    const box = $("#message");
    box.textContent = text;
    box.classList.toggle("is-error", !!isError);
    box.hidden = !text;
    if (text) box.scrollIntoView({ block: "nearest" });
  };

  /* ---------- GitHub ---------- */
  const api = async (path, options = {}) => {
    const res = await fetch("https://api.github.com/repos/" + REPO + path, {
      method: options.method || "GET",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + token,
        Accept: options.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    if (!res.ok) {
      const err = new Error(
        res.status === 401
          ? "鍵が正しくないか、期限が切れています。作り直してください。"
          : res.status === 403 || res.status === 404
            ? "この鍵では編集できません。招待の承認と、鍵の権限（public_repo）を確認してください。"
            : "GitHub との通信に失敗しました（" + res.status + "）。"
      );
      err.status = res.status;
      throw err;
    }
    return options.raw ? res.text() : res.json();
  };

  const readAt = (path, ref) => api("/contents/" + path + "?ref=" + ref, { raw: true });
  const headSha = async () => (await api("/git/ref/heads/" + BRANCH)).object.sha;

  const loadFiles = async (ref) => {
    const entries = await Promise.all(
      Object.entries(PATHS).map(async ([key, path]) => [key, await readAt(path, ref)])
    );
    return Object.fromEntries(entries);
  };

  const load = async () => {
    if (demo) {
      if (!files) {
        const entries = await Promise.all(
          Object.entries(PATHS).map(async ([key, path]) => {
            const res = await fetch("../" + path, { cache: "no-store" });
            if (!res.ok) throw new Error("ページを読み込めませんでした。");
            return [key, await res.text()];
          })
        );
        files = Object.fromEntries(entries);
      }
    } else {
      files = await loadFiles(await headSha());
    }
    render();
  };

  /* build(最新のファイル) が返す変更を、1回の保存にまとめて公開する。
     他の人の保存と重なった場合は、最新を読み直してやり直す。 */
  const publish = async (title, build) => {
    if (demo) {
      const changes = await build(files, async (path) => (await fetch("../" + path)).text());
      changes.forEach((c) => {
        const key = Object.keys(PATHS).find((k) => PATHS[k] === c.path);
        if (key) files[key] = c.content;
      });
      window.lastDemoChanges = changes;
      return;
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await headSha();
      const latest = await loadFiles(head);
      const changes = await build(latest, (path) => readAt(path, head));
      const tree = [];
      for (const c of changes) {
        if (c.remove) {
          tree.push({ path: c.path, mode: "100644", type: "blob", sha: null });
          continue;
        }
        const blob = await api("/git/blobs", {
          method: "POST",
          body: c.base64 ? { content: c.base64, encoding: "base64" } : { content: c.content, encoding: "utf-8" },
        });
        tree.push({ path: c.path, mode: "100644", type: "blob", sha: blob.sha });
      }
      const parent = await api("/git/commits/" + head);
      const newTree = await api("/git/trees", { method: "POST", body: { base_tree: parent.tree.sha, tree } });
      const commit = await api("/git/commits", {
        method: "POST",
        body: { message: "管理画面: " + title, tree: newTree.sha, parents: [head] },
      });
      try {
        await api("/git/refs/heads/" + BRANCH, { method: "PATCH", body: { sha: commit.sha, force: false } });
        files = await loadFiles(commit.sha);
        return;
      } catch (err) {
        if (err.status !== 422 || attempt) throw err;
      }
    }
  };

  /* ---------- 確認画面 ---------- */
  const confirmDialog = ({ title, rows = [], warnings = [], check = "", ok }) =>
    new Promise((resolve) => {
      const dialog = $("#confirm");
      $("#confirm-title").textContent = title;
      const dl = el("dl", {});
      rows.forEach(([k, v]) => dl.append(el("dt", { textContent: k }), el("dd", { textContent: v })));
      $("#confirm-body").replaceChildren(
        dl,
        ...warnings.map((w) => el("p", { className: "warn", textContent: "⚠ " + w })),
        el("p", {
          textContent: demo ? "練習モードのため、公開サイトは変わりません。" : "実行すると、公開中のホームページが変わります。",
        })
      );
      const checkbox = $("#confirm-check");
      const okButton = $("#confirm-ok");
      checkbox.checked = false;
      $("#confirm-check-label").hidden = !check;
      $("#confirm-check-label span").textContent = check;
      okButton.textContent = ok;
      okButton.disabled = !!check;
      checkbox.onchange = () => (okButton.disabled = !checkbox.checked);
      const close = (result) => {
        dialog.close();
        resolve(result);
      };
      okButton.onclick = () => close(true);
      $("#confirm-cancel").onclick = () => close(false);
      dialog.oncancel = () => resolve(false);
      dialog.showModal();
    });

  const run = async (title, build) => {
    message("保存しています…");
    document.querySelectorAll("button").forEach((b) => (b.disabled = true));
    try {
      await publish(title, build);
      closeForms();
      render();
      message(
        demo
          ? "練習モード：この画面の中だけで反映しました（公開はしていません）。"
          : "公開しました。ホームページに反映されるまで1〜2分かかります。"
      );
    } catch (err) {
      message(err.message, true);
    } finally {
      document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  };

  /* ---------- 一覧 ---------- */
  const imageUrl = (name) => localImages[name] || "../assets/img/" + name;

  const render = () => {
    const properties = C.listProperties(files.bukken).sort((a, b) => b.published.localeCompare(a.published));
    $("#property-list").replaceChildren(
      ...properties.map((p) => {
        const price = C.formatPrice(p.price);
        return el(
          "li",
          {},
          el("img", { src: imageUrl(p.image), alt: "", loading: "lazy" }),
          el(
            "div",
            { className: "info" },
            el("strong", { textContent: p.name }),
            el("span", { textContent: `${price.num}${price.unit}／利回り ${p.yield}%／${p.status}／公開日 ${p.published}` })
          ),
          el("button", { type: "button", textContent: "編集", onclick: () => openProperty(p) }),
          el("button", { type: "button", className: "danger", textContent: "削除", onclick: () => deleteProperty(p) })
        );
      })
    );
    $("#news-list").replaceChildren(
      ...C.listNews(files.news).map((n) =>
        el(
          "li",
          {},
          el("div", { className: "info" }, el("strong", { textContent: n.title }), el("span", { textContent: `${n.date}　${n.tag}` })),
          el("button", { type: "button", textContent: "編集", onclick: () => openNews(n) }),
          el("button", { type: "button", className: "danger", textContent: "削除", onclick: () => deleteNews(n) })
        )
      )
    );
  };

  const showTab = (name) => {
    document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
    $("#tab-properties").hidden = name !== "properties";
    $("#tab-news").hidden = name !== "news";
  };

  const closeForms = () => {
    $("#property-form").hidden = true;
    $("#news-form").hidden = true;
    showTab(document.querySelector("[data-tab].is-active").dataset.tab);
    $(".tabs").hidden = false;
  };

  const openForm = (form) => {
    message("");
    $("#tab-properties").hidden = true;
    $("#tab-news").hidden = true;
    $(".tabs").hidden = true;
    form.hidden = false;
    window.scrollTo(0, 0);
  };

  /* ---------- 写真（4:3に切り抜き、ぼかし。保存時に撮影情報は残らない） ---------- */
  const photo = (() => {
    const canvas = $("#photo-canvas");
    const ctx = canvas.getContext("2d");
    const zoom = $("#zoom");
    let source = null; // ぼかしを反映した元画像
    let history = [];
    let tool = "move";
    let center = { x: 0, y: 0 };
    let drag = null;

    const view = () => {
      const base = Math.min(source.width / 4, source.height / 3);
      const w = (base * 4) / zoom.value;
      const h = (base * 3) / zoom.value;
      center.x = Math.min(Math.max(center.x, w / 2), source.width - w / 2);
      center.y = Math.min(Math.max(center.y, h / 2), source.height - h / 2);
      return { x: center.x - w / 2, y: center.y - h / 2, w, h };
    };
    const draw = () => {
      if (!source) return;
      const v = view();
      ctx.drawImage(source, v.x, v.y, v.w, v.h, 0, 0, canvas.width, canvas.height);
      if (drag && tool === "blur") {
        ctx.strokeStyle = "#e11";
        ctx.lineWidth = 3;
        ctx.strokeRect(drag.start.x, drag.start.y, drag.now.x - drag.start.x, drag.now.y - drag.start.y);
      }
    };
    const point = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * canvas.width) / r.width, y: ((e.clientY - r.top) * canvas.height) / r.height };
    };

    /* 縮小してから引き伸ばすことで、読めないようにぼかす */
    const blur = (a, b) => {
      const v = view();
      const scale = v.w / canvas.width;
      const x = Math.max(0, Math.round(v.x + Math.min(a.x, b.x) * scale));
      const y = Math.max(0, Math.round(v.y + Math.min(a.y, b.y) * scale));
      const w = Math.min(source.width - x, Math.round(Math.abs(a.x - b.x) * scale));
      const h = Math.min(source.height - y, Math.round(Math.abs(a.y - b.y) * scale));
      if (w < 3 || h < 3) return;
      const sctx = source.getContext("2d");
      history.push({ x, y, data: sctx.getImageData(x, y, w, h) });
      const block = Math.max(6, Math.round(Math.max(w, h) / 10));
      const small = el("canvas", { width: Math.max(1, Math.round(w / block)), height: Math.max(1, Math.round(h / block)) });
      small.getContext("2d").drawImage(source, x, y, w, h, 0, 0, small.width, small.height);
      sctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (!source) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { start: point(e), now: point(e), center: { ...center } };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      drag.now = point(e);
      if (tool === "move") {
        const scale = view().w / canvas.width;
        center = { x: drag.center.x - (drag.now.x - drag.start.x) * scale, y: drag.center.y - (drag.now.y - drag.start.y) * scale };
      }
      draw();
    });
    canvas.addEventListener("pointerup", () => {
      if (!drag) return;
      if (tool === "blur") blur(drag.start, drag.now);
      drag = null;
      draw();
      updatePreview();
    });
    zoom.addEventListener("input", draw);
    zoom.addEventListener("change", () => updatePreview());
    document.querySelectorAll("[data-tool]").forEach((b) =>
      b.addEventListener("click", () => {
        tool = b.dataset.tool;
        document.querySelectorAll("[data-tool]").forEach((o) => o.classList.toggle("is-active", o === b));
        canvas.classList.toggle("is-blur", tool === "blur");
      })
    );
    $("#blur-undo").addEventListener("click", () => {
      const last = history.pop();
      if (!last) return;
      source.getContext("2d").putImageData(last.data, last.x, last.y);
      draw();
      updatePreview();
    });
    $("#photo-file").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
        source = el("canvas", { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
        source.getContext("2d").drawImage(img, 0, 0, source.width, source.height);
        history = [];
        zoom.value = 1;
        center = { x: source.width / 2, y: source.height / 2 };
        $("#photo-editor").hidden = false;
        draw();
        updatePreview();
      } catch {
        message("この画像は読み込めません。JPG か PNG を選んでください。", true);
      } finally {
        URL.revokeObjectURL(url);
      }
    });

    return {
      reset() {
        source = null;
        history = [];
        drag = null;
        $("#photo-file").value = "";
        $("#photo-editor").hidden = true;
      },
      /* 新しい写真がなければ null */
      export() {
        if (!source) return null;
        const v = view();
        const width = Math.max(4, Math.min(1200, Math.round(v.w / 4) * 4));
        const out = el("canvas", { width, height: (width * 3) / 4 });
        out.getContext("2d").drawImage(source, v.x, v.y, v.w, v.h, 0, 0, out.width, out.height);
        let url = out.toDataURL("image/webp", 0.85);
        let ext = "webp";
        if (!url.startsWith("data:image/webp")) {
          url = out.toDataURL("image/jpeg", 0.88);
          ext = "jpg";
        }
        return { url, ext, width: out.width, height: out.height, base64: url.split(",")[1] };
      },
    };
  })();

  /* ---------- 物件 ---------- */
  const pform = $("#property-form");
  const field = (name) => pform.elements[name];
  let editing = null;
  let autoName = true;
  let autoArea = true;

  const readProperty = () => {
    const [y, m] = field("built").value.split("-");
    const unitsText = Number(field("units").value) + "戸";
    return {
      id: editing ? editing.id : "p" + today().replace(/-/g, "") + Math.random().toString(36).slice(2, 6),
      address: field("address").value.trim(),
      name: field("name").value.trim(),
      area: field("area").value.trim(),
      price: Math.round(Number(field("price").value)),
      taxIncluded: field("taxIncluded").checked,
      yield: Number(field("yield").value || 0).toFixed(2),
      status: field("status").value.trim(),
      structure: field("structure").value.trim(),
      built: y && m ? `${y}年${Number(m)}月` : "",
      units: unitsText,
      published: field("published").value,
      image: editing ? editing.image : "",
      width: editing ? editing.width : 0,
      height: editing ? editing.height : 0,
    };
  };

  /* 画面の見本は、公開サイトと同じデザイン（style.css）で表示する */
  const updatePreview = () => {
    if (pform.hidden) return;
    const p = readProperty();
    p.price = p.price || 0;
    const shot = photo.export();
    const src = shot ? shot.url : p.image ? new URL(imageUrl(p.image), location.href).href : "";
    const card = C.newCard({ ...p, image: "x", width: 800, height: 600 })
      .replace("reveal", "")
      .replace('src="../assets/img/x"', () => `src="${src}"`)
      .replace('<div class="property-badges">', '<div class="property-badges"><span class="property-new">新着物件</span>');
    const css = new URL("../assets/css/style.css?v=8", location.href).href;
    $("#preview").srcdoc = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><body style="margin:0;padding:12px;background:#fff">${card}</body>`;
  };

  const openProperty = (p) => {
    editing = p;
    pform.reset();
    photo.reset();
    autoName = !p;
    autoArea = !p;
    $("#property-form-title").textContent = p ? "物件を編集" : "物件を追加";
    $("#current-photo").hidden = !p;
    if (p) {
      ["address", "name", "area", "price", "yield", "status", "structure", "published"].forEach((k) => (field(k).value = p[k]));
      field("taxIncluded").checked = p.taxIncluded;
      field("units").value = parseInt(p.units, 10) || "";
      const m = /(\d{4})年(\d{1,2})月/.exec(p.built);
      field("built").value = m ? `${m[1]}-${m[2].padStart(2, "0")}` : "";
      field("kind").value = p.name.includes("マンション") ? "一棟収益マンション" : "一棟収益アパート";
      $("#current-photo").src = imageUrl(p.image);
    } else {
      field("published").value = today();
      field("taxIncluded").checked = true;
    }
    openForm(pform);
    showPrice();
    updatePreview();
  };

  const showPrice = () => {
    const man = Math.round(Number(field("price").value));
    const f = man > 0 ? C.formatPrice(man) : null;
    $("#price-preview").textContent = f ? `表示：${f.num}${f.unit}` : "";
  };

  pform.addEventListener("input", (e) => {
    const name = e.target.name;
    if (name === "name") autoName = false;
    if (name === "area") autoArea = false;
    if (name === "address" || name === "kind") {
      const address = field("address").value.trim();
      const short = address.replace(/^(北海道|東京都|京都府|大阪府|.{2,3}県)/, "");
      if (autoName) field("name").value = short ? `${short} ${field("kind").value}` : "";
      if (autoArea) field("area").value = C.areaFromAddress(address);
    }
    if (name === "price") showPrice();
  });
  pform.addEventListener("change", (e) => {
    if (e.target.type !== "file" && e.target.type !== "range") updatePreview();
  });

  pform.addEventListener("submit", async (e) => {
    e.preventDefault();
    const p = readProperty();
    const shot = photo.export();
    if (!editing && !shot) return message("写真を選んでください。", true);
    if (shot) {
      p.image = `property-${p.id}-${Date.now().toString(36)}.${shot.ext}`;
      p.width = shot.width;
      p.height = shot.height;
    }
    const warnings = [];
    if (/\d+\s*(番地|番|号)|丁目\s*[\d０-９]|[\d０-９][-－−‐][\d０-９]/.test(p.address + " " + p.name)) {
      warnings.push("所在地か物件名に、番地らしい数字が入っています。番地は公開しないでください。");
    }
    const price = C.formatPrice(p.price);
    const ok = await confirmDialog({
      title: editing ? "この内容に変更しますか？" : "この物件を追加しますか？",
      rows: [
        ["物件名", p.name],
        ["所在地", p.address],
        ["価格", price.num + price.unit + (p.taxIncluded ? "（税込）" : "")],
        ["利回り", p.yield + "%（満室想定）"],
        ["稼働状況", p.status],
        ["公開日", p.published],
      ],
      warnings,
      check: "建物名・番地を入れていない。写真のナンバー・看板はぼかした。",
      ok: "公開する",
    });
    if (!ok) return;
    if (shot) localImages[p.image] = shot.url;
    const isEdit = !!editing;
    await run((isEdit ? "物件を変更 " : "物件を追加 ") + p.name, async (latest) => {
      const changes = [
        { path: PATHS.bukken, content: isEdit ? C.updateProperty(latest.bukken, p) : C.addProperty(latest.bukken, p) },
      ];
      if (shot) changes.push({ path: "assets/img/" + p.image, base64: shot.base64 });
      return changes;
    });
  });

  const deleteProperty = async (p) => {
    const ok = await confirmDialog({
      title: "この物件を削除しますか？",
      rows: [["物件名", p.name]],
      check: "削除する物件に間違いがない。",
      ok: "削除して公開",
    });
    if (!ok) return;
    await run("物件を削除 " + p.name, async (latest) => [
      { path: PATHS.bukken, content: C.removeProperty(latest.bukken, p.id) },
    ]);
  };

  /* ---------- お知らせ ---------- */
  const nform = $("#news-form");
  let editingNews = null;
  let hasBody = true;

  const openNews = async (n) => {
    editingNews = n;
    nform.reset();
    let body = "";
    if (n) {
      try {
        if (C.isExternal(n.href)) throw new Error("external");
        const path = "pages/" + n.href;
        const html = demo ? await (await fetch("../" + path)).text() : await readAt(path, BRANCH);
        body = C.readArticleBody(html);
      } catch {
        body = null;
      }
    }
    hasBody = body !== null;
    $("#news-form-title").textContent = n ? "お知らせを編集" : "お知らせを追加";
    nform.elements.url.value = n && C.isExternal(n.href) ? n.href : "";
    nform.elements.date.value = n ? n.date : today();
    if (n) {
      nform.elements.tag.value = n.tag;
      nform.elements.title.value = n.title;
    }
    nform.elements.body.value = body || "";
    syncNewsBody();
    $("#news-body-note").hidden = hasBody || !!nform.elements.url.value;
    openForm(nform);
  };

  /* 外部サイトのURLを入れたら、本文は不要 */
  const syncNewsBody = () => {
    const needsBody = hasBody && !nform.elements.url.value.trim();
    nform.elements.body.required = needsBody;
    $("#news-body-label").hidden = !hasBody || !needsBody;
  };
  nform.elements.url.addEventListener("input", () => {
    syncNewsBody();
    $("#news-body-note").hidden = true;
  });

  /* 記事ページの CSS・JS の版は、物件一覧ページに合わせる */
  const versions = (bukken) => ({
    css: (/style\.css\?v=\d+/.exec(bukken) || ["style.css"])[0],
    js: (/main\.js\?v=\d+/.exec(bukken) || ["main.js"])[0],
  });

  nform.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = nform.elements.url.value.trim();
    const item = {
      href: url || (editingNews && !C.isExternal(editingNews.href) ? editingNews.href : "news-" + today().replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6) + ".html"),
      date: nform.elements.date.value,
      tag: nform.elements.tag.value,
      title: nform.elements.title.value.trim(),
    };
    const body = nform.elements.body.value;
    const ok = await confirmDialog({
      title: editingNews ? "この内容に変更しますか？" : "このお知らせを公開しますか？",
      rows: [
        ["日付", item.date],
        ["種類", item.tag],
        ["タイトル", item.title],
        ...(url ? [["リンク先", url]] : []),
      ],
      ok: "公開する",
    });
    if (!ok) return;
    const isEdit = !!editingNews;
    await run((isEdit ? "お知らせを変更 " : "お知らせを追加 ") + item.title, async (latest) => {
      const items = C.listNews(latest.news);
      const at = items.findIndex((n) => n.href === item.href);
      if (isEdit && at < 0) throw new Error("このお知らせは、すでに削除されています。再読み込みしてください。");
      if (at < 0) items.unshift(item);
      else items[at] = item;
      const lists = C.writeNews(latest, items);
      const changes = [
        { path: PATHS.news, content: lists.news },
        { path: PATHS.index, content: lists.index },
      ];
      if (hasBody && !url) {
        changes.push({ path: "pages/" + item.href, content: C.buildArticle(latest.news, item, body, versions(latest.bukken)) });
      }
      return changes;
    });
  });

  const deleteNews = async (n) => {
    const ok = await confirmDialog({
      title: "このお知らせを削除しますか？",
      rows: [["タイトル", n.title]],
      check: "削除するお知らせに間違いがない。",
      ok: "削除して公開",
    });
    if (!ok) return;
    await run("お知らせを削除 " + n.title, async (latest, read) => {
      const lists = C.writeNews(latest, C.listNews(latest.news).filter((i) => i.href !== n.href));
      const changes = [
        { path: PATHS.news, content: lists.news },
        { path: PATHS.index, content: lists.index },
      ];
      /* この画面で作った記事ページは、一緒に削除する */
      const path = "pages/" + n.href;
      let article = "";
      try {
        if (C.isExternal(n.href)) throw new Error("external");
        article = await read(path);
      } catch {
        article = "";
      }
      if (C.readArticleBody(article) !== null) changes.push({ path, remove: true });
      return changes;
    });
  };

  /* ---------- 起動 ---------- */
  const start = async () => {
    message("読み込んでいます…");
    await load();
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#logout").hidden = false;
    $("#mode-label").textContent = demo ? "練習モード（公開されません）" : "本番（保存すると公開されます）";
    message("");
  };

  const signIn = async (value, remember) => {
    token = value;
    try {
      const repo = await api("");
      if (!repo.permissions || !repo.permissions.push) throw new Error("このアカウントには編集の権限がありません。招待を確認してください。");
      await start();
      try {
        if (remember) localStorage.setItem(TOKEN_KEY, value);
      } catch {
        /* 記憶できないブラウザでは、毎回貼り付ける */
      }
    } catch (err) {
      token = "";
      message(err.message, true);
    }
  };

  $("#login-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const value = $("#token").value.trim();
    $("#token").value = "";
    if (value) signIn(value, $("#remember").checked);
  });
  $("#demo").addEventListener("click", () => {
    demo = true;
    start().catch((err) => message(err.message, true));
  });
  $("#logout").addEventListener("click", () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* 保存していない */
    }
    location.reload();
  });
  $("#reload").addEventListener("click", () => {
    message("読み込んでいます…");
    load().then(() => message("最新の状態です。"), (err) => message(err.message, true));
  });
  document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  document.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", closeForms));
  $("#add-property").addEventListener("click", () => openProperty(null));
  $("#add-news").addEventListener("click", () => openNews(null));

  let saved = "";
  try {
    saved = localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    saved = "";
  }
  if (saved) signIn(saved, true);
})();
