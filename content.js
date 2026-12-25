(() => {
  "use strict";

  const PROMPT_TITLE = "試合結果を表示しますか？";
  const PROMPT_SUB = "スポーツの試合結果と思われる内容を非表示にしています。";
  const LABEL_SHOW = "表示する";
  const LABEL_KEEP_HIDDEN = "隠したままにする";
  const LABEL_HIDE = "試合結果を隠す";
  const LABEL_SHOW_ALL = "すべて表示";
  const LABEL_HIDE_ALL = "すべて隠す";

  const MASKED_CLASS = "gs-spoiler-masked";
  const READY_ATTR = "data-gs-ready";
  const SCANNED_ATTR = "data-gs-scanned";

  // 検索結果以外のUI領域は対象外
  const EXCLUDED_ANCESTOR_SELECTOR = [
    "#searchform",
    "form[role='search']",
    "#top_nav",
    "#hdtb",
    "header",
    "nav",
    "footer",
    "#footer",
    "[role='navigation']",
    "[role='search']"
  ].join(",");

  // レイアウトのルート要素（これら自体は絶対に隠さない）
  const ROOT_IDS = new Set([
    "main",
    "cnt",
    "rcnt",
    "center_col",
    "search",
    "rso",
    "botstuff",
    "bres",
    "rhs",
    "taw"
  ]);

  // Google公式スポーツウィジェット（最優先で検出）
  const SPORTS_WIDGET_SELECTORS = [
    ".imso_mh__mh-wid",
    ".imso_mh__l-tm-sc",
    ".imso_mh__r-tm-sc",
    ".imso_mh__scr-sep",
    ".imso_mh__score",
    ".imso_gs__gs-cont",
    ".liveresults-sports-immersive__match-grid",
    ".liveresults-sports-immersive__match-tile",
    ".liveresults-sports-immersive__league-fullpage",
    "#sports-app",
    "[data-attrid*='kc:/sports']",
    "[data-attrid*='sports/']"
  ];

  // 個別の検索結果・カード候補
  const RESULT_BLOCK_SELECTORS = [
    ".MjjYud",
    ".ULSxyf",
    ".mnr-c",
    "g-card",
    ".xpd",
    ".g"
  ];

  // スポーツ関連キーワード（誤検知を抑えるための文脈判定）
  const SPORTS_CONTEXT_REGEX =
    /試合|スコア|速報|結果|勝利|敗戦|敗れ|引き分け|ドロー|延長|逆転|完封|サヨナラ|コールド|PK戦?|フルタイム|前半|後半|回[表裏]|第\d+セット|第\d+クォーター|決勝|準決勝|準々決勝|開幕戦?|第\d+節|\d+回戦|野球|サッカー|バスケ(?:ットボール)?|バレー(?:ボール)?|ラグビー|テニス|卓球|バドミントン|ハンドボール|フットサル|ゴルフ|ボクシング|格闘技|総合格闘技|大相撲|競馬|F1|駅伝|マラソン|プロ野球|高校野球|甲子園|Jリーグ|J[123]|NPB|MLB|NBA|NFL|NHL|W杯|ワールドカップ|五輪|オリンピック|プレミアリーグ|ラ・リーガ|ラリーガ|セリエA|ブンデスリーガ|リーグ・アン|チャンピオンズリーグ|UCL|ACL|侍ジャパン|森保ジャパン|vs\.?|VS\.?|FT\b|Final\b|Highlights?\b|Box\s*Score/i;

  // スコア表記パターン（年号 2026-12 や時刻 19:30 を除外）
  const SCORE_DASH_REGEX =
    /(?<![\d/\-–−:])(?:\d{1,3})\s*[-–−]\s*(?:\d{1,3})(?![\d/\-–−:])/;
  const SCORE_VS_KANJI_REGEX =
    /(?<![\d/\-–−:])(?:\d{1,3})\s*対\s*(?:\d{1,3})(?![\d/\-–−:])/;
  const SCORE_COLON_REGEX =
    /(?<![\d/\-–−:])(?:[0-9]|1[0-5])\s*[:：]\s*(?:[0-9]|1[0-5])(?![\d/\-–−:])/;

  // 明確な試合結果・勝敗表現（スコアが無い見出し等もカバー）
  const RESULT_PHRASE_REGEX =
    /(試合終了|フルタイム|に勝利|を破り|が勝利|に敗れ|を撃破|に快勝|に惜敗|に完勝|に完敗|逆転勝利|サヨナラ勝ち|サヨナラ負け|引き分け(?:に終わ)?|が優勝|を制し|が制す|\d+\s*[勝敗]\s*\d+\s*[敗分]|\bFT\b|\bFull\s*Time\b)/i;

  // 試合前予定・チケット等の誤検知を減らす除外ヒント
  const FUTURE_ONLY_REGEX =
    /(開始予定|キックオフ予定|チケット購入|観戦ガイド|日程・放送予定|テレビ放送予定|配信予定)/i;

  const ICON_SHIELD_EYE_OFF =
    '<svg class="gs-spoiler-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-5.94"/>' +
    '<path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19"/>' +
    '<path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>' +
    '<line x1="1" y1="1" x2="23" y2="23"/>' +
    "</svg>";

  /** @type {Array<{el: HTMLElement, card: HTMLElement, restoreBar: HTMLElement, revealed: boolean, dismissed: boolean}>} */
  const entries = [];
  const maskedSet = new WeakSet();
  let bannerEl = null;
  let bannerDismissed = false;
  let scanTimer = null;

  function detectDarkTheme() {
    if (!document.body) {
      return;
    }
    const bg = window.getComputedStyle(document.body).backgroundColor;
    const match = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    let isDark = false;
    if (match) {
      const r = Number(match[1]);
      const g = Number(match[2]);
      const b = Number(match[3]);
      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      isDark = luminance < 0.45;
    } else if (window.matchMedia) {
      isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    document.documentElement.classList.toggle("gs-dark", isDark);
  }

  function isOwnUi(node) {
    if (!(node instanceof Element)) {
      return false;
    }
    return Boolean(
      node.closest(".gs-spoiler-card, .gs-spoiler-banner, .gs-spoiler-restore-bar")
    );
  }

  function isExcluded(el) {
    if (!el || !(el instanceof HTMLElement)) {
      return true;
    }
    if (ROOT_IDS.has(el.id)) {
      return true;
    }
    if (el.matches("html, body")) {
      return true;
    }
    if (isOwnUi(el)) {
      return true;
    }
    if (el.closest(EXCLUDED_ANCESTOR_SELECTOR)) {
      return true;
    }
    return false;
  }

  function hasMaskedAncestor(el) {
    let cur = el.parentElement;
    while (cur) {
      if (maskedSet.has(cur) || cur.classList.contains(MASKED_CLASS)) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isTooLargeContainer(el) {
    if (ROOT_IDS.has(el.id)) {
      return true;
    }
    // 複数の独立した検索結果ブロックを抱える大きな親は隠さない
    if (
      el.querySelectorAll(".MjjYud").length > 1 ||
      el.querySelectorAll(".g").length > 2
    ) {
      return true;
    }
    if (el.querySelector("#rso, #search, #center_col")) {
      return true;
    }
    return false;
  }

  function findBestWidgetContainer(el) {
    const preferredChain = [
      ".liveresults-sports-immersive__match-grid",
      "#sports-app",
      ".imso_mh__mh-wid",
      "g-card",
      ".xpd",
      ".mnr-c",
      ".ULSxyf",
      ".g",
      ".MjjYud"
    ];

    let best = el;
    for (const sel of preferredChain) {
      const candidate = el.closest(sel);
      if (
        candidate &&
        candidate instanceof HTMLElement &&
        !isExcluded(candidate) &&
        !isTooLargeContainer(candidate) &&
        candidate.querySelectorAll("g-card").length <= 1
      ) {
        best = candidate;
        if (sel === ".MjjYud") {
          break;
        }
      }
    }
    return best;
  }

  function hasSportsResultText(text) {
    if (!text) {
      return false;
    }
    const normalized = text.replace(/\s+/g, " ").trim();
    if (normalized.length < 8) {
      return false;
    }
    if (!SPORTS_CONTEXT_REGEX.test(normalized)) {
      return false;
    }

    const hasScore =
      SCORE_DASH_REGEX.test(normalized) ||
      SCORE_VS_KANJI_REGEX.test(normalized) ||
      (SCORE_COLON_REGEX.test(normalized) &&
        /(試合|スコア|結果|終了|FT|Final|勝利|敗戦|敗れ|対)/i.test(normalized));

    const hasResultPhrase = RESULT_PHRASE_REGEX.test(normalized);

    if (hasScore || hasResultPhrase) {
      // スコア表記も試合終了ワードもなく「予定・チケット」だけなら除外
      if (!hasScore && FUTURE_ONLY_REGEX.test(normalized) && !/(勝利|敗れ|優勝|試合終了|FT)/.test(normalized)) {
        return false;
      }
      return true;
    }

    return false;
  }

  function markReadyDeep(root) {
    root.setAttribute(READY_ATTR, "1");
    const widgets = root.querySelectorAll(
      "#sports-app, .imso_mh__mh-wid, .liveresults-sports-immersive__match-grid, [data-attrid*='kc:/sports']"
    );
    widgets.forEach((w) => w.setAttribute(READY_ATTR, "1"));
  }

  function renderEntry(entry) {
    const { el, card, restoreBar, revealed, dismissed } = entry;

    if (revealed) {
      el.classList.remove(MASKED_CLASS);
      card.style.display = "none";
      restoreBar.style.display = "flex";
    } else {
      el.classList.add(MASKED_CLASS);
      restoreBar.style.display = "none";
      card.style.display = dismissed ? "flex" : "block";
      card.classList.toggle("is-compact", dismissed);

      if (dismissed) {
        card.innerHTML =
          '<span class="gs-spoiler-compact-text">試合結果を非表示にしています</span>' +
          `<button type="button" class="gs-spoiler-btn-inline" data-action="show">${LABEL_SHOW}</button>`;
      } else {
        card.innerHTML =
          '<div class="gs-spoiler-header">' +
          ICON_SHIELD_EYE_OFF +
          '<div class="gs-spoiler-text">' +
          `<p class="gs-spoiler-title">${PROMPT_TITLE}</p>` +
          `<p class="gs-spoiler-sub">${PROMPT_SUB}</p>` +
          "</div>" +
          "</div>" +
          '<div class="gs-spoiler-actions">' +
          `<button type="button" class="gs-spoiler-btn gs-spoiler-btn-primary" data-action="show">${LABEL_SHOW}</button>` +
          `<button type="button" class="gs-spoiler-btn gs-spoiler-btn-secondary" data-action="keep">${LABEL_KEEP_HIDDEN}</button>` +
          "</div>";
      }
    }
  }

  function updateBanner() {
    if (entries.length === 0) {
      if (bannerEl) {
        bannerEl.remove();
        bannerEl = null;
      }
      return;
    }

    const host =
      document.querySelector("#center_col") ||
      document.querySelector("#rso") ||
      document.querySelector("#main");
    if (!host) {
      return;
    }

    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.className = "gs-spoiler-banner";
      bannerEl.setAttribute("role", "region");
      bannerEl.setAttribute("aria-label", PROMPT_TITLE);

      bannerEl.addEventListener("click", (ev) => {
        const btn = ev.target instanceof Element ? ev.target.closest("button[data-action]") : null;
        if (!btn) {
          return;
        }
        const action = btn.getAttribute("data-action");
        if (action === "show-all") {
          entries.forEach((entry) => {
            entry.revealed = true;
            entry.dismissed = false;
            renderEntry(entry);
          });
          bannerDismissed = false;
        } else if (action === "hide-all") {
          entries.forEach((entry) => {
            entry.revealed = false;
            entry.dismissed = false;
            renderEntry(entry);
          });
          bannerDismissed = false;
        } else if (action === "keep-all") {
          entries.forEach((entry) => {
            if (!entry.revealed) {
              entry.dismissed = true;
              renderEntry(entry);
            }
          });
          bannerDismissed = true;
        }
        updateBanner();
      });

      host.insertBefore(bannerEl, host.firstChild);
    }

    const hiddenCount = entries.filter((e) => !e.revealed).length;

    if (hiddenCount === 0) {
      bannerEl.classList.add("is-compact");
      bannerEl.innerHTML =
        `<span class="gs-spoiler-compact-text">試合結果を表示中（${entries.length}件）</span>` +
        `<button type="button" class="gs-spoiler-btn-inline" data-action="hide-all">${LABEL_HIDE_ALL}</button>`;
    } else if (bannerDismissed) {
      bannerEl.classList.add("is-compact");
      bannerEl.innerHTML =
        `<span class="gs-spoiler-compact-text">試合結果を非表示にしています（${hiddenCount}件）</span>` +
        `<button type="button" class="gs-spoiler-btn-inline" data-action="show-all">${LABEL_SHOW_ALL}</button>`;
    } else {
      bannerEl.classList.remove("is-compact");
      bannerEl.innerHTML =
        '<div class="gs-spoiler-header">' +
        ICON_SHIELD_EYE_OFF +
        '<div class="gs-spoiler-text">' +
        `<p class="gs-spoiler-title">${PROMPT_TITLE}</p>` +
        `<p class="gs-spoiler-sub">検索結果にスポーツの試合結果が${hiddenCount}件見つかりました。</p>` +
        "</div>" +
        "</div>" +
        '<div class="gs-spoiler-actions">' +
        `<button type="button" class="gs-spoiler-btn gs-spoiler-btn-primary" data-action="show-all">${LABEL_SHOW_ALL}</button>` +
        `<button type="button" class="gs-spoiler-btn gs-spoiler-btn-secondary" data-action="keep-all">${LABEL_KEEP_HIDDEN}</button>` +
        "</div>";
    }
  }

  function maskElement(target) {
    if (!target || isExcluded(target) || isTooLargeContainer(target)) {
      return;
    }
    if (maskedSet.has(target) || hasMaskedAncestor(target)) {
      return;
    }
    if (!target.parentElement) {
      return;
    }

    maskedSet.add(target);
    markReadyDeep(target);

    const card = document.createElement("div");
    card.className = "gs-spoiler-card";
    card.setAttribute("role", "region");
    card.setAttribute("aria-label", PROMPT_TITLE);

    const restoreBar = document.createElement("div");
    restoreBar.className = "gs-spoiler-restore-bar";
    restoreBar.style.display = "none";
    restoreBar.innerHTML =
      '<span class="gs-spoiler-compact-text">試合結果を表示中</span>' +
      `<button type="button" class="gs-spoiler-btn-inline" data-action="hide">${LABEL_HIDE}</button>`;

    const entry = {
      el: target,
      card,
      restoreBar,
      revealed: false,
      dismissed: false
    };

    card.addEventListener("click", (ev) => {
      const btn = ev.target instanceof Element ? ev.target.closest("button[data-action]") : null;
      if (!btn) {
        return;
      }
      const action = btn.getAttribute("data-action");
      if (action === "show") {
        entry.revealed = true;
        entry.dismissed = false;
      } else if (action === "keep") {
        entry.revealed = false;
        entry.dismissed = true;
      }
      renderEntry(entry);
      updateBanner();
    });

    restoreBar.addEventListener("click", (ev) => {
      const btn = ev.target instanceof Element ? ev.target.closest("button[data-action='hide']") : null;
      if (!btn) {
        return;
      }
      entry.revealed = false;
      entry.dismissed = false;
      renderEntry(entry);
      updateBanner();
    });

    target.parentElement.insertBefore(card, target);
    target.parentElement.insertBefore(restoreBar, target);

    entries.push(entry);
    renderEntry(entry);
  }

  function scanResults() {
    if (!document.body) {
      return;
    }

    detectDarkTheme();

    // 1. Google公式スポーツウィジェット（スコアボックス等）を優先検出
    const widgetSelector = SPORTS_WIDGET_SELECTORS.join(",");
    const widgets = document.querySelectorAll(widgetSelector);
    widgets.forEach((widget) => {
      if (!(widget instanceof HTMLElement)) {
        return;
      }
      const container = findBestWidgetContainer(widget);
      if (isExcluded(container) || hasMaskedAncestor(container)) {
        widget.setAttribute(READY_ATTR, "1");
        return;
      }
      // ウィジェットがスコアなしでもスポーツカードであれば確認を出す
      maskElement(container);
    });

    // 2. 通常の検索結果・ニュースカードから試合結果をテキスト判定
    const searchRoot =
      document.querySelector("#rso") ||
      document.querySelector("#center_col") ||
      document.querySelector("#main") ||
      document.body;

    const blockSelector = RESULT_BLOCK_SELECTORS.join(",");
    const blocks = searchRoot.querySelectorAll(blockSelector);
    blocks.forEach((block) => {
      if (!(block instanceof HTMLElement)) {
        return;
      }
      if (block.getAttribute(SCANNED_ATTR) === "1") {
        return;
      }
      if (isExcluded(block) || isTooLargeContainer(block) || hasMaskedAncestor(block) || maskedSet.has(block)) {
        return;
      }

      // 複数のカードを含むカルーセル等の外枠はスキップし、内側カード単位で判定する
      if (block.querySelectorAll("g-card").length > 1 || block.querySelectorAll(".g").length > 1) {
        return;
      }

      // 子要素にすでにマスク済みがある親ブロックの重複判定を防ぐ
      if (block.querySelector(`.${MASKED_CLASS}`)) {
        block.setAttribute(SCANNED_ATTR, "1");
        return;
      }

      const text = block.innerText || block.textContent || "";
      if (hasSportsResultText(text)) {
        maskElement(block);
      }
      block.setAttribute(SCANNED_ATTR, "1");
    });

    // 3. 万一、誤って非表示のまま残った非スポーツウィジェットがないようにready付与
    document
      .querySelectorAll(
        "#sports-app:not([data-gs-ready='1']), .imso_mh__mh-wid:not([data-gs-ready='1']), .liveresults-sports-immersive__match-grid:not([data-gs-ready='1']), [data-attrid*='kc:/sports']:not([data-gs-ready='1'])"
      )
      .forEach((el) => el.setAttribute(READY_ATTR, "1"));

    updateBanner();
  }

  function scheduleScan() {
    if (scanTimer !== null) {
      return;
    }
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      scanResults();
    }, 120);
  }

  function startObserver() {
    if (!document.documentElement) {
      return;
    }
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type !== "childList" || m.addedNodes.length === 0) {
          continue;
        }
        if (isOwnUi(m.target)) {
          continue;
        }
        let hasExternalNode = false;
        for (const node of m.addedNodes) {
          if (node instanceof Element && !isOwnUi(node)) {
            hasExternalNode = true;
            break;
          }
        }
        if (hasExternalNode) {
          scheduleScan();
          break;
        }
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  function init() {
    scanResults();
    startObserver();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.addEventListener("load", scanResults, { once: true });
})();
