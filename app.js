(() => {
  const PASSAGES = [
    ...(window.ENGLISH_DATA_CORE || []),
    ...(window.ENGLISH_DATA_MATCHA || [])
  ];

  const STORAGE_KEY = "eng2_study_v1";

  const PROPER_WORDS = new Set([
    "I", "I'd", "I'm", "I've", "I'll",
    "World", "War", "II", "Allied", "Monuments", "Fine", "Arts", "Archives", "MFAA",
    "Men", "Men's", "Europe", "Europe's", "Nazis", "Nazi", "Germany", "Hitler",
    "Altaussee", "Austria", "Jan", "van", "Eyck's", "Adoration", "Mystic", "Lamb",
    "Johannes", "Vermeer's", "Astronomer", "Michelangelo's", "Madonna", "Bruges",
    "Toyota", "Boeing", "Industrial", "Revolution",
    "U.S.", "Navy", "Pacific",
    "Japanese", "Japan", "Japan's", "New", "York", "London", "Paris", "Seoul",
    "TikTok", "Gen", "Z", "Z's",
    "China", "Chinese", "Tang", "Song", "Ming", "Dynasty", "AD",
    "Zen", "Buddhist", "Eisai", "Sen", "Rikyu",
    "Uji", "Kyoto", "Nishio", "Aichi", "Prefecture", "Yame", "Fukuoka",
    "L-theanine", "Camellia", "EGCG"
  ]);

  const sentenceById = new Map();
  const passageById = new Map();

  function stripOptionalParens(text, optionalParens) {
    if (!optionalParens || !optionalParens.length) return text;
    let result = text;
    for (const p of optionalParens) {
      result = result.replace(p, "");
    }
    return result.replace(/\s{2,}/g, " ").replace(/\s+([.,;:])/g, "$1").trim();
  }

  for (const p of PASSAGES) {
    passageById.set(p.id, p);
    const flat = [];
    p.sections.forEach((sec, secIdx) => {
      sec.paragraphs.forEach((para, paraIdx) => {
        para.forEach((sent, inParaIdx) => {
          const enriched = {
            ...sent,
            passageId: p.id,
            passageTitle: p.title,
            sourceTag: p.sourceTag,
            globalIdx: flat.length,
            secIdx,
            secHeading: sec.heading || null,
            paraKey: `${secIdx}_${paraIdx}`,
            isParaStart: inParaIdx === 0,
            isParaEnd: inParaIdx === para.length - 1,
            cleanBaseText: stripOptionalParens(sent.text, sent.optionalParens)
          };
          flat.push(enriched);
          sentenceById.set(enriched.id, enriched);
        });
      });
    });
    p.flat = flat;
    p.keyCount = flat.filter((s) => s.isKey).length;
  }

  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) || {} : {};
    } catch {
      return {};
    }
  }

  const persisted = loadPersisted();

  const state = {
    theme: persisted.theme || null, // null = follow OS, "light", "dark"
    scope: persisted.scope === "key" ? "key" : "all", // "all" | "key"
    stage: [1, 2, 3].includes(Number(persisted.stage)) ? Number(persisted.stage) : 1,
    wideContext: Boolean(persisted.wideContext),
    readShowKo: Boolean(persisted.readShowKo),
    masteredIds: new Set(Array.isArray(persisted.masteredIds) ? persisted.masteredIds : []),
    wrongIds: new Set(Array.isArray(persisted.wrongIds) ? persisted.wrongIds : []),

    // Active workspace session
    activeMode: null, // null (landing) | passageId | "all-random" | "wrong-review"
    viewMode: "drill", // "drill" | "read"
    deck: [],
    deckPos: 0,
    currentSentenceId: null,
    currentScrambleChips: [],
    tempStageOverride: null, // per-question temporary step-down hint
    showHintKo: false,
    showHintFirst: false,
    showHintWordCount: false,
    currentEval: null // null | { status: "correct" | "wrong" | "peek", ... }
  };

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          theme: state.theme,
          scope: state.scope,
          stage: state.stage,
          wideContext: state.wideContext,
          readShowKo: state.readShowKo,
          masteredIds: [...state.masteredIds],
          wrongIds: [...state.wrongIds]
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  // DOM Elements
  const elLanding = document.getElementById("landing-screen");
  const elWorkspace = document.getElementById("workspace-screen");
  const elMainGrid = document.getElementById("main-passage-grid");
  const elSubGrid = document.getElementById("sub-passage-grid");
  const elMainSummary = document.getElementById("main-scope-summary");
  const elSubSummary = document.getElementById("sub-scope-summary");
  const elSetupDesc = document.getElementById("setup-desc-text");
  const elBtnStartAll = document.getElementById("btn-start-all-random");
  const elBtnStartWrong = document.getElementById("btn-start-wrong");
  const elWrongBadge = document.getElementById("wrong-count-badge");
  const elBtnResetProgress = document.getElementById("btn-reset-progress");

  const elBtnBack = document.getElementById("btn-back-landing");
  const elWorkspaceTitle = document.getElementById("workspace-title");
  const elWorkspaceSubtitle = document.getElementById("workspace-subtitle");
  const elViewModeSwitch = document.getElementById("view-mode-switch");
  const elDrillToolbar = document.getElementById("drill-toolbar");
  const elDeckStatus = document.getElementById("deck-status");
  const elBtnPrev = document.getElementById("btn-prev-item");
  const elBtnReroll = document.getElementById("btn-reroll-item");

  const elDrillView = document.getElementById("drill-view");
  const elReadView = document.getElementById("read-view");
  const elProblemSource = document.getElementById("problem-source-label");
  const elKeyBadge = document.getElementById("problem-key-badge");
  const elBtnWideContext = document.getElementById("btn-toggle-wide-context");
  const elExcerptBox = document.getElementById("excerpt-box");
  const elConditionBox = document.getElementById("condition-box");

  const elAnswerForm = document.getElementById("answer-form");
  const elTextareaWrap = document.getElementById("textarea-wrap");
  const elAnswerInput = document.getElementById("answer-input");
  const elHelperReveal = document.getElementById("helper-reveal");
  const elBtnHintKo = document.getElementById("btn-hint-ko");
  const elBtnHintFirst = document.getElementById("btn-hint-first");
  const elBtnClearAnswer = document.getElementById("btn-clear-answer");
  const elSubmitActions = document.getElementById("submit-actions");
  const elPostGradeActions = document.getElementById("post-grade-actions");
  const elBtnReveal = document.getElementById("btn-reveal-answer");
  const elBtnRetrySame = document.getElementById("btn-retry-same");
  const elBtnNext = document.getElementById("btn-next-problem");
  const elFeedbackBox = document.getElementById("feedback-box");

  const elBtnReadKo = document.getElementById("btn-read-ko");
  const elReadContent = document.getElementById("read-content");

  const elLandingTheme = document.getElementById("landing-theme-toggle");
  const elWorkspaceTheme = document.getElementById("theme-toggle");
  const elMetaThemeColor = document.getElementById("meta-theme-color");

  // Theme
  function isDarkActive() {
    if (state.theme === "dark") return true;
    if (state.theme === "light") return false;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function applyTheme() {
    const dark = isDarkActive();
    if (state.theme === "dark" || state.theme === "light") {
      document.documentElement.setAttribute("data-theme", state.theme);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const label = dark ? "밝은 화면" : "어두운 화면";
    elLandingTheme.textContent = label;
    elWorkspaceTheme.textContent = label;
    if (elMetaThemeColor) {
      elMetaThemeColor.setAttribute("content", dark ? "#141412" : "#f6f5f1");
    }
  }

  function toggleTheme() {
    state.theme = isDarkActive() ? "light" : "dark";
    persist();
    applyTheme();
  }

  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (!state.theme) applyTheme();
    });
  }

  // Utilities
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function normalizeTextChars(str) {
    return String(str || "")
      .replace(/[’‘`]/g, "'")
      .replace(/[“”]/g, "\"")
      .replace(/é/g, "e")
      .replace(/É/g, "E")
      .replace(/[—–]/g, " ");
  }

  function cleanWordToken(rawToken) {
    const trimmed = rawToken.trim();
    if (!trimmed) return "";
    if (/^U\.S\.?$/i.test(trimmed.replace(/^["'(]+|[,!?;:)"']+$/g, ""))) {
      return "U.S.";
    }
    return trimmed
      .replace(/^["'([{\s]+/, "")
      .replace(/[.,"'?!:;)\]}\s]+$/, "");
  }

  function tokenizeWords(text, expandHyphens = false) {
    let base = normalizeTextChars(text);
    if (expandHyphens) {
      base = base.replace(/-/g, " ");
    }
    const parts = base.split(/\s+/);
    const out = [];
    for (const part of parts) {
      const cleaned = cleanWordToken(part);
      if (!cleaned) continue;
      out.push({
        raw: cleaned,
        norm: cleaned.toLowerCase().replace(/\.$/, "")
      });
    }
    return out;
  }

  function isProperWord(word) {
    if (PROPER_WORDS.has(word)) return true;
    const stripped = word.replace(/'s$/i, "");
    if (PROPER_WORDS.has(stripped)) return true;
    if (/^[A-Z]{2,}$/.test(stripped)) return true;
    return false;
  }

  function buildScrambleChips(sentence) {
    const tokens = tokenizeWords(sentence.cleanBaseText, false);
    return shuffle(
      tokens.map((tok, idx) => {
        let display = tok.raw;
        if (idx === 0 && !isProperWord(display)) {
          display = display.charAt(0).toLowerCase() + display.slice(1);
        }
        return {
          chipId: `${sentence.id}_c${idx}`,
          display,
          norm: tok.norm
        };
      })
    );
  }

  // Sync segmented buttons across Landing and Workspace
  function syncSegmentedControls() {
    document.querySelectorAll('[data-role="scope-switch"] .seg-btn').forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.scope === state.scope);
    });
    document.querySelectorAll('[data-role="stage-switch"] .seg-btn').forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.stage) === state.stage);
    });

    const scopeText =
      state.scope === "key"
        ? "프린트에 손필기·표시된 주요 문법 및 서술형 핵심 문장만 추려서 출제합니다."
        : "선택한 본문의 전체 문장 중 무작위 구간을 발췌하여 한 문장씩 출제합니다.";
    const stageMap = {
      1: "1단계: 문장의 단어들이 무작위로 섞여 제시됩니다 (클릭 조합·직접 타이핑 모두 지원).",
      2: "2단계: 핵심 제시어 몇 개와 원문 단어 수만 제공됩니다.",
      3: "3단계: 제시어 없이 앞뒤 문맥만 보고 빈칸 문장을 완성합니다."
    };
    elSetupDesc.textContent = `${scopeText} ${stageMap[state.stage]}`;
  }

  // Landing Render
  function getPoolForPassage(p, scope = state.scope) {
    return scope === "key" ? p.flat.filter((s) => s.isKey) : p.flat;
  }

  function renderLanding() {
    syncSegmentedControls();

    const mainPassages = PASSAGES.filter((p) => p.category === "main");
    const subPassages = PASSAGES.filter((p) => p.category === "sub");

    const mainTotal = mainPassages.reduce((acc, p) => acc + getPoolForPassage(p).length, 0);
    const subTotal = subPassages.reduce((acc, p) => acc + getPoolForPassage(p).length, 0);

    elMainSummary.textContent =
      state.scope === "key" ? `필기·핵심 ${mainTotal}문장` : `전체 ${mainTotal}문장`;
    elSubSummary.textContent =
      state.scope === "key" ? `필기·핵심 ${subTotal}문장` : `전체 ${subTotal}문장`;

    // Wrong review button
    const validWrongs = [...state.wrongIds].filter((id) => sentenceById.has(id));
    if (validWrongs.length > 0) {
      elBtnStartWrong.hidden = false;
      elWrongBadge.textContent = String(validWrongs.length);
    } else {
      elBtnStartWrong.hidden = true;
    }

    const buildCardHtml = (p, shortcutNum) => {
      const pool = getPoolForPassage(p);
      const doneCount = pool.filter((s) => state.masteredIds.has(s.id)).length;
      const countLabel =
        state.scope === "key"
          ? `핵심 ${pool.length}문장 (전체 ${p.flat.length})`
          : `총 ${pool.length}문장 · 핵심 ${p.keyCount}`;
      const progressClass = doneCount === pool.length && pool.length > 0 ? "card-progress-done" : "";
      const progressLabel =
        doneCount > 0 ? `완료 ${doneCount} / ${pool.length}` : `미학습 · ${pool.length}문장`;

      return `
        <button type="button" class="passage-card" data-open-passage="${escapeHtml(p.id)}">
          <div>
            <div class="card-top">
              <div class="card-num-group">
                <span class="card-num">${escapeHtml(p.numLabel)}</span>
                <span class="card-tag">${escapeHtml(p.sourceTag)}</span>
              </div>
              <span class="card-count">단축키 ${shortcutNum}</span>
            </div>
            <div class="card-body" style="margin-top: 0.65rem;">
              <h3 class="card-title">${escapeHtml(p.title)}</h3>
              <p class="card-sub">${escapeHtml(p.subtitle)}</p>
            </div>
          </div>
          <div class="card-foot">
            <span>${escapeHtml(countLabel)}</span>
            <span class="${progressClass}">${escapeHtml(progressLabel)}</span>
          </div>
        </button>
      `;
    };

    elMainGrid.innerHTML = mainPassages.map((p, idx) => buildCardHtml(p, idx + 1)).join("");
    elSubGrid.innerHTML = subPassages.map((p, idx) => buildCardHtml(p, mainPassages.length + idx + 1)).join("");
  }

  // Deck Construction
  function getEligibleSentences(mode, scope) {
    if (mode === "wrong-review") {
      const list = [...state.wrongIds].map((id) => sentenceById.get(id)).filter(Boolean);
      if (list.length > 0) return list;
      return PASSAGES.flatMap((p) => getPoolForPassage(p, scope));
    }
    if (mode === "all-random") {
      return PASSAGES.flatMap((p) => getPoolForPassage(p, scope));
    }
    const p = passageById.get(mode);
    if (!p) return [];
    return getPoolForPassage(p, scope);
  }

  function rebuildDeck(preserveCurrent = false) {
    const pool = getEligibleSentences(state.activeMode, state.scope);
    const unmastered = shuffle(pool.filter((s) => !state.masteredIds.has(s.id)).map((s) => s.id));
    const mastered = shuffle(pool.filter((s) => state.masteredIds.has(s.id)).map((s) => s.id));
    let combined = [...unmastered, ...mastered];

    if (preserveCurrent && state.currentSentenceId && combined.includes(state.currentSentenceId)) {
      combined = [
        state.currentSentenceId,
        ...combined.filter((id) => id !== state.currentSentenceId)
      ];
    }

    state.deck = combined;
    state.deckPos = 0;
    state.currentSentenceId = state.deck[0] || null;
  }

  // Open Workspace
  function openSession(mode, initialViewMode = "drill", targetSentenceId = null) {
    state.activeMode = mode;
    state.viewMode = initialViewMode;
    rebuildDeck(false);

    if (targetSentenceId && sentenceById.has(targetSentenceId)) {
      const idx = state.deck.indexOf(targetSentenceId);
      if (idx >= 0) {
        state.deckPos = idx;
      } else {
        state.deck.unshift(targetSentenceId);
        state.deckPos = 0;
      }
      state.currentSentenceId = targetSentenceId;
    }

    elLanding.hidden = true;
    elWorkspace.hidden = false;
    window.scrollTo(0, 0);

    updateWorkspaceHeader();
    syncViewMode();
    if (state.viewMode === "drill") {
      loadCurrentProblem(true);
    } else {
      renderReadView();
    }
  }

  function closeToLanding() {
    state.activeMode = null;
    elWorkspace.hidden = true;
    elLanding.hidden = false;
    renderLanding();
    window.scrollTo(0, 0);
  }

  function updateWorkspaceHeader() {
    const canReadFull = passageById.has(state.activeMode);
    elViewModeSwitch.hidden = !canReadFull;

    if (state.activeMode === "all-random") {
      elWorkspaceTitle.textContent = "전체 본문 무작위 출제";
      elWorkspaceSubtitle.textContent = "9개 지문 통합";
    } else if (state.activeMode === "wrong-review") {
      elWorkspaceTitle.textContent = "오답 문장 복습";
      elWorkspaceSubtitle.textContent = `미통과 ${state.wrongIds.size}문장`;
    } else {
      const p = passageById.get(state.activeMode);
      if (p) {
        elWorkspaceTitle.textContent = p.title;
        elWorkspaceSubtitle.textContent = p.sourceTag;
      }
    }
  }

  function syncViewMode() {
    elViewModeSwitch.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.viewMode === state.viewMode);
    });
    const isDrill = state.viewMode === "drill";
    elDrillToolbar.hidden = !isDrill;
    elDrillView.hidden = !isDrill;
    elReadView.hidden = isDrill;
  }

  // Load & Render Drill Problem
  function syncTextareaReplica() {
    if (!CSS.supports("field-sizing", "content")) {
      elTextareaWrap.dataset.replicatedValue = elAnswerInput.value;
    }
  }

  function loadCurrentProblem(focusInput = true) {
    syncSegmentedControls();
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent) return;

    state.currentScrambleChips = buildScrambleChips(sent);
    state.tempStageOverride = null;
    state.showHintKo = false;
    state.showHintFirst = false;
    state.showHintWordCount = false;
    state.currentEval = null;

    elAnswerInput.value = "";
    elAnswerInput.readOnly = false;
    elAnswerInput.classList.remove("is-correct", "is-wrong");
    syncTextareaReplica();

    elSubmitActions.hidden = false;
    elPostGradeActions.hidden = true;
    elFeedbackBox.hidden = true;
    elFeedbackBox.innerHTML = "";

    renderProblemView();

    if (focusInput) {
      requestAnimationFrame(() => {
        elAnswerInput.focus({ preventScroll: true });
      });
    }
  }

  function renderProblemView() {
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent) return;
    const p = passageById.get(sent.passageId);

    // Deck status
    const pool = getEligibleSentences(state.activeMode, state.scope);
    const doneInPool = pool.filter((s) => state.masteredIds.has(s.id)).length;
    elDeckStatus.textContent = `${state.deckPos + 1} / ${state.deck.length} · 통과 ${doneInPool}`;
    elBtnPrev.disabled = state.deckPos <= 0;

    // Problem header
    const sourceParts = [p.sourceTag];
    if (state.activeMode === "all-random" || state.activeMode === "wrong-review") {
      sourceParts.push(p.title);
    }
    if (sent.secHeading) {
      sourceParts.push(sent.secHeading);
    }
    elProblemSource.textContent = sourceParts.join(" · ");
    elKeyBadge.hidden = !sent.isKey;

    elBtnWideContext.setAttribute("aria-pressed", String(state.wideContext));
    elBtnWideContext.textContent = state.wideContext ? "문맥 기본으로" : "문맥 넓게";

    renderExcerpt(p, sent);
    renderConditionBox(sent);
    renderMicroHelper(sent);
    syncUsedChips();
  }

  function renderExcerpt(passage, targetSent) {
    const flat = passage.flat;
    const n = flat.length;
    const k = targetSent.globalIdx;
    const radius = state.wideContext ? 4 : 2;
    const minWindow = Math.min(n, state.wideContext ? 7 : 4);

    let start = Math.max(0, k - radius);
    let end = Math.min(n - 1, k + radius);

    while (end - start + 1 < minWindow) {
      if (end < n - 1) end++;
      else if (start > 0) start--;
      else break;
    }

    const slice = flat.slice(start, end + 1);
    const groups = [];
    for (const item of slice) {
      const last = groups[groups.length - 1];
      if (!last || last.paraKey !== item.paraKey) {
        groups.push({
          paraKey: item.paraKey,
          secIdx: item.secIdx,
          secHeading: item.secHeading,
          items: [item]
        });
      } else {
        last.items.push(item);
      }
    }

    let html = "";
    let prevSecIdx = null;

    groups.forEach((grp, gIdx) => {
      const firstItem = grp.items[0];
      const lastItem = grp.items[grp.items.length - 1];

      if (grp.secHeading && grp.secIdx !== prevSecIdx && firstItem.isParaStart) {
        html += `<h4 class="excerpt-subhead">${escapeHtml(grp.secHeading)}</h4>`;
      }
      prevSecIdx = grp.secIdx;

      const parts = [];
      if (gIdx === 0 && !firstItem.isParaStart) {
        parts.push(`<span class="ellipsis-mark">…</span>`);
      }

      for (const item of grp.items) {
        if (item.id === targetSent.id) {
          if (!state.currentEval) {
            parts.push(
              `<span class="passage-blank">[ 빈칸 ] <span class="passage-blank-line">____________________________</span></span>`
            );
          } else {
            const cls =
              state.currentEval.status === "correct"
                ? "passage-blank is-filled-correct"
                : "passage-blank is-filled-review";
            parts.push(`<span class="${cls}">${escapeHtml(targetSent.text)}</span>`);
          }
        } else {
          parts.push(escapeHtml(item.displayText || item.text));
        }
      }

      if (gIdx === groups.length - 1 && !lastItem.isParaEnd) {
        parts.push(`<span class="ellipsis-mark">…</span>`);
      }

      html += `<p class="excerpt-para">${parts.join(" ")}</p>`;
    });

    elExcerptBox.innerHTML = html;
  }

  function renderConditionBox(sent) {
    const effectiveStage = state.tempStageOverride || state.stage;
    const wordCount = tokenizeWords(sent.cleanBaseText, false).length;
    const parenHint =
      sent.optionalParens && sent.optionalParens.length > 0
        ? ` · 괄호 보충어(${sent.optionalParens.join(", ")}) 생략 가능`
        : "";

    if (effectiveStage === 1) {
      const chipsHtml = state.currentScrambleChips
        .map(
          (chip, idx) =>
            `<button type="button" class="word-chip" data-chip-idx="${idx}">${escapeHtml(chip.display)}</button>`
        )
        .join("");

      elConditionBox.innerHTML = `
        <div class="condition-top">
          <span class="condition-title">조건 · 1단계 단어 배열 (${wordCount}단어${escapeHtml(parenHint)})</span>
          <div>
            <button type="button" class="text-tool-btn" id="btn-reshuffle-chips">순서 다시 섞기</button>
          </div>
        </div>
        <div class="word-bank" id="word-bank">${chipsHtml}</div>
      `;

      const btnReshuffle = document.getElementById("btn-reshuffle-chips");
      if (btnReshuffle) {
        btnReshuffle.addEventListener("click", () => {
          state.currentScrambleChips = shuffle(state.currentScrambleChips);
          renderConditionBox(sent);
          syncUsedChips();
        });
      }

      document.getElementById("word-bank")?.addEventListener("click", (e) => {
        const chipBtn = e.target.closest(".word-chip");
        if (!chipBtn || state.currentEval) return;
        const idx = Number(chipBtn.dataset.chipIdx);
        const chip = state.currentScrambleChips[idx];
        if (!chip) return;

        if (chipBtn.classList.contains("is-used")) {
          removeLastWordOccurrence(chip.norm);
        } else {
          appendWordToInput(chip.display);
        }
      });
      return;
    }

    if (effectiveStage === 2) {
      const kwHtml = (sent.keywords || [])
        .map((kw) => `<span class="keyword-item">${escapeHtml(kw)}</span>`)
        .join("");

      elConditionBox.innerHTML = `
        <div class="condition-top">
          <span class="condition-title">조건 · 2단계 핵심 제시어 (필요시 어형 변화 · 원문 ${wordCount}단어${escapeHtml(parenHint)})</span>
          <button type="button" class="text-tool-btn" id="btn-stepdown-1">이 문장만 1단계 배열 보기</button>
        </div>
        <div class="keyword-list">${kwHtml}</div>
      `;

      document.getElementById("btn-stepdown-1")?.addEventListener("click", () => {
        state.tempStageOverride = 1;
        renderConditionBox(sent);
        syncUsedChips();
      });
      return;
    }

    // Stage 3: No keywords
    const wcText = state.showHintWordCount ? ` · 원문 ${wordCount}단어${parenHint}` : parenHint;
    elConditionBox.innerHTML = `
      <div class="stage3-bar">
        <span><strong>3단계 · 무힌트</strong> — 앞뒤 문맥만으로 빈칸 문장을 완성하세요${escapeHtml(wcText)}</span>
        <div class="stage3-actions">
          ${
            !state.showHintWordCount
              ? `<button type="button" class="text-tool-btn" id="btn-show-wc">단어 수 보기</button>`
              : ""
          }
          <button type="button" class="text-tool-btn" id="btn-stepdown-2">이 문장만 키워드 보기</button>
        </div>
      </div>
    `;

    document.getElementById("btn-show-wc")?.addEventListener("click", () => {
      state.showHintWordCount = true;
      renderConditionBox(sent);
    });
    document.getElementById("btn-stepdown-2")?.addEventListener("click", () => {
      state.tempStageOverride = 2;
      renderConditionBox(sent);
    });
  }

  function renderMicroHelper(sent) {
    elBtnHintKo.setAttribute("aria-pressed", String(state.showHintKo));
    elBtnHintFirst.setAttribute("aria-pressed", String(state.showHintFirst));

    const lines = [];
    if (state.showHintKo && sent.ko) {
      lines.push(`<div><strong>해석:</strong> ${escapeHtml(sent.ko)}</div>`);
    }
    if (state.showHintFirst) {
      const toks = tokenizeWords(sent.cleanBaseText, false);
      const firstTwo = toks.slice(0, Math.min(2, toks.length)).map((t) => t.raw).join(" ");
      lines.push(`<div><strong>시작 어절:</strong> <code>${escapeHtml(firstTwo)} …</code></div>`);
    }

    if (lines.length > 0) {
      elHelperReveal.hidden = false;
      elHelperReveal.innerHTML = lines.join("");
    } else {
      elHelperReveal.hidden = true;
      elHelperReveal.innerHTML = "";
    }
  }

  function appendWordToInput(wordDisplay) {
    const cur = elAnswerInput.value;
    const trimmed = cur.trimEnd();
    let toInsert = wordDisplay;

    if (trimmed.length === 0) {
      toInsert = toInsert.charAt(0).toUpperCase() + toInsert.slice(1);
      elAnswerInput.value = `${toInsert} `;
    } else {
      elAnswerInput.value = `${trimmed} ${toInsert} `;
    }

    syncTextareaReplica();
    syncUsedChips();
    elAnswerInput.focus({ preventScroll: true });
  }

  function removeLastWordOccurrence(targetNorm) {
    const cur = elAnswerInput.value;
    const parts = cur.trim().split(/\s+/).filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      const cleaned = cleanWordToken(normalizeTextChars(parts[i])).toLowerCase().replace(/\.$/, "");
      if (cleaned === targetNorm) {
        parts.splice(i, 1);
        elAnswerInput.value = parts.length > 0 ? `${parts.join(" ")} ` : "";
        syncTextareaReplica();
        syncUsedChips();
        return;
      }
    }
  }

  function syncUsedChips() {
    const bank = document.getElementById("word-bank");
    if (!bank) return;

    const typedTokens = tokenizeWords(elAnswerInput.value, false);
    const counts = new Map();
    for (const t of typedTokens) {
      counts.set(t.norm, (counts.get(t.norm) || 0) + 1);
    }

    bank.querySelectorAll(".word-chip").forEach((chipBtn) => {
      const idx = Number(chipBtn.dataset.chipIdx);
      const chip = state.currentScrambleChips[idx];
      if (!chip) return;
      const rem = counts.get(chip.norm) || 0;
      if (rem > 0) {
        chipBtn.classList.add("is-used");
        counts.set(chip.norm, rem - 1);
      } else {
        chipBtn.classList.remove("is-used");
      }
    });
  }

  // LCS Word Diff & Evaluation
  function computeWordDiff(userToks, targetToks) {
    const m = userToks.length;
    const n = targetToks.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (userToks[i].norm === targetToks[j].norm) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    const ops = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (userToks[i].norm === targetToks[j].norm) {
        ops.push({ type: "ok", text: targetToks[j].raw });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: "extra", text: userToks[i].raw });
        i++;
      } else {
        ops.push({ type: "miss", text: targetToks[j].raw });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: "extra", text: userToks[i].raw });
      i++;
    }
    while (j < n) {
      ops.push({ type: "miss", text: targetToks[j].raw });
      j++;
    }

    return { matched: dp[0][0], total: n, ops };
  }

  function buildTargetVariants(sent) {
    const rawVariants = [sent.text];
    if (sent.cleanBaseText && sent.cleanBaseText !== sent.text) {
      rawVariants.push(sent.cleanBaseText);
    }
    if (Array.isArray(sent.aliases)) {
      for (const al of sent.aliases) {
        rawVariants.push(al);
        if (sent.optionalParens) {
          rawVariants.push(stripOptionalParens(al, sent.optionalParens));
        }
      }
    }
    return [...new Set(rawVariants)];
  }

  function gradeSubmission() {
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent || state.currentEval) return;

    const rawInput = elAnswerInput.value.trim();
    if (!rawInput) {
      elAnswerInput.focus();
      return;
    }

    const variants = buildTargetVariants(sent);
    let isExactWords = false;
    let bestDiff = null;

    for (const variantText of variants) {
      for (const expandHyphen of [false, true]) {
        const uToks = tokenizeWords(rawInput, expandHyphen);
        const tToks = tokenizeWords(variantText, expandHyphen);
        if (
          uToks.length === tToks.length &&
          uToks.every((u, idx) => u.norm === tToks[idx].norm)
        ) {
          isExactWords = true;
          break;
        }
        if (!expandHyphen) {
          const diff = computeWordDiff(uToks, tToks);
          if (!bestDiff || diff.matched / diff.total > bestDiff.matched / bestDiff.total) {
            bestDiff = diff;
          }
        }
      }
      if (isExactWords) break;
    }

    if (isExactWords) {
      const exactSurface =
        normalizeTextChars(rawInput).replace(/\s+/g, " ").replace(/[.?!]+$/, "") ===
        normalizeTextChars(sent.cleanBaseText).replace(/\s+/g, " ").replace(/[.?!]+$/, "");

      state.masteredIds.add(sent.id);
      state.wrongIds.delete(sent.id);
      persist();

      state.currentEval = {
        status: "correct",
        exactSurface
      };
      elAnswerInput.classList.add("is-correct");
    } else {
      state.wrongIds.add(sent.id);
      persist();

      state.currentEval = {
        status: "wrong",
        diff: bestDiff
      };
      elAnswerInput.classList.add("is-wrong");
    }

    finishEvaluationUI(sent);
  }

  function revealAnswer() {
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent || state.currentEval) return;

    state.wrongIds.add(sent.id);
    persist();

    state.currentEval = {
      status: "peek"
    };
    finishEvaluationUI(sent);
  }

  function finishEvaluationUI(sent) {
    elAnswerInput.readOnly = true;
    elSubmitActions.hidden = true;
    elPostGradeActions.hidden = false;

    const p = passageById.get(sent.passageId);
    renderExcerpt(p, sent);

    // Update deck counter
    const pool = getEligibleSentences(state.activeMode, state.scope);
    const doneInPool = pool.filter((s) => state.masteredIds.has(s.id)).length;
    elDeckStatus.textContent = `${state.deckPos + 1} / ${state.deck.length} · 통과 ${doneInPool}`;

    elFeedbackBox.hidden = false;
    elFeedbackBox.className = `feedback-box is-${state.currentEval.status}`;

    let statusLabel = "";
    let metaLabel = "";
    let diffHtml = "";

    if (state.currentEval.status === "correct") {
      statusLabel = state.currentEval.exactSurface
        ? "정답입니다"
        : "정답입니다 (대소문자·문장부호 원문 확인)";
    } else if (state.currentEval.status === "peek") {
      statusLabel = "원문 정답 확인 (오답 복습 목록에 추가됨)";
    } else {
      statusLabel = "어순·단어를 다시 확인하세요";
      const d = state.currentEval.diff;
      if (d) {
        metaLabel = `단어 일치 ${d.matched} / ${d.total}`;
        const tokensHtml = d.ops
          .map((op) => {
            if (op.type === "ok") return `<span class="diff-ok">${escapeHtml(op.text)}</span>`;
            if (op.type === "miss") return `<span class="diff-miss">+${escapeHtml(op.text)}</span>`;
            return `<span class="diff-extra">${escapeHtml(op.text)}</span>`;
          })
          .join(" ");
        diffHtml = `<div class="diff-line" lang="en">${tokensHtml}</div>`;
      }
    }

    const noteHtml = sent.note
      ? `<div><span class="feedback-note-tag">구문·필기:</span> ${escapeHtml(sent.note)}</div>`
      : "";

    elFeedbackBox.innerHTML = `
      <div class="feedback-head">
        <span class="feedback-status">${escapeHtml(statusLabel)}</span>
        ${metaLabel ? `<span class="feedback-score-meta">${escapeHtml(metaLabel)}</span>` : ""}
      </div>
      <p class="feedback-answer-en" lang="en">${escapeHtml(sent.text)}</p>
      ${diffHtml}
      <div class="feedback-study-notes">
        <div><span class="feedback-note-tag">해석:</span> ${escapeHtml(sent.ko || "")}</div>
        ${noteHtml}
      </div>
    `;
  }

  function retrySameSentence() {
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent) return;

    state.currentEval = null;
    elAnswerInput.readOnly = false;
    elAnswerInput.classList.remove("is-correct", "is-wrong");
    elAnswerInput.value = "";
    syncTextareaReplica();

    elSubmitActions.hidden = false;
    elPostGradeActions.hidden = true;
    elFeedbackBox.hidden = true;
    elFeedbackBox.innerHTML = "";

    renderExcerpt(passageById.get(sent.passageId), sent);
    syncUsedChips();
    elAnswerInput.focus({ preventScroll: true });
  }

  function advanceDeck(delta = 1) {
    if (!state.deck.length) return;
    let nextPos = state.deckPos + delta;
    if (nextPos >= state.deck.length) {
      rebuildDeck(false);
      nextPos = 0;
    } else if (nextPos < 0) {
      nextPos = 0;
    }
    state.deckPos = nextPos;
    state.currentSentenceId = state.deck[state.deckPos];
    loadCurrentProblem(true);
  }

  function rerollRandom() {
    if (state.deck.length <= 1) {
      loadCurrentProblem(true);
      return;
    }
    const candidates = [];
    for (let i = 0; i < state.deck.length; i++) {
      if (i !== state.deckPos) candidates.push(i);
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    state.deckPos = pick;
    state.currentSentenceId = state.deck[pick];
    loadCurrentProblem(true);
  }

  // Full Passage Reading View
  function renderReadView() {
    const p = passageById.get(state.activeMode);
    if (!p) return;

    elBtnReadKo.setAttribute("aria-pressed", String(state.readShowKo));
    elBtnReadKo.textContent = state.readShowKo ? "원문만 보기" : "해석·필기 펼치기";

    let html = "";
    for (const sec of p.sections) {
      if (sec.heading) {
        html += `<h3 class="read-section-head">${escapeHtml(sec.heading)}</h3>`;
      }
      for (const para of sec.paragraphs) {
        if (state.readShowKo) {
          for (const s of para) {
            const enriched = sentenceById.get(s.id);
            const cls = enriched.isKey ? "read-sent-detail is-key-detail" : "read-sent-detail";
            html += `
              <div class="${cls}">
                <div class="read-sent-detail-en" lang="en" data-jump-sent="${escapeHtml(s.id)}" title="클릭하여 이 문장 빈칸 연습">
                  ${escapeHtml(s.displayText || s.text)}
                </div>
                <div>${escapeHtml(s.ko || "")}</div>
                ${s.note ? `<div class="read-sent-note">${escapeHtml(s.note)}</div>` : ""}
              </div>
            `;
          }
        } else {
          const spans = para
            .map((s) => {
              const cls = s.isKey ? "read-sent is-key-sent" : "read-sent";
              return `<span class="${cls}" data-jump-sent="${escapeHtml(s.id)}" title="클릭하여 이 문장 빈칸 연습">${escapeHtml(s.displayText || s.text)}</span>`;
            })
            .join(" ");
          html += `<p class="read-para" lang="en">${spans}</p>`;
        }
      }
    }

    elReadContent.innerHTML = html;
  }

  // Event Listeners
  elLandingTheme.addEventListener("click", toggleTheme);
  elWorkspaceTheme.addEventListener("click", toggleTheme);

  document.addEventListener("click", (e) => {
    const scopeBtn = e.target.closest('[data-role="scope-switch"] .seg-btn');
    if (scopeBtn) {
      const nextScope = scopeBtn.dataset.scope;
      if (nextScope && nextScope !== state.scope) {
        state.scope = nextScope;
        persist();
        if (state.activeMode) {
          rebuildDeck(false);
          if (state.viewMode === "drill") loadCurrentProblem(true);
          else syncSegmentedControls();
        } else {
          renderLanding();
        }
      }
      return;
    }

    const stageBtn = e.target.closest('[data-role="stage-switch"] .seg-btn');
    if (stageBtn) {
      const nextStage = Number(stageBtn.dataset.stage);
      if ([1, 2, 3].includes(nextStage) && nextStage !== state.stage) {
        state.stage = nextStage;
        state.tempStageOverride = null;
        persist();
        syncSegmentedControls();
        if (state.activeMode && state.viewMode === "drill") {
          const sent = sentenceById.get(state.currentSentenceId);
          if (sent) {
            renderConditionBox(sent);
            syncUsedChips();
          }
        }
      }
      return;
    }

    const card = e.target.closest("[data-open-passage]");
    if (card) {
      openSession(card.dataset.openPassage, "drill");
      return;
    }

    const jumpSent = e.target.closest("[data-jump-sent]");
    if (jumpSent && state.activeMode) {
      const sentId = jumpSent.dataset.jumpSent;
      state.viewMode = "drill";
      syncViewMode();
      const idx = state.deck.indexOf(sentId);
      if (idx >= 0) {
        state.deckPos = idx;
      } else {
        state.deck.splice(state.deckPos, 0, sentId);
      }
      state.currentSentenceId = sentId;
      loadCurrentProblem(true);
    }
  });

  elBtnStartAll.addEventListener("click", () => openSession("all-random", "drill"));
  elBtnStartWrong.addEventListener("click", () => openSession("wrong-review", "drill"));

  elBtnResetProgress.addEventListener("click", () => {
    if (state.masteredIds.size === 0 && state.wrongIds.size === 0) return;
    if (!window.confirm("저장된 완료 진도와 오답 기록을 초기화할까요?")) return;
    state.masteredIds.clear();
    state.wrongIds.clear();
    persist();
    renderLanding();
  });

  elBtnBack.addEventListener("click", closeToLanding);

  elViewModeSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view-mode]");
    if (!btn) return;
    const mode = btn.dataset.viewMode;
    if (mode === state.viewMode) return;
    state.viewMode = mode;
    syncViewMode();
    if (mode === "read") renderReadView();
    else loadCurrentProblem(true);
  });

  elBtnPrev.addEventListener("click", () => advanceDeck(-1));
  elBtnReroll.addEventListener("click", rerollRandom);

  elBtnWideContext.addEventListener("click", () => {
    state.wideContext = !state.wideContext;
    persist();
    renderProblemView();
  });

  elBtnHintKo.addEventListener("click", () => {
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent) return;
    state.showHintKo = !state.showHintKo;
    renderMicroHelper(sent);
  });

  elBtnHintFirst.addEventListener("click", () => {
    const sent = sentenceById.get(state.currentSentenceId);
    if (!sent) return;
    state.showHintFirst = !state.showHintFirst;
    renderMicroHelper(sent);
  });

  elBtnClearAnswer.addEventListener("click", () => {
    if (state.currentEval) return;
    elAnswerInput.value = "";
    syncTextareaReplica();
    syncUsedChips();
    elAnswerInput.focus({ preventScroll: true });
  });

  elAnswerInput.addEventListener("input", () => {
    syncTextareaReplica();
    syncUsedChips();
  });

  // IME-safe Enter handling (per modern-web-guidance)
  let lastCompositionEndAt = null;
  elAnswerInput.addEventListener("compositionend", (event) => {
    lastCompositionEndAt = event.timeStamp;
  });

  elAnswerInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) return;
      if (lastCompositionEndAt !== null && Math.abs(event.timeStamp - lastCompositionEndAt) < 50) {
        return;
      }

      if (state.currentEval) {
        advanceDeck(1);
      } else {
        elAnswerForm.requestSubmit();
      }
    }
  });

  elAnswerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.currentEval) {
      advanceDeck(1);
    } else {
      gradeSubmission();
    }
  });

  elBtnReveal.addEventListener("click", revealAnswer);
  elBtnRetrySame.addEventListener("click", retrySameSentence);
  elBtnNext.addEventListener("click", () => advanceDeck(1));

  elBtnReadKo.addEventListener("click", () => {
    state.readShowKo = !state.readShowKo;
    persist();
    renderReadView();
  });

  // Global Keyboard Shortcuts
  document.addEventListener("keydown", (event) => {
    // Landing shortcuts 1-9
    if (!state.activeMode) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const num = Number(event.key);
      if (num >= 1 && num <= PASSAGES.length) {
        event.preventDefault();
        openSession(PASSAGES[num - 1].id, "drill");
      }
      return;
    }

    if (state.viewMode !== "drill") return;

    // Option + / (Code Slash) -> Reveal answer
    if (event.altKey && event.code === "Slash") {
      event.preventDefault();
      if (!state.currentEval) revealAnswer();
      return;
    }

    // Option + R -> Reroll random excerpt
    if (event.altKey && event.code === "KeyR") {
      event.preventDefault();
      rerollRandom();
      return;
    }

    // Option + Backspace -> Retry same sentence hidden
    if (event.altKey && event.key === "Backspace") {
      event.preventDefault();
      if (state.currentEval) retrySameSentence();
      return;
    }

    // Enter when graded and focus is outside textarea
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      state.currentEval &&
      document.activeElement !== elAnswerInput &&
      document.activeElement?.tagName !== "BUTTON"
    ) {
      event.preventDefault();
      advanceDeck(1);
    }
  });

  // Init
  applyTheme();
  renderLanding();
})();
