import {
  TRAIT_AXES,
  buildBrogLinks,
  evaluateFromQuery,
  evaluateFromTraits,
  evaluateQuiz,
  getLocale,
  getLocalizedText,
  getSupportedLocales,
  hobbies,
  questions,
  resolveSupportedLocale,
} from "/dist/esm/index.js";

const GITHUB_REPO_URL = "https://github.com/brog-app/open-hobby-test";
const GITHUB_NEW_HOBBY_ISSUE = `${GITHUB_REPO_URL}/issues/new?template=new-hobby.yml`;
const AUTO_ADVANCE_MS = 200;

const appEl = document.getElementById("app");
const toastEl = document.getElementById("toast");
const brandHomeEl = document.getElementById("brand-home");
const langSelectEl = document.getElementById("lang-select");
const supportedLocales = getSupportedLocales();

for (const loc of supportedLocales) {
  const opt = document.createElement("option");
  opt.value = loc.code;
  opt.textContent = loc.label;
  langSelectEl.appendChild(opt);
}

const state = {
  lang: detectInitialLang(),
  screen: "intro", // "intro" | "quiz" | "result"
  questionIndex: 0,
  answers: {},
  evaluation: null,
  excludedIds: [],
  round: 0,
  advanceTimer: null,
};

function detectInitialLang() {
  const params = new URLSearchParams(window.location.search);
  const urlLang = params.get("lang");
  if (urlLang) {
    return resolveSupportedLocale(urlLang);
  }
  const browserLangs =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language || "en"];
  for (const tag of browserLangs) {
    const resolved = resolveSupportedLocale(tag);
    if (resolved !== "en" || tag.toLowerCase().startsWith("en")) {
      return resolved;
    }
  }
  return "en";
}

function fmt(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined ? String(vars[k]) : ""
  );
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

function syncLangControls() {
  document.documentElement.lang = state.lang;
  langSelectEl.value = state.lang;
}

function parseRoundParam(raw) {
  if (raw === null) return 0;
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function buildResultQuery(shareParams, round = 0) {
  return round > 0 ? `${shareParams}&p=${round}` : shareParams;
}

function buildShareUrl(shareParams, round = 0) {
  const origin = window.location.origin;
  return `${origin}/quiz/result?${buildResultQuery(shareParams, round)}`;
}

function evaluateAtRound(traits, constraints, lang, targetRound) {
  const excludedIds = [];
  let evaluation = evaluateFromTraits(traits, constraints, { lang });
  let round = 0;

  while (round < targetRound) {
    const nextIds = [
      evaluation.recommendations.bestMatch.hobby.id,
      evaluation.recommendations.hiddenGem.hobby.id,
      evaluation.recommendations.lowBarrier.hobby.id,
    ];
    if (hobbies.length - (excludedIds.length + nextIds.length) < 3) {
      break;
    }
    excludedIds.push(...nextIds);
    evaluation = evaluateFromTraits(traits, constraints, {
      lang,
      excludeHobbyIds: excludedIds,
    });
    round += 1;
  }

  return { evaluation, excludedIds, round };
}

function renderRadarSvg(normalized, dict, accentColor) {
  const size = 280;
  const cx = size / 2;
  const cy = size / 2 + 4;
  const radius = 84;
  const levels = [20, 40, 60, 80, 100];

  const angleFor = (idx) => -Math.PI / 2 + (idx * 2 * Math.PI) / TRAIT_AXES.length;

  const pointAt = (idx, pct, rScale = radius) => {
    const a = angleFor(idx);
    const r = (pct / 100) * rScale;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };

  const gridPolygons = levels
    .map((lv) => {
      const pts = TRAIT_AXES.map((_, idx) => pointAt(idx, lv).join(",")).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="#dcd4c7" stroke-width="${
        lv === 100 ? 1.4 : 1
      }" stroke-dasharray="${lv === 100 ? "" : "3 3"}" />`;
    })
    .join("");

  const spokes = TRAIT_AXES.map((_, idx) => {
    const [x, y] = pointAt(idx, 100);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#dfd8cc" stroke-width="1" />`;
  }).join("");

  const dataCoords = TRAIT_AXES.map((axis, idx) => pointAt(idx, normalized[axis]));
  const dataPoints = dataCoords.map((p) => p.join(",")).join(" ");

  const dots = dataCoords
    .map(
      ([x, y]) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(
          1
        )}" r="4.5" fill="${accentColor}" stroke="#ffffff" stroke-width="2" />`
    )
    .join("");

  const labels = TRAIT_AXES.map((axis, idx) => {
    const [lx, ly] = pointAt(idx, 100, radius + 30);
    const anchor =
      Math.abs(lx - cx) < 10 ? "middle" : lx < cx ? "end" : "start";
    const axisLabel = escapeHtml(dict.axes[axis].label);
    const score = normalized[axis];
    return `
      <text x="${lx.toFixed(1)}" y="${(ly - 2).toFixed(
        1
      )}" text-anchor="${anchor}" font-size="11.5" font-weight="800" fill="#181c1a">${axisLabel}</text>
      <text x="${lx.toFixed(1)}" y="${(ly + 12).toFixed(
        1
      )}" text-anchor="${anchor}" font-size="10.5" font-weight="700" fill="${accentColor}">${score}</text>
    `;
  }).join("");

  return `
    <svg class="radar-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHtml(
      dict.result.traitProfile
    )}">
      ${gridPolygons}
      ${spokes}
      <polygon points="${dataPoints}" fill="${accentColor}" fill-opacity="0.22" stroke="${accentColor}" stroke-width="2.5" stroke-linejoin="round" />
      ${dots}
      ${labels}
    </svg>
  `;
}

function renderIntro() {
  const dict = getLocale(state.lang);
  const axesHtml = TRAIT_AXES.map(
    (axis) => `
      <div class="axis-mini">
        <div class="axis-mini-name">${escapeHtml(dict.axes[axis].label)}</div>
        <div class="axis-mini-poles">
          ${escapeHtml(dict.axes[axis].low)}<br />↔ ${escapeHtml(dict.axes[axis].high)}
        </div>
      </div>
    `
  ).join("");

  appEl.innerHTML = `
    <section class="intro-card">
      <span class="oss-badge">${escapeHtml(dict.intro.badge)}</span>
      <h1 class="intro-title">${escapeHtml(dict.intro.headline)}</h1>
      <p class="intro-sub">${escapeHtml(dict.intro.subheadline)}</p>
      <div class="meta-row">
        <span class="meta-chip">⏱ ${escapeHtml(dict.intro.metaTime)}</span>
        <span class="meta-chip">🔓 ${escapeHtml(dict.intro.metaNoLogin)}</span>
        <a class="meta-chip" href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">
          ★ ${escapeHtml(dict.intro.metaOpenSource)}
        </a>
      </div>
      <button type="button" class="btn-primary" id="start-quiz-btn">
        ${escapeHtml(dict.intro.ctaStart)} →
      </button>
      <div class="axes-preview">${axesHtml}</div>
    </section>
  `;

  document.getElementById("start-quiz-btn").addEventListener("click", () => {
    clearAdvanceTimer();
    state.screen = "quiz";
    state.questionIndex = 0;
    state.answers = {};
    state.evaluation = null;
    state.excludedIds = [];
    state.round = 0;
    window.history.replaceState({}, "", `/quiz?lang=${state.lang}`);
    render();
  });
}

function renderQuiz() {
  const dict = getLocale(state.lang);
  const question = questions[state.questionIndex];
  const currentNum = state.questionIndex + 1;
  const totalNum = questions.length;
  const pct = Math.round((currentNum / totalNum) * 100);
  const selectedId = state.answers[question.id];

  const optionsHtml = question.options
    .map((opt, idx) => {
      const keyLabel = String(idx + 1);
      const isSelected = selectedId === opt.id;
      return `
        <button
          type="button"
          class="option-btn ${isSelected ? "selected" : ""}"
          data-option-id="${escapeHtml(opt.id)}"
        >
          <span class="option-key">${keyLabel}</span>
          <span>${escapeHtml(getLocalizedText(opt.label, state.lang))}</span>
        </button>
      `;
    })
    .join("");

  appEl.innerHTML = `
    <section class="quiz-wrap">
      <div class="progress-header">
        <button type="button" class="btn-back" id="quiz-back-btn" ${
          state.questionIndex === 0 ? "disabled" : ""
        }>
          ← ${escapeHtml(dict.quiz.back)}
        </button>
        <span>${escapeHtml(
          fmt(dict.quiz.questionProgress, { current: currentNum, total: totalNum })
        )}</span>
      </div>
      <div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <div class="progress-fill" style="width: ${pct}%"></div>
      </div>
      <article class="question-card">
        ${
          question.type === "filter"
            ? `<span class="filter-pill">${escapeHtml(dict.quiz.filterHint)}</span>`
            : ""
        }
        <h2 class="question-text">${escapeHtml(
          getLocalizedText(question.text, state.lang)
        )}</h2>
        <div class="options-list">${optionsHtml}</div>
      </article>
    </section>
  `;

  document.getElementById("quiz-back-btn").addEventListener("click", goBack);
  appEl.querySelectorAll(".option-btn").forEach((btn) => {
    btn.addEventListener("click", () => selectOption(btn.dataset.optionId));
  });
}

function clearAdvanceTimer() {
  if (state.advanceTimer) {
    clearTimeout(state.advanceTimer);
    state.advanceTimer = null;
  }
}

function goBack() {
  clearAdvanceTimer();
  if (state.questionIndex > 0) {
    state.questionIndex -= 1;
    render();
  }
}

function selectOption(optionId) {
  clearAdvanceTimer();
  const question = questions[state.questionIndex];
  state.answers[question.id] = optionId;

  // Instant visual highlight before the 200ms auto-advance transition
  appEl.querySelectorAll(".option-btn").forEach((btn) => {
    btn.classList.toggle("selected", btn.dataset.optionId === optionId);
  });

  state.advanceTimer = setTimeout(() => {
    state.advanceTimer = null;
    if (state.questionIndex < questions.length - 1) {
      state.questionIndex += 1;
      render();
    } else {
      finishQuiz();
    }
  }, AUTO_ADVANCE_MS);
}

function finishQuiz() {
  const evaluation = evaluateQuiz(state.answers, { lang: state.lang });
  state.evaluation = evaluation;
  state.excludedIds = [];
  state.round = 0;
  state.screen = "result";
  window.history.replaceState({}, "", `/quiz/result?${buildResultQuery(evaluation.shareParams, 0)}`);
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderGearItem(item) {
  const label = `<span>${escapeHtml(getLocalizedText(item.name, state.lang))}</span>`;
  const price = item.priceHint
    ? `<span class="gear-price">${escapeHtml(item.priceHint)}</span>`
    : "";
  return item.url
    ? `<a class="gear-item" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${label}${price}</a>`
    : `<span class="gear-item">${label}${price}</span>`;
}

function renderHobbyCard(match, tierKey, tierClass, dict) {
  const hobby = match.hobby;
  const links = buildBrogLinks(hobby);
  const tierMeta = dict.tiers[tierKey];
  const budgetLabel = dict.constraints.budget[String(hobby.constraints.budgetTier)];
  const timeLabel = dict.constraints.time[String(hobby.constraints.timePerSession)];
  const spaceLabel = dict.constraints.space[hobby.constraints.space];
  const categoryLabel = hobby.category ? dict.categories[hobby.category] : "";

  const gearHtml =
    hobby.brog.starterGear && hobby.brog.starterGear.length > 0
      ? `
        <div class="gear-box">
          <div class="gear-label">${escapeHtml(dict.result.gearTitle)}</div>
          <div class="gear-list">
            ${hobby.brog.starterGear.map(renderGearItem).join("")}
          </div>
        </div>
      `
      : "";

  const showTierSub =
    tierKey === "hiddenGem"
      ? true
      : tierKey === "lowBarrier"
        ? match.passesConstraints && match.isLowBarrier
        : match.passesConstraints;

  return `
    <article class="rec-card ${tierClass}">
      <div class="rec-top">
        <div>
          <span class="tier-pill">${escapeHtml(tierMeta.badge)}</span>
          ${showTierSub ? `<p class="tier-sub">${escapeHtml(tierMeta.subtitle)}</p>` : ""}
        </div>
        <span class="match-pill">${escapeHtml(
          fmt(dict.result.matchRate, { score: match.matchScore })
        )}</span>
      </div>

      <div>
        <h3 class="hobby-name">${escapeHtml(getLocalizedText(hobby.name, state.lang))}</h3>
        <p class="hobby-summary">${escapeHtml(getLocalizedText(hobby.summary, state.lang))}</p>
      </div>

      <div class="tag-row">
        ${categoryLabel ? `<span class="info-tag category-tag">🏷 ${escapeHtml(categoryLabel)}</span>` : ""}
        <span class="info-tag">💰 ${escapeHtml(budgetLabel)}</span>
        <span class="info-tag">⏱ ${escapeHtml(timeLabel)}</span>
        <span class="info-tag">📍 ${escapeHtml(spaceLabel)}</span>
      </div>

      ${!match.passesConstraints ? `<p class="constraint-note">ⓘ ${escapeHtml(dict.result.overConstraintsHint)}</p>` : ""}

      ${links.showGuide || links.troubleshootingUrl ? `<div class="brog-actions">
        ${links.showGuide ? `<a
          class="btn-brog-guide"
          href="${escapeHtml(links.guideUrl)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          ${escapeHtml(links.isSearch ? dict.result.btnSearch : dict.result.btnGuide)} →
        </a>` : ""}
        ${links.troubleshootingUrl ? `<a
          class="btn-brog-trouble"
          href="${escapeHtml(links.troubleshootingUrl)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          ${escapeHtml(dict.result.btnTroubleshooting)}
        </a>` : ""}
      </div>` : ""}

      ${gearHtml}
    </article>
  `;
}

function renderResult() {
  const dict = getLocale(state.lang);
  const { score, persona: personaMatch, recommendations, shareParams } =
    state.evaluation;
  const persona = personaMatch.persona;
  const accent = persona.accentColor || "#1f6f58";
  const shareUrl = buildShareUrl(shareParams, state.round);

  const axisBarsHtml = TRAIT_AXES.map((axis) => {
    const val = score.normalized[axis];
    return `
      <div class="axis-bar-row">
        <span class="axis-bar-label">${escapeHtml(dict.axes[axis].label)}</span>
        <div class="axis-bar-track">
          <div class="axis-bar-fill" style="width: ${val}%; background: ${accent}"></div>
        </div>
        <span class="axis-bar-val">${val}</span>
      </div>
    `;
  }).join("");

  const personaTitle = getLocalizedText(persona.title, state.lang);
  const bestName = getLocalizedText(recommendations.bestMatch.hobby.name, state.lang);
  const shareCopy = fmt(dict.result.shareCopy, {
    persona: personaTitle,
    hobby: bestName,
    score: recommendations.bestMatch.matchScore,
  });

  const xIntent = `https://x.com/intent/tweet?text=${encodeURIComponent(
    shareCopy
  )}&url=${encodeURIComponent(shareUrl)}`;
  const threadsIntent = `https://www.threads.net/intent/post?text=${encodeURIComponent(
    `${shareCopy}\n${shareUrl}`
  )}`;

  appEl.innerHTML = `
    <div class="result-stack">
      <section class="persona-hero">
        <div>
          <div class="persona-eyebrow">${escapeHtml(dict.result.yourPersona)}</div>
          <div class="persona-title-row">
            <span class="persona-emoji" aria-hidden="true">${escapeHtml(persona.emoji)}</span>
            <h1 class="persona-title">${escapeHtml(personaTitle)}</h1>
          </div>
          <p class="persona-tagline">${escapeHtml(
            getLocalizedText(persona.tagline, state.lang)
          )}</p>
          <p class="persona-desc">${escapeHtml(
            getLocalizedText(persona.description, state.lang)
          )}</p>
          <div class="axis-bars">${axisBarsHtml}</div>
        </div>
        <div class="radar-panel">
          ${renderRadarSvg(score.normalized, dict, accent)}
        </div>
      </section>

      <section class="share-bar" aria-label="Share actions">
        <div class="share-group">
          <button type="button" class="btn-share primary-share" id="btn-save-story">
            📱 ${escapeHtml(dict.result.shareStory)}
          </button>
          <button type="button" class="btn-share" id="btn-save-feed">
            🖼 ${escapeHtml(dict.result.shareFeed)}
          </button>
          <button type="button" class="btn-share" id="btn-copy-link">
            🔗 ${escapeHtml(dict.result.copyLink)}
          </button>
          <a class="btn-share" href="${escapeHtml(xIntent)}" target="_blank" rel="noopener noreferrer">
            𝕏 ${escapeHtml(dict.result.shareX)}
          </a>
          <a class="btn-share" href="${escapeHtml(threadsIntent)}" target="_blank" rel="noopener noreferrer">
            @ ${escapeHtml(dict.result.shareThreads)}
          </a>
        </div>
        <button type="button" class="btn-share" id="btn-retake">
          ↺ ${escapeHtml(dict.result.retake)}
        </button>
      </section>

      <div class="rec-header-row">
        <h2 class="section-heading">${escapeHtml(dict.result.recommendationsTitle)}</h2>
        <div class="rec-header-actions">
          <button type="button" class="btn-cycle" id="btn-show-others">
            ↻ ${escapeHtml(dict.result.showOthers)}
          </button>
          ${state.round > 0 ? `<button type="button" class="btn-cycle secondary" id="btn-reset-picks">${escapeHtml(dict.result.resetExclusions)}</button>` : ""}
        </div>
      </div>

      <section class="rec-grid">
        ${renderHobbyCard(recommendations.bestMatch, "bestMatch", "tier-best", dict)}
        ${renderHobbyCard(recommendations.hiddenGem, "hiddenGem", "tier-hidden", dict)}
        ${renderHobbyCard(recommendations.lowBarrier, "lowBarrier", "tier-low", dict)}
      </section>

      <section class="oss-banner">
        <div>
          <h3>${escapeHtml(dict.result.ossBannerTitle)}</h3>
          <p>${escapeHtml(dict.result.ossBannerBody)}</p>
        </div>
        <a
          class="btn-oss"
          href="${GITHUB_NEW_HOBBY_ISSUE}"
          target="_blank"
          rel="noopener noreferrer"
        >
          + ${escapeHtml(dict.result.ossBannerCta)}
        </a>
      </section>
    </div>
  `;

  document
    .getElementById("btn-save-story")
    .addEventListener("click", () => downloadShareCard("story"));
  document
    .getElementById("btn-save-feed")
    .addEventListener("click", () => downloadShareCard("feed"));

  document.getElementById("btn-copy-link").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const tmp = document.createElement("textarea");
      tmp.value = shareUrl;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
    showToast(dict.result.copied);
  });

  document.getElementById("btn-show-others").addEventListener("click", () => {
    const { recommendations: curRecs, score: curScore } = state.evaluation;
    const nextExcluded = [
      ...state.excludedIds,
      curRecs.bestMatch.hobby.id,
      curRecs.hiddenGem.hobby.id,
      curRecs.lowBarrier.hobby.id,
    ];
    if (hobbies.length - nextExcluded.length < 3) {
      state.excludedIds = [];
      state.round = 0;
      state.evaluation = evaluateFromTraits(curScore.traits, curScore.constraints, {
        lang: state.lang,
      });
      window.history.replaceState(
        {},
        "",
        `/quiz/result?${buildResultQuery(state.evaluation.shareParams, 0)}`
      );
      render();
      showToast(dict.result.allSeenToast);
      return;
    }
    state.excludedIds = nextExcluded;
    state.round += 1;
    state.evaluation = evaluateFromTraits(curScore.traits, curScore.constraints, {
      lang: state.lang,
      excludeHobbyIds: state.excludedIds,
    });
    window.history.replaceState(
      {},
      "",
      `/quiz/result?${buildResultQuery(state.evaluation.shareParams, state.round)}`
    );
    render();
  });

  const resetBtn = document.getElementById("btn-reset-picks");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      const { score: curScore } = state.evaluation;
      state.excludedIds = [];
      state.round = 0;
      state.evaluation = evaluateFromTraits(curScore.traits, curScore.constraints, {
        lang: state.lang,
      });
      window.history.replaceState(
        {},
        "",
        `/quiz/result?${buildResultQuery(state.evaluation.shareParams, 0)}`
      );
      render();
    });
  }

  document.getElementById("btn-retake").addEventListener("click", () => {
    clearAdvanceTimer();
    state.screen = "quiz";
    state.questionIndex = 0;
    state.answers = {};
    state.evaluation = null;
    state.excludedIds = [];
    state.round = 0;
    window.history.replaceState({}, "", `/quiz?lang=${state.lang}`);
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

function wrapCanvasLines(ctx, text, maxWidth) {
  // Support both whitespace-separated scripts and CJK scripts without spaces
  const hasSpaces = /\s/.test(text);
  const tokens = hasSpaces ? text.split(/\s+/) : Array.from(text);
  const joiner = hasSpaces ? " " : "";
  const lines = [];
  let current = "";

  for (const token of tokens) {
    const next = current ? `${current}${joiner}${token}` : token;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
      continue;
    }
    if (current) {
      lines.push(current);
    }
    // If a single long token (e.g. CJK segment or long compound word) exceeds maxWidth, split by char
    if (ctx.measureText(token).width > maxWidth) {
      let chunk = "";
      for (const ch of Array.from(token)) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    } else {
      current = token;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function truncateCanvasText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  let out = "";
  for (const ch of Array.from(text)) {
    if (ctx.measureText(out + ch + ellipsis).width > maxWidth) {
      break;
    }
    out += ch;
  }
  return out.trimEnd() + ellipsis;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Pure Canvas high-DPI share card generator (zero external dependencies):
 * supports "story" (1080x1920, 9:16) and "feed" (1080x1080, 1:1) with brog.app/quiz watermark.
 */
function downloadShareCard(format) {
  const dict = getLocale(state.lang);
  const { score, persona: personaMatch, recommendations } = state.evaluation;
  const persona = personaMatch.persona;
  const accent = persona.accentColor || "#1f6f58";

  const isStory = format === "story";
  const width = 1080;
  const height = isStory ? 1920 : 1080;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Warm paper background
  ctx.fillStyle = "#FAF7F2";
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  const pad = 56;
  drawRoundedRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 40);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#E3DCD0";
  ctx.stroke();

  // Top accent pill
  ctx.fillStyle = accent;
  ctx.font = "700 28px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(dict.result.yourPersona.toUpperCase(), width / 2, pad + 78);

  // Persona Emoji & Title
  const titleText = `${persona.emoji}  ${getLocalizedText(persona.title, state.lang)}`;
  ctx.fillStyle = "#181C1A";
  ctx.font = `800 ${isStory ? 54 : 44}px sans-serif`;
  const titleLines = wrapCanvasLines(ctx, titleText, width - pad * 2 - 80);
  let cursorY = pad + (isStory ? 160 : 140);
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += isStory ? 68 : 56;
  }

  // Tagline
  ctx.fillStyle = "#555F59";
  ctx.font = `600 ${isStory ? 30 : 25}px sans-serif`;
  const tagLines = wrapCanvasLines(
    ctx,
    getLocalizedText(persona.tagline, state.lang),
    width - pad * 2 - 120
  );
  cursorY += 8;
  for (const line of tagLines.slice(0, 2)) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += isStory ? 42 : 34;
  }

  // Radar chart in center (Story) or left (Feed)
  const radarCx = isStory ? width / 2 : 302;
  const radarCy = isStory ? cursorY + 260 : cursorY + 255;
  const radarR = isStory ? 205 : 128;

  const angleFor = (idx) => -Math.PI / 2 + (idx * 2 * Math.PI) / TRAIT_AXES.length;

  for (const lv of [25, 50, 75, 100]) {
    ctx.beginPath();
    TRAIT_AXES.forEach((_, idx) => {
      const a = angleFor(idx);
      const r = (lv / 100) * radarR;
      const x = radarCx + r * Math.cos(a);
      const y = radarCy + r * Math.sin(a);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = lv === 100 ? "#CFC5B4" : "#E5DFD3";
    ctx.lineWidth = lv === 100 ? 3 : 2;
    ctx.stroke();
  }

  // Filled data polygon
  ctx.beginPath();
  TRAIT_AXES.forEach((axis, idx) => {
    const a = angleFor(idx);
    const r = (score.normalized[axis] / 100) * radarR;
    const x = radarCx + r * Math.cos(a);
    const y = radarCy + r * Math.sin(a);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = `${accent}38`;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Radar vertex labels (aligned by side so labels never clip borders or boxes)
  const labelFontSize = isStory ? 25 : 20;
  const scoreFontSize = isStory ? 23 : 19;
  const labelGap = isStory ? 22 : 14;
  TRAIT_AXES.forEach((axis, idx) => {
    const a = angleFor(idx);
    const vx = radarCx + radarR * Math.cos(a);
    const vy = radarCy + radarR * Math.sin(a);
    const dx = Math.cos(a);
    const dy = Math.sin(a);

    let lx = vx + dx * labelGap;
    let ly = vy + dy * labelGap;
    let maxLabelW = isStory ? 220 : 108;

    if (Math.abs(dx) < 0.15) {
      ctx.textAlign = "center";
      ly = vy - (isStory ? 34 : 26);
      maxLabelW = isStory ? 300 : 200;
    } else if (dx < 0) {
      ctx.textAlign = "right";
      lx = vx - labelGap;
      ly = vy + (dy > 0.5 ? (isStory ? 24 : 18) : -4);
      maxLabelW = Math.max(72, lx - (pad + 16));
    } else {
      ctx.textAlign = "left";
      lx = vx + labelGap;
      ly = vy + (dy > 0.5 ? (isStory ? 24 : 18) : -4);
      const rightBoundary = isStory ? width - pad - 16 : 546;
      maxLabelW = Math.max(72, rightBoundary - lx);
    }

    ctx.fillStyle = "#181C1A";
    ctx.font = `700 ${labelFontSize}px sans-serif`;
    ctx.fillText(dict.axes[axis].label, lx, ly, maxLabelW);

    ctx.fillStyle = accent;
    ctx.font = `800 ${scoreFontSize}px sans-serif`;
    ctx.fillText(String(score.normalized[axis]), lx, ly + (isStory ? 28 : 23), maxLabelW);
  });

  // Top 3 recommendations list
  const tiers = [
    { key: "bestMatch", match: recommendations.bestMatch, color: "#1F6F58" },
    { key: "hiddenGem", match: recommendations.hiddenGem, color: "#6D4C91" },
    { key: "lowBarrier", match: recommendations.lowBarrier, color: "#C85A32" },
  ];

  const boxX = isStory ? pad + 56 : 560;
  const boxW = isStory ? width - (pad + 56) * 2 : width - 560 - pad - 44;
  let boxY = isStory ? radarCy + radarR + 130 : cursorY + 75;
  const boxH = isStory ? 148 : 118;
  const gap = isStory ? 24 : 18;

  for (const item of tiers) {
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 24);
    ctx.fillStyle = "#FAF7F2";
    ctx.fill();
    ctx.strokeStyle = "#E3DCD0";
    ctx.lineWidth = 2;
    ctx.stroke();

    const scoreText = `${item.match.matchScore}%`;
    ctx.font = `800 ${isStory ? 32 : 26}px sans-serif`;
    const scoreWidth = ctx.measureText(scoreText).width;
    const maxNameWidth = Math.max(120, boxW - 56 - scoreWidth - 20);

    ctx.textAlign = "left";
    ctx.fillStyle = item.color;
    ctx.font = `800 ${isStory ? 24 : 20}px sans-serif`;
    ctx.fillText(
      dict.tiers[item.key].badge.toUpperCase(),
      boxX + 28,
      boxY + (isStory ? 46 : 38),
      boxW - 56
    );

    ctx.fillStyle = "#181C1A";
    ctx.font = `800 ${isStory ? 36 : 26}px sans-serif`;
    const fittedName = truncateCanvasText(
      ctx,
      getLocalizedText(item.match.hobby.name, state.lang),
      maxNameWidth
    );
    ctx.fillText(
      fittedName,
      boxX + 28,
      boxY + (isStory ? 104 : 84),
      maxNameWidth
    );

    ctx.textAlign = "right";
    ctx.fillStyle = "#181C1A";
    ctx.font = `800 ${isStory ? 32 : 26}px sans-serif`;
    ctx.fillText(
      scoreText,
      boxX + boxW - 28,
      boxY + (isStory ? 96 : 80)
    );

    boxY += boxH + gap;
  }

  // Watermark footer
  ctx.textAlign = "center";
  ctx.fillStyle = "#555F59";
  ctx.font = "700 26px sans-serif";
  ctx.fillText(dict.result.watermark, width / 2, height - pad - 42);

  const link = document.createElement("a");
  link.download = `hobby-persona-${persona.id}-${format}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function render() {
  syncLangControls();
  if (state.screen === "intro") {
    renderIntro();
  } else if (state.screen === "quiz") {
    renderQuiz();
  } else if (state.screen === "result") {
    renderResult();
  }
}

// Language switcher
langSelectEl.addEventListener("change", () => {
  const nextLang = resolveSupportedLocale(langSelectEl.value);
  if (nextLang === state.lang) return;
  state.lang = nextLang;
  if (state.screen === "result" && state.evaluation) {
    const rebuilt = evaluateFromQuery(state.evaluation.shareParams, {
      lang: state.lang,
      excludeHobbyIds: state.excludedIds,
    });
    if (rebuilt) {
      state.evaluation = rebuilt;
      window.history.replaceState(
        {},
        "",
        `/quiz/result?${buildResultQuery(rebuilt.shareParams, state.round)}`
      );
    }
  } else {
    const url = new URL(window.location.href);
    url.searchParams.set("lang", state.lang);
    window.history.replaceState({}, "", url);
  }
  render();
});

brandHomeEl.addEventListener("click", (e) => {
  e.preventDefault();
  clearAdvanceTimer();
  state.screen = "intro";
  state.questionIndex = 0;
  state.answers = {};
  state.evaluation = null;
  state.excludedIds = [];
  state.round = 0;
  window.history.replaceState({}, "", `/quiz?lang=${state.lang}`);
  render();
});

// Keyboard shortcuts during quiz
window.addEventListener("keydown", (e) => {
  if (state.screen !== "quiz") return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (
    e.target instanceof HTMLElement &&
    ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)
  ) {
    return;
  }
  const question = questions[state.questionIndex];
  const digit = Number(e.key);
  if (digit >= 1 && digit <= question.options.length) {
    selectOption(question.options[digit - 1].id);
  } else if (e.key === "Backspace" || e.key === "ArrowLeft") {
    goBack();
  }
});

// Boot: restore shared URL result directly if ?v=... is present!
function init() {
  const params = new URLSearchParams(window.location.search);
  const isResultRoute = window.location.pathname.startsWith("/quiz/result");
  const hasVectorParam = params.has("v");
  let invalidLink = false;

  if (window.location.search) {
    const restored = evaluateFromQuery(window.location.search);
    if (restored) {
      if (restored.lang) {
        state.lang = resolveSupportedLocale(restored.lang);
      }
      const parsedRound = parseRoundParam(params.get("p"));
      const targetRound = parsedRound ?? 0;
      const { evaluation, excludedIds, round } = evaluateAtRound(
        restored.score.traits,
        restored.score.constraints,
        state.lang,
        targetRound
      );
      state.evaluation = evaluation;
      state.excludedIds = excludedIds;
      state.round = round;
      state.screen = "result";
      if (parsedRound === null || round !== targetRound) {
        window.history.replaceState(
          {},
          "",
          `/quiz/result?${buildResultQuery(evaluation.shareParams, round)}`
        );
      }
    } else if (hasVectorParam || isResultRoute) {
      invalidLink = true;
      window.history.replaceState({}, "", `/quiz?lang=${state.lang}`);
    }
  } else if (isResultRoute) {
    invalidLink = true;
    window.history.replaceState({}, "", `/quiz?lang=${state.lang}`);
  }

  render();
  if (invalidLink) {
    showToast(getLocale(state.lang).result.invalidLinkToast);
  }
}

init();
