/* ==========================================================================
   Bet on Yourself — Client Application
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    HISTORY: 'boy_history_v1',
    FORECASTS: 'boy_forecasts_v1',
    THEME: 'boy_theme_v2',
    LOCAL_ROOMS: 'boy_rooms_v1',
    PLAYER_NAME: 'boy_player_name_v1',
  };

  const PLAYER_COLORS = [
    '#18181B', '#2563EB', '#15803D', '#B45309',
    '#9333EA', '#BE123C', '#0F766E', '#4F46E5',
  ];

  const SVG_ICONS = {
    check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="m8.5 12.5 2.3 2.3 4.7-5"/></svg>',
    cross: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
    clock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><polyline points="12 7.5 12 12 15 13.8"/></svg>',
  };

  const BINS = [
    { lo: 0.10, hi: 0.20, label: '10–19%' },
    { lo: 0.20, hi: 0.30, label: '20–29%' },
    { lo: 0.30, hi: 0.40, label: '30–39%' },
    { lo: 0.40, hi: 0.50, label: '40–49%' },
    { lo: 0.50, hi: 0.60, label: '50–59%' },
    { lo: 0.60, hi: 0.70, label: '60–69%' },
    { lo: 0.70, hi: 0.80, label: '70–79%' },
    { lo: 0.80, hi: 0.90, label: '80–89%' },
    { lo: 0.90, hi: 1.001, label: '90–99%' },
  ];

  const state = {
    activeView: 'solo',
    history: loadJSON(STORAGE_KEYS.HISTORY, []),
    forecasts: loadJSON(STORAGE_KEYS.FORECASTS, []),
    localRooms: loadJSON(STORAGE_KEYS.LOCAL_ROOMS, {}),

    solo: {
      module: 'mixed',
      seenQids: [],
      question: null,
      selectedAnswer: null,
      confidence: 65,
      resolved: false,
      loading: false,
    },

    huddle: {
      roster: ['Alex', 'Maya'],
      module: 'mixed',
      totalRounds: 5,
      blind: true,
      active: false,
      currentRound: 1,
      seenQids: [],
      question: null,
      turnIndex: 0,
      selectedAnswer: null,
      confidence: 65,
      submissions: [],
      standings: {},
      crowdRounds: [],
      revealed: false,
    },

    challenge: {
      code: randomLocalCode(),
      module: 'mixed',
      rounds: 5,
      entries: [],
      deck: [],
      activeIndex: 0,
      selectedAnswer: null,
      confidence: 65,
      collectedAnswers: [],
      playerName: localStorage.getItem(STORAGE_KEYS.PLAYER_NAME) || '',
    },
  };

  // -------------------- Helpers --------------------
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore
    }
  }

  function randomLocalCode() {
    const words = ['APEX', 'ORBIT', 'SIGNAL', 'PRISM', 'BAYES', 'SIGMA', 'VECTOR', 'NOVA'];
    const w = words[Math.floor(Math.random() * words.length)];
    const n = Math.floor(100 + Math.random() * 900);
    return `${w}-${n}`;
  }

  function brierScore(confProb, correct) {
    const o = correct ? 1.0 : 0.0;
    return Math.pow(confProb - o, 2);
  }

  function describeTendency(meanBrier, overconf, count) {
    if (count < 3 || meanBrier === null) {
      return {
        title: 'Warming up',
        summary: 'Play at least 3 rounds to see how your stated odds compare with reality.',
      };
    }
    const bias = overconf || 0;
    if (meanBrier <= 0.14 && Math.abs(bias) <= 0.08) {
      return {
        title: 'Sharp & calibrated',
        summary: 'High accuracy paired with well-sized confidence.',
      };
    }
    if (bias > 0.12) {
      return {
        title: 'Tends overconfident',
        summary: 'Your stated probabilities run higher than your actual hit rate.',
      };
    }
    if (bias < -0.12) {
      return {
        title: 'Tends cautious',
        summary: 'You get more answers right than your confidence bets suggest.',
      };
    }
    if (meanBrier <= 0.21) {
      return {
        title: 'Well calibrated',
        summary: 'Your hit rate closely tracks your stated odds across confidence bins.',
      };
    }
    return {
      title: 'Near baseline',
      summary: 'Close to the 0.25 coin-flip baseline — bet higher when you know it.',
    };
  }

  function computeStats(rounds) {
    const n = rounds.length;
    if (!n) {
      return {
        count: 0,
        meanBrier: null,
        accuracy: null,
        meanConf: null,
        overconfidence: null,
        archetype: describeTendency(null, null, 0),
        curve: BINS.map((b) => ({
          label: b.label,
          n: 0,
          stated: (b.lo + Math.min(1.0, b.hi)) / 2,
          actual: null,
        })),
        byModule: {},
      };
    }

    let sumBrier = 0;
    let hits = 0;
    let sumConf = 0;
    const byModule = {};

    for (const r of rounds) {
      const b = typeof r.brier === 'number' ? r.brier : brierScore(r.confidence, r.correct);
      sumBrier += b;
      if (r.correct) hits += 1;
      sumConf += r.confidence;
      const m = r.module || 'trivia';
      if (!byModule[m]) byModule[m] = { n: 0, hits: 0, sumBrier: 0 };
      byModule[m].n += 1;
      if (r.correct) byModule[m].hits += 1;
      byModule[m].sumBrier += b;
    }

    const meanBrier = sumBrier / n;
    const accuracy = hits / n;
    const meanConf = sumConf / n;
    const overconfidence = meanConf - accuracy;

    const curve = BINS.map((b) => {
      const inBin = rounds.filter((r) => r.confidence >= b.lo && r.confidence < b.hi);
      const midpoint = (b.lo + Math.min(1.0, b.hi)) / 2;
      if (!inBin.length) {
        return { label: b.label, n: 0, stated: midpoint, actual: null };
      }
      const stated = inBin.reduce((s, r) => s + r.confidence, 0) / inBin.length;
      const actual = inBin.filter((r) => r.correct).length / inBin.length;
      return { label: b.label, n: inBin.length, stated, actual };
    });

    return {
      count: n,
      meanBrier,
      accuracy,
      meanConf,
      overconfidence,
      archetype: describeTendency(meanBrier, overconfidence, n),
      curve,
      byModule,
    };
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  function prettyTopic(key) {
    const names = {
      mixed: 'All topics',
      trivia: 'Trivia',
      estimation: 'Estimation',
      diagnosis: 'Diagnosis',
      forecasting: 'Forecasting',
    };
    return names[key] || key;
  }

  // -------------------- Navigation & Theme --------------------
  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    if (viewName === 'stats') renderStatsView();
    if (viewName === 'forecasts') renderForecastsView();
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
    applyTheme(saved);
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      applyTheme(next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
    document.getElementById('iconMoon').classList.toggle('hidden', theme === 'dark');
    document.getElementById('iconSun').classList.toggle('hidden', theme === 'light');
  }

  function updateGlobalBadges() {
    const stats = computeStats(state.history);
    document.getElementById('navBrierBadge').textContent =
      stats.meanBrier !== null ? stats.meanBrier.toFixed(2) : '—';

    document.getElementById('soloKpiRounds').textContent = String(stats.count);
    document.getElementById('soloKpiAcc').textContent =
      stats.accuracy !== null ? `${Math.round(stats.accuracy * 100)}%` : '—';
    document.getElementById('soloKpiBrier').textContent =
      stats.meanBrier !== null ? stats.meanBrier.toFixed(3) : '—';
    document.getElementById('soloKpiRank').textContent = stats.archetype.title;

    const fcBadge = document.getElementById('navForecastCount');
    fcBadge.textContent = String(state.forecasts.length);
    fcBadge.classList.toggle('hidden', state.forecasts.length === 0);
  }

  // -------------------- Shared Answer Inputs --------------------
  function renderAnswerInputs(container, question, onSelect) {
    container.innerHTML = '';

    if (question.type === 'ForecastQuestion') {
      const wrap = document.createElement('div');
      wrap.className = 'binary-row';
      [
        { val: 'yes', label: 'Yes, it will happen', key: 'Y' },
        { val: 'no', label: "No, it won't happen", key: 'N' },
      ].forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        btn.dataset.val = opt.val;
        btn.innerHTML = `<span class="choice-key">${opt.key}</span><span>${escapeHTML(opt.label)}</span>`;
        btn.addEventListener('click', () => {
          wrap.querySelectorAll('.choice-btn').forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          onSelect(opt.val);
        });
        wrap.appendChild(btn);
      });
      container.appendChild(wrap);
      return;
    }

    if (Array.isArray(question.choices) && question.choices.length > 0) {
      const list = document.createElement('div');
      list.className = 'choices-list';
      question.choices.forEach((choiceText, idx) => {
        const val = idx + 1;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        btn.dataset.choice = String(val);
        btn.innerHTML = `<span class="choice-key">${val}</span><span>${escapeHTML(choiceText)}</span>`;
        btn.addEventListener('click', () => {
          list.querySelectorAll('.choice-btn').forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          onSelect(val);
        });
        list.appendChild(btn);
      });
      container.appendChild(list);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'estimate-wrap';
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.className = 'numeric-input';
    input.placeholder = 'Type an estimate (e.g. 206, 8.3, 100k)…';
    input.addEventListener('input', () => {
      const v = input.value.trim();
      onSelect(v.length > 0 ? v : null);
    });
    const note = document.createElement('p');
    note.className = 'helper-note';
    const tolPct = question.tolerance ? Math.round(question.tolerance * 100) : 15;
    note.textContent = `Counts as right if within ±${tolPct}% of the true figure.`;
    wrap.appendChild(input);
    wrap.appendChild(note);
    container.appendChild(wrap);
    setTimeout(() => input.focus(), 30);
  }

  // -------------------- Confidence Ghost Mascot --------------------
  // A little ghost that lives on the slider and reacts to your bet level.
  // Mood tiers: scared (10-29%), unsure (30-49%), chill (50-69%),
  //             focused (70-84%), sweating (85-99%)
  //
  // Interactions: click for advice, drag to adjust confidence, hover for quip,
  //               double-click for surprise animation

  const GHOST_QUIPS = {
    scared: ["Are you sure you even know?", "It's okay to admit uncertainty", "That's a very humble bet"],
    unsure: ["Playing it safe, huh?", "Hedging your bets wisely", "Could go either way"],
    chill: ["Balanced confidence", "In the sweet spot", "Realistic and grounded"],
    focused: ["That's a strong stance", "You seem pretty sure", "Confident but not reckless"],
    sweating: ["Very bold call!", "Watch out for overconfidence", "Are you *that* certain?"],
  };

  const GHOST_ADVICE = {
    scared: "Betting this low means you don't know — but make sure you're not just being too cautious. If you actually have a strong hunch, trust it.",
    unsure: "Mid-range bets are safe, but remember: the goal is to match your stated probability to your actual hit rate, not just hedge everything.",
    chill: "This is the calibration sweet spot for most questions. You're being realistic about your knowledge.",
    focused: "High confidence is great when you genuinely know the answer. Just make sure you're not overestimating.",
    sweating: "Betting above 85% means you're almost certain. If you're wrong, your Brier score will spike. Only go here if you really, truly know it.",
  };

  function ghostSVG(pct, interactionState = null) {
    // Position ghost along the track: 0% = left, 100% = right
    const t = (pct - 10) / 89; // normalised 0→1 over [10, 99]
    const leftPct = (t * 100).toFixed(1);

    let mood, bodyColor, eyeL, eyeR, mouth, extras = '';
    
    // Override mood for special interaction states
    if (interactionState === 'celebrate') {
      mood = 'celebrate';
      bodyColor = '#D4F4DD';
      eyeL = `<path d="M8 12 L12 14 L8 16" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
      eyeR = `<path d="M24 12 L20 14 L24 16" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
      mouth = `<path d="M11 20 Q16 25 21 20" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
      extras = `
        <circle cx="6" cy="8" r="1.5" fill="#FDE68A"><animate attributeName="opacity" values="0;1;0" dur="0.6s" repeatCount="indefinite"/></circle>
        <circle cx="26" cy="8" r="1.5" fill="#FDE68A"><animate attributeName="opacity" values="1;0;1" dur="0.6s" repeatCount="indefinite"/></circle>
        <animateTransform attributeName="transform" type="translate" values="0,0;0,-2;0,0" dur="0.4s" repeatCount="indefinite"/>
      `;
    } else if (interactionState === 'sulk') {
      mood = 'sulk';
      bodyColor = '#C8C8D8';
      eyeL = `<ellipse cx="10" cy="15" rx="2" ry="1.5" fill="#18181B"/>
               <path d="M8 11 Q10 10 12 11" stroke="#18181B" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
      eyeR = `<ellipse cx="22" cy="15" rx="2" ry="1.5" fill="#18181B"/>
               <path d="M20 11 Q22 10 24 11" stroke="#18181B" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
      mouth = `<path d="M12 21 Q16 19 20 21" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
      // Single tear
      extras = `<ellipse cx="24" cy="17" rx="1" ry="1.5" fill="#7DD3FC" opacity="0.8"/>`;
    } else if (interactionState === 'party') {
      // Easter egg: party mode
      mood = 'party';
      bodyColor = '#FFD6E8';
      eyeL = `<circle cx="10" cy="13" r="2.5" fill="#18181B"/>
               <circle cx="10.5" cy="12.5" r="1" fill="white"/>`;
      eyeR = `<circle cx="22" cy="13" r="2.5" fill="#18181B"/>
               <circle cx="22.5" cy="12.5" r="1" fill="white"/>`;
      mouth = `<ellipse cx="16" cy="20" rx="4" ry="2.5" fill="#18181B"/>`;
      extras = `
        <circle cx="6" cy="6" r="2" fill="#FDE68A"><animate attributeName="r" values="1.5;2.5;1.5" dur="0.3s" repeatCount="indefinite"/></circle>
        <circle cx="26" cy="6" r="2" fill="#A5F3FC"><animate attributeName="r" values="2.5;1.5;2.5" dur="0.3s" repeatCount="indefinite"/></circle>
        <circle cx="16" cy="2" r="1.8" fill="#FCA5A5"><animate attributeName="r" values="1.3;2.3;1.3" dur="0.35s" repeatCount="indefinite"/></circle>
        <animateTransform attributeName="transform" type="rotate" values="0 16 18;10 16 18;-10 16 18;0 16 18" dur="0.5s" repeatCount="indefinite"/>
      `;
    } else if (pct <= 29) {
      // Scared — pale, wide eyes, wavy bottom, shaking
      mood = 'scared';
      bodyColor = '#C8D8F0';
      eyeL = `<ellipse cx="10" cy="13" rx="3" ry="3.5" fill="#18181B"/>
               <circle cx="11" cy="12" r="1" fill="white"/>`;
      eyeR = `<ellipse cx="22" cy="13" rx="3" ry="3.5" fill="#18181B"/>
               <circle cx="23" cy="12" r="1" fill="white"/>`;
      mouth = `<path d="M12 20 Q16 18 20 20" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
      extras = `<animateTransform attributeName="transform" type="translate" values="0,0;-1,0;1,0;0,0" dur="0.25s" repeatCount="indefinite"/>`;
    } else if (pct <= 49) {
      // Unsure — slightly blue, tilted eyes, flat mouth
      mood = 'unsure';
      bodyColor = '#D6E8D0';
      eyeL = `<ellipse cx="10" cy="13" rx="2.5" ry="2" fill="#18181B"/>
               <circle cx="10.8" cy="12.3" r="0.8" fill="white"/>`;
      eyeR = `<ellipse cx="22" cy="13" rx="2.5" ry="2" fill="#18181B"/>
               <circle cx="22.8" cy="12.3" r="0.8" fill="white"/>`;
      mouth = `<path d="M12 19.5 Q16 20.5 20 19.5" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
    } else if (pct <= 69) {
      // Chill — warm cream, happy half-smile
      mood = 'chill';
      bodyColor = '#F5F0E8';
      eyeL = `<ellipse cx="10" cy="13" rx="2.5" ry="2.5" fill="#18181B"/>
               <circle cx="10.8" cy="12.3" r="0.9" fill="white"/>`;
      eyeR = `<ellipse cx="22" cy="13" rx="2.5" ry="2.5" fill="#18181B"/>
               <circle cx="22.8" cy="12.3" r="0.9" fill="white"/>`;
      mouth = `<path d="M12 19 Q16 22 20 19" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
    } else if (pct <= 84) {
      // Focused — green tint, determined brow lines, firm mouth
      mood = 'focused';
      bodyColor = '#D4EDD4';
      eyeL = `<ellipse cx="10" cy="13.5" rx="2.5" ry="2" fill="#18181B"/>
               <circle cx="10.8" cy="12.8" r="0.9" fill="white"/>
               <path d="M7.5 10.5 Q10 11.5 12.5 10.5" stroke="#18181B" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
      eyeR = `<ellipse cx="22" cy="13.5" rx="2.5" ry="2" fill="#18181B"/>
               <circle cx="22.8" cy="12.8" r="0.9" fill="white"/>
               <path d="M19.5 10.5 Q22 11.5 24.5 10.5" stroke="#18181B" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
      mouth = `<path d="M13 20 Q16 21.5 19 20" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
    } else {
      // Sweating — amber/red tint, wide panicked eyes, sweat drop, overconfidence wiggle
      mood = 'sweating';
      bodyColor = '#FDDCB5';
      eyeL = `<ellipse cx="10" cy="12.5" rx="3" ry="3.2" fill="#18181B"/>
               <circle cx="11" cy="11.5" r="1.1" fill="white"/>`;
      eyeR = `<ellipse cx="22" cy="12.5" rx="3" ry="3.2" fill="#18181B"/>
               <circle cx="23" cy="11.5" r="1.1" fill="white"/>`;
      mouth = `<path d="M12 20.5 Q16 17.5 20 20.5" stroke="#18181B" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
      // Sweat drops
      extras = `
        <ellipse cx="26" cy="11" rx="1.5" ry="2" fill="#7DD3FC" opacity="0.85"/>
        <ellipse cx="28" cy="15" rx="1.2" ry="1.6" fill="#7DD3FC" opacity="0.65"/>
        <animateTransform attributeName="transform" type="rotate"
          values="0 16 18; 2 16 18; -2 16 18; 1 16 18; 0 16 18"
          dur="0.4s" repeatCount="indefinite"/>
      `;
    }

    // Ghost body path: rounded head + wavy skirt hem
    const bodyPath = pct <= 29
      ? 'M4 18 Q4 4 16 4 Q28 4 28 18 Q28 24 25 22 Q22 24 20 22 Q18 24 16 22 Q14 24 12 22 Q10 24 7 22 Q4 24 4 18Z'
      : 'M4 18 Q4 4 16 4 Q28 4 28 18 Q28 23 25 21.5 Q22 23 20 21.5 Q18 23 16 21.5 Q14 23 12 21.5 Q10 23 7 21.5 Q4 23 4 18Z';

    const quips = GHOST_QUIPS[mood] || [];
    const quip = quips[Math.floor(Math.random() * quips.length)] || '';

    return `
      <div class="conf-ghost conf-ghost--${mood}" 
           style="left:calc(${leftPct}% - 18px)" 
           role="img" 
           aria-label="Confidence mascot: ${mood}"
           data-mood="${mood}"
           data-pct="${pct}"
           title="${quip}">
        <svg width="36" height="36" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
          <g>
            ${extras}
            <path d="${bodyPath}" fill="${bodyColor}" stroke="var(--border-strong)" stroke-width="1.2"/>
            ${eyeL}
            ${eyeR}
            ${mouth}
          </g>
        </svg>
      </div>`;
  }

  function updateConfidenceGhost(wrapperId, pct, interactionState = null) {
    const wrap = document.getElementById(wrapperId);
    if (!wrap) return;
    wrap.innerHTML = ghostSVG(pct, interactionState);
    attachGhostInteractions(wrapperId);
  }

  function attachGhostInteractions(wrapperId) {
    const wrap = document.getElementById(wrapperId);
    if (!wrap) return;
    const ghost = wrap.querySelector('.conf-ghost');
    if (!ghost) return;

    // Click: show advice modal
    ghost.addEventListener('click', (e) => {
      if (e.detail === 1) {
        // Single click
        setTimeout(() => {
          if (!ghost.dataset.doubleClicked) {
            showGhostAdvice(ghost.dataset.mood);
          }
          ghost.dataset.doubleClicked = '';
        }, 250);
      }
    });

    // Double-click: party mode
    let dblClickTimer = null;
    ghost.addEventListener('dblclick', () => {
      ghost.dataset.doubleClicked = 'true';
      clearTimeout(dblClickTimer);
      triggerPartyMode(wrapperId);
    });

    // Drag to adjust confidence
    let isDragging = false;
    ghost.addEventListener('mousedown', (e) => {
      isDragging = true;
      ghost.style.cursor = 'grabbing';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const rect = wrap.getBoundingClientRect();
      const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
      const pctNorm = x / rect.width; // 0→1
      const newPct = Math.round(10 + pctNorm * 89); // 10→99
      updateConfidenceForWrapper(wrapperId, newPct);
    });

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        ghost.style.cursor = 'pointer';
      }
    });

    ghost.style.cursor = 'pointer';
  }

  function updateConfidenceForWrapper(wrapperId, pct) {
    // Update the confidence for the correct mode (solo/huddle/challenge)
    if (wrapperId === 'soloGhostWrap') {
      setSoloConfidence(pct);
    } else if (wrapperId === 'huddleGhostWrap') {
      setHuddleConfidence(pct);
    } else if (wrapperId === 'challengeGhostWrap') {
      setChallengeConfidence(pct);
    }
  }

  function showGhostAdvice(mood) {
    const advice = GHOST_ADVICE[mood] || "Keep calibrating!";
    showToast(advice);
  }

  function triggerOverconfidenceAnimation(wrapperId) {
    const wrap = document.getElementById(wrapperId);
    if (!wrap) return;
    const ghost = wrap.querySelector('.conf-ghost');
    if (!ghost) return;
    ghost.classList.add('conf-ghost--bonk');
    ghost.addEventListener('animationend', () => ghost.classList.remove('conf-ghost--bonk'), { once: true });
  }

  function triggerCelebrationAnimation(wrapperId, pct) {
    updateConfidenceGhost(wrapperId, pct, 'celebrate');
    setTimeout(() => updateConfidenceGhost(wrapperId, pct), 2000);
  }

  function triggerSulkAnimation(wrapperId, pct) {
    updateConfidenceGhost(wrapperId, pct, 'sulk');
    setTimeout(() => updateConfidenceGhost(wrapperId, pct), 2000);
  }

  function triggerPartyMode(wrapperId) {
    const wrap = document.getElementById(wrapperId);
    if (!wrap) return;
    const ghost = wrap.querySelector('.conf-ghost');
    if (!ghost) return;
    const pct = parseInt(ghost.dataset.pct) || 65;
    updateConfidenceGhost(wrapperId, pct, 'party');
    setTimeout(() => updateConfidenceGhost(wrapperId, pct), 3000);
  }

  // -------------------- SOLO PLAY --------------------
  function initSoloMode() {
    document.querySelectorAll('.topic-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.topic-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        state.solo.module = pill.dataset.module;
        loadSoloQuestion();
      });
    });

    const slider = document.getElementById('soloConfSlider');
    slider.addEventListener('input', () => setSoloConfidence(Number(slider.value)));

    document.querySelectorAll('#soloBetPanel .step-btn').forEach((btn) => {
      btn.addEventListener('click', () => setSoloConfidence(Number(btn.dataset.conf)));
    });

    document.getElementById('soloSkipBtn').addEventListener('click', () => loadSoloQuestion());
    document.getElementById('soloSubmitBtn').addEventListener('click', submitSoloBet);
    document.getElementById('soloNextBtn').addEventListener('click', () => loadSoloQuestion());

    setSoloConfidence(65);
    loadSoloQuestion();
  }

  function ghostMoodLabel(pct) {
    if (pct <= 20) return { label: 'spooked', color: '#93C5FD' };
    if (pct <= 40) return { label: 'unsure', color: '#6EE7B7' };
    if (pct <= 65) return { label: 'chill', color: '#A3A3A3' };
    if (pct <= 84) return { label: 'focused', color: '#86EFAC' };
    return { label: 'sweating', color: '#FCA5A5' };
  }

  function setSoloConfidence(pct) {
    state.solo.confidence = pct;
    document.getElementById('soloConfSlider').value = String(pct);
    const mood = ghostMoodLabel(pct);
    document.getElementById('soloConfReadout').textContent = `${pct}%`;
    // Update or create mood chip
    let moodChip = document.getElementById('soloMoodChip');
    if (!moodChip) {
      const row = document.getElementById('soloBetPanel').querySelector('.bet-label-row');
      moodChip = document.createElement('span');
      moodChip.id = 'soloMoodChip';
      moodChip.className = 'ghost-mood-chip';
      row.insertBefore(moodChip, row.lastElementChild);
    }
    moodChip.textContent = mood.label;
    moodChip.style.setProperty('--chip-color', mood.color);
    document.querySelectorAll('#soloBetPanel .step-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.conf) === pct);
    });
    const p = pct / 100;
    document.getElementById('soloPreviewRight').textContent = brierScore(p, true).toFixed(3);
    document.getElementById('soloPreviewWrong').textContent = brierScore(p, false).toFixed(3);
    updateConfidenceGhost('soloGhostWrap', pct);
  }

  async function loadSoloQuestion() {
    if (state.solo.loading) return;
    state.solo.loading = true;
    state.solo.resolved = false;
    state.solo.selectedAnswer = null;

    document.getElementById('soloSubmitBtn').disabled = true;
    document.getElementById('soloBetPanel').classList.remove('hidden');
    document.getElementById('soloResolutionPanel').classList.add('hidden');
    document.getElementById('soloQPrompt').textContent = 'Loading question…';

    try {
      const excludeParam = state.solo.seenQids.slice(-30).join(',');
      const q = await apiFetch(
        `/api/question?module=${encodeURIComponent(state.solo.module)}&exclude=${encodeURIComponent(excludeParam)}`
      );
      state.solo.question = q;
      state.solo.seenQids.push(q.qid);

      document.getElementById('soloQModule').textContent = prettyTopic(q.module || state.solo.module);
      document.getElementById('soloQPrompt').textContent = q.clean_prompt || q.prompt;
      document.getElementById('soloDomainPrompt').textContent =
        q.domain_prompt || 'How sure are you?';

      const tolEl = document.getElementById('soloQTolerance');
      if (q.tolerance) {
        tolEl.textContent = `±${Math.round(q.tolerance * 100)}% margin`;
        tolEl.classList.remove('hidden');
      } else {
        tolEl.classList.add('hidden');
      }

      const resEl = document.getElementById('soloQResolveBy');
      if (q.resolve_by) {
        resEl.textContent = `By ${q.resolve_by}`;
        resEl.classList.remove('hidden');
      } else {
        resEl.classList.add('hidden');
      }

      document.getElementById('soloSubmitLabel').textContent =
        q.type === 'ForecastQuestion' ? 'Save forecast' : 'Lock in bet';

      const submitBtn = document.getElementById('soloSubmitBtn');
      renderAnswerInputs(document.getElementById('soloAnswerZone'), q, (ans) => {
        state.solo.selectedAnswer = ans;
        submitBtn.disabled = ans === null || ans === '';
      });
    } catch (err) {
      document.getElementById('soloQPrompt').textContent = `Unable to load question (${err.message}).`;
    } finally {
      state.solo.loading = false;
    }
  }

  async function submitSoloBet() {
    const q = state.solo.question;
    if (!q || state.solo.selectedAnswer === null || state.solo.resolved) return;

    const confProb = state.solo.confidence / 100;

    if (q.type === 'ForecastQuestion') {
      const predYes = state.solo.selectedAnswer === 'yes';
      const item = {
        id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        qid: q.qid,
        prompt: q.prompt,
        resolve_by: q.resolve_by || 'Future',
        prediction: predYes,
        confidence: confProb,
      };
      state.forecasts.unshift(item);
      saveJSON(STORAGE_KEYS.FORECASTS, state.forecasts);
      updateGlobalBadges();

      state.solo.resolved = true;
      document.getElementById('soloBetPanel').classList.add('hidden');
      const resPanel = document.getElementById('soloResolutionPanel');
      resPanel.classList.remove('hidden');

      const banner = document.getElementById('soloVerdictBanner');
      banner.className = 'result-banner pending';
      document.getElementById('soloVerdictIcon').innerHTML = SVG_ICONS.clock;
      document.getElementById('soloVerdictTag').textContent = 'Forecast saved';
      document.getElementById('soloVerdictHeadline').textContent =
        `${predYes ? 'Yes' : 'No'} at ${state.solo.confidence}% confidence`;
      document.getElementById('soloRoundBrier').textContent = 'Pending';
      document.getElementById('soloRefAnswer').textContent = `Resolves ${item.resolve_by}`;
      document.getElementById('soloExplanation').textContent =
        'Mark the outcome in the Forecasts tab once it happens to score this round.';
      return;
    }

    try {
      document.getElementById('soloSubmitBtn').disabled = true;
      const scored = await apiFetch('/api/score', {
        method: 'POST',
        body: JSON.stringify({
          qid: q.qid,
          answer: state.solo.selectedAnswer,
          confidence: confProb,
        }),
      });

      state.solo.resolved = true;
      state.history.push({
        qid: q.qid,
        prompt: q.clean_prompt || q.prompt,
        module: scored.module,
        confidence: scored.confidence,
        correct: scored.correct,
        brier: scored.brier,
        ts: Date.now(),
      });
      saveJSON(STORAGE_KEYS.HISTORY, state.history);
      updateGlobalBadges();

      document.querySelectorAll('#soloAnswerZone .choice-btn').forEach((btn) => {
        btn.disabled = true;
        const txt = btn.querySelector('span:last-child').textContent;
        if (txt === scored.reference_answer) {
          btn.classList.add('correct-choice');
        } else if (btn.classList.contains('selected') && !scored.correct) {
          btn.classList.add('wrong-choice');
        }
      });
      const numInput = document.querySelector('#soloAnswerZone .numeric-input');
      if (numInput) numInput.disabled = true;

      document.getElementById('soloBetPanel').classList.add('hidden');
      document.getElementById('soloResolutionPanel').classList.remove('hidden');

      const banner = document.getElementById('soloVerdictBanner');
      banner.className = `result-banner ${scored.correct ? 'win' : 'loss'}`;
      document.getElementById('soloVerdictIcon').innerHTML = scored.correct ? SVG_ICONS.check : SVG_ICONS.cross;
      document.getElementById('soloVerdictTag').textContent = scored.correct ? 'Correct' : 'Incorrect';
      document.getElementById('soloVerdictHeadline').textContent =
        `You bet ${state.solo.confidence}% on ${scored.formatted_answer}`;
      document.getElementById('soloRoundBrier').textContent = scored.brier.toFixed(3);
      document.getElementById('soloRefAnswer').textContent = scored.reference_answer;
      document.getElementById('soloExplanation').textContent = scored.explanation || '';

      // Trigger overconfidence animation if you bet ≥85% and got it wrong
      if (!scored.correct && state.solo.confidence >= 85) {
        triggerOverconfidenceAnimation('soloGhostWrap');
      }
      // Celebrate on a correct answer, sulk on wrong (subtler than overconfidence bonk)
      if (scored.correct) {
        triggerCelebrationAnimation('soloGhostWrap', state.solo.confidence);
      } else if (state.solo.confidence < 85) {
        triggerSulkAnimation('soloGhostWrap', state.solo.confidence);
      }
    } catch (err) {
      showToast(err.message);
      document.getElementById('soloSubmitBtn').disabled = false;
    }
  }

  // -------------------- TEAM MODE --------------------
  function initTeamMode() {
    document.querySelectorAll('.switch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.switch-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.teammode;
        document.getElementById('teamHuddleContainer').classList.toggle('hidden', mode !== 'huddle');
        document.getElementById('teamChallengeContainer').classList.toggle('hidden', mode !== 'challenge');
      });
    });

    renderHuddleRoster();

    const addPlayer = () => {
      const inp = document.getElementById('huddlePlayerInput');
      const name = inp.value.trim();
      if (!name) return;
      if (state.huddle.roster.length >= 8) {
        showToast('Up to 8 players supported.');
        return;
      }
      if (state.huddle.roster.some((p) => p.toLowerCase() === name.toLowerCase())) {
        showToast('Name already added.');
        return;
      }
      state.huddle.roster.push(name);
      inp.value = '';
      renderHuddleRoster();
    };

    document.getElementById('huddleAddPlayerBtn').addEventListener('click', addPlayer);
    document.getElementById('huddlePlayerInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addPlayer();
      }
    });

    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.preset;
        if (p === 'duel') state.huddle.roster = ['Team A', 'Team B'];
        if (p === 'trio') state.huddle.roster = ['Alex', 'Maya', 'Sam'];
        if (p === 'squad') state.huddle.roster = ['Alex', 'Maya', 'Sam', 'Jordan'];
        renderHuddleRoster();
      });
    });

    document.getElementById('huddleStartBtn').addEventListener('click', startHuddleMatch);
    document.getElementById('huddleEndEarlyBtn').addEventListener('click', showHuddleSummary);
    document.getElementById('huddleRematchBtn').addEventListener('click', startHuddleMatch);
    document.getElementById('huddleNewSetupBtn').addEventListener('click', () => {
      state.huddle.active = false;
      document.getElementById('huddleSummaryCard').classList.add('hidden');
      document.getElementById('huddleMatchArea').classList.add('hidden');
      document.getElementById('huddleSetupCard').classList.remove('hidden');
    });

    const hSlider = document.getElementById('huddleConfSlider');
    hSlider.addEventListener('input', () => setHuddleConfidence(Number(hSlider.value)));
    document.querySelectorAll('#huddlePresetRow .step-btn').forEach((btn) => {
      btn.addEventListener('click', () => setHuddleConfidence(Number(btn.dataset.conf)));
    });
    document.getElementById('huddleLockBtn').addEventListener('click', lockHuddleTurn);
    document.getElementById('huddleNextRoundBtn').addEventListener('click', advanceHuddleRound);

    setHuddleConfidence(65);

    initRemoteChallenge();
  }

  function renderHuddleRoster() {
    const wrap = document.getElementById('huddleRosterList');
    wrap.innerHTML = '';
    state.huddle.roster.forEach((name, idx) => {
      const tag = document.createElement('span');
      tag.className = 'roster-tag';
      const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
      tag.innerHTML = `
        <span class="dot" style="background:${color}"></span>
        <span>${escapeHTML(name)}</span>
        ${state.huddle.roster.length > 2 ? `<button type="button" class="tag-remove" aria-label="Remove ${escapeHTML(name)}">&times;</button>` : ''}
      `;
      const rm = tag.querySelector('.tag-remove');
      if (rm) {
        rm.addEventListener('click', () => {
          state.huddle.roster.splice(idx, 1);
          renderHuddleRoster();
        });
      }
      wrap.appendChild(tag);
    });
  }

  function setHuddleConfidence(pct) {
    state.huddle.confidence = pct;
    document.getElementById('huddleConfSlider').value = String(pct);
    const mood = ghostMoodLabel(pct);
    document.getElementById('huddleConfReadout').textContent = `${pct}%`;
    // Update or create mood chip
    let moodChip = document.getElementById('huddleMoodChip');
    if (!moodChip) {
      const row = document.getElementById('huddleBetPanel').querySelector('.bet-label-row');
      moodChip = document.createElement('span');
      moodChip.id = 'huddleMoodChip';
      moodChip.className = 'ghost-mood-chip';
      row.insertBefore(moodChip, row.lastElementChild);
    }
    moodChip.textContent = mood.label;
    moodChip.style.setProperty('--chip-color', mood.color);
    document.querySelectorAll('#huddlePresetRow .step-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.conf) === pct);
    });
    updateConfidenceGhost('huddleGhostWrap', pct);
  }

  async function startHuddleMatch() {
    if (state.huddle.roster.length < 2) {
      showToast('Add at least 2 players to start.');
      return;
    }
    state.huddle.module = document.getElementById('huddleModuleSelect').value;
    state.huddle.totalRounds = Number(document.getElementById('huddleRoundsSelect').value) || 5;
    state.huddle.blind = document.getElementById('huddleBlindToggle').checked;
    state.huddle.active = true;
    state.huddle.currentRound = 1;
    state.huddle.seenQids = [];
    state.huddle.standings = {};
    state.huddle.roster.forEach((p) => {
      state.huddle.standings[p] = { rounds: [] };
    });
    state.huddle.crowdRounds = [];

    document.getElementById('huddleSetupCard').classList.add('hidden');
    document.getElementById('huddleSummaryCard').classList.add('hidden');
    document.getElementById('huddleMatchArea').classList.remove('hidden');

    renderHuddleStandings();
    await loadHuddleQuestion();
  }

  async function loadHuddleQuestion() {
    state.huddle.turnIndex = 0;
    state.huddle.submissions = [];
    state.huddle.revealed = false;

    document.getElementById('huddleRoundPill').textContent =
      `Round ${state.huddle.currentRound} / ${state.huddle.totalRounds}`;
    document.getElementById('huddleRevealPanel').classList.add('hidden');
    document.getElementById('huddleTurnBanner').classList.remove('hidden');
    document.getElementById('huddleAnswerZone').classList.remove('hidden');
    document.getElementById('huddleBetPanel').classList.remove('hidden');

    try {
      const excl = state.huddle.seenQids.join(',');
      const q = await apiFetch(
        `/api/question?module=${encodeURIComponent(state.huddle.module)}&exclude=${encodeURIComponent(excl)}`
      );
      state.huddle.question = q;
      state.huddle.seenQids.push(q.qid);

      document.getElementById('huddleQModule').textContent = prettyTopic(q.module || state.huddle.module);
      document.getElementById('huddleQPrompt').textContent = q.clean_prompt || q.prompt;
      document.getElementById('huddleDomainPrompt').textContent = q.domain_prompt || 'Confidence';

      const tolEl = document.getElementById('huddleQTolerance');
      if (q.tolerance) {
        tolEl.textContent = `±${Math.round(q.tolerance * 100)}% margin`;
        tolEl.classList.remove('hidden');
      } else {
        tolEl.classList.add('hidden');
      }

      prepareHuddleTurnUI();
    } catch (err) {
      showToast(err.message);
    }
  }

  function prepareHuddleTurnUI() {
    const idx = state.huddle.turnIndex;
    const player = state.huddle.roster[idx];
    const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];

    state.huddle.selectedAnswer = null;
    setHuddleConfidence(65);
    const lockBtn = document.getElementById('huddleLockBtn');
    lockBtn.disabled = true;
    lockBtn.textContent =
      idx + 1 < state.huddle.roster.length ? `Lock in (${player})` : 'Lock in & reveal';

    document.getElementById('huddleActiveDot').style.background = color;
    document.getElementById('huddleActivePlayerName').textContent =
      `${player}'s turn (${idx + 1} of ${state.huddle.roster.length})`;
    document.getElementById('huddleBlindHint').textContent = state.huddle.blind
      ? 'Selection clears for the next player'
      : 'Open discussion mode';

    document.getElementById('huddleTurnDots').innerHTML = state.huddle.roster
      .map((_, i) => {
        const cls = i < idx ? 'done' : i === idx ? 'current' : '';
        return `<span class="step-dot ${cls}"></span>`;
      })
      .join('');

    renderAnswerInputs(document.getElementById('huddleAnswerZone'), state.huddle.question, (ans) => {
      state.huddle.selectedAnswer = ans;
      lockBtn.disabled = ans === null || ans === '';
    });
  }

  async function lockHuddleTurn() {
    if (state.huddle.selectedAnswer === null) return;
    const player = state.huddle.roster[state.huddle.turnIndex];
    state.huddle.submissions.push({
      player,
      answer: state.huddle.selectedAnswer,
      confidence: state.huddle.confidence / 100,
    });

    if (state.huddle.turnIndex + 1 < state.huddle.roster.length) {
      state.huddle.turnIndex += 1;
      prepareHuddleTurnUI();
      return;
    }

    document.getElementById('huddleLockBtn').disabled = true;
    try {
      const outcome = await apiFetch('/api/team/score-round', {
        method: 'POST',
        body: JSON.stringify({
          qid: state.huddle.question.qid,
          submissions: state.huddle.submissions,
        }),
      });
      renderHuddleReveal(outcome);
    } catch (err) {
      showToast(err.message);
      document.getElementById('huddleLockBtn').disabled = false;
    }
  }

  function renderHuddleReveal(outcome) {
    state.huddle.revealed = true;

    outcome.players.forEach((pr) => {
      if (!state.huddle.standings[pr.player]) state.huddle.standings[pr.player] = { rounds: [] };
      state.huddle.standings[pr.player].rounds.push({
        confidence: pr.confidence,
        correct: pr.correct,
        brier: pr.brier,
      });
    });

    state.huddle.crowdRounds.push({
      confidence: outcome.crowd.confidence,
      correct: outcome.crowd.correct,
      brier: outcome.crowd.brier,
    });

    document.getElementById('huddleTurnBanner').classList.add('hidden');
    document.getElementById('huddleAnswerZone').classList.add('hidden');
    document.getElementById('huddleBetPanel').classList.add('hidden');
    document.getElementById('huddleRevealPanel').classList.remove('hidden');

    document.getElementById('huddleRefAnswer').textContent = outcome.reference_answer;
    document.getElementById('huddleExplanation').textContent = outcome.explanation || '';

    const c = outcome.crowd;
    document.getElementById('huddleCrowdHeadline').textContent =
      `Group consensus: ${c.formatted_answer} (${Math.round(c.confidence * 100)}%)`;
    document.getElementById('huddleCrowdBrier').textContent = `Brier ${c.brier.toFixed(3)}`;
    const adv = c.advantage;
    document.getElementById('huddleCrowdDetail').textContent =
      adv >= 0
        ? `Pooled picks beat the individual average (${outcome.mean_individual_brier.toFixed(3)}) by ${adv.toFixed(3)}.`
        : `Individual average (${outcome.mean_individual_brier.toFixed(3)}) edged out the group pool by ${Math.abs(adv).toFixed(3)}.`;

    document.getElementById('huddlePlayerResults').innerHTML = outcome.players
      .map((pr) => {
        const isBest = outcome.mvp_players.includes(pr.player);
        const idx = state.huddle.roster.indexOf(pr.player);
        const color = PLAYER_COLORS[(idx >= 0 ? idx : 0) % PLAYER_COLORS.length];
        return `
          <div class="p-card ${isBest ? 'best' : ''}">
            <div class="p-card-head">
              <span><span class="dot" style="background:${color}"></span> ${escapeHTML(pr.player)}</span>
              ${isBest ? '<span class="best-pill">Best</span>' : ''}
            </div>
            <div style="color:var(--muted)">${escapeHTML(pr.formatted_answer)} &middot; ${Math.round(pr.confidence * 100)}%</div>
            <div class="mono" style="margin-top:0.2rem;color:${pr.correct ? 'var(--green)' : 'var(--red)'}">
              ${pr.correct ? 'Right' : 'Wrong'} &middot; ${pr.brier.toFixed(3)}
            </div>
          </div>
        `;
      })
      .join('');

    document.getElementById('huddleNextRoundBtn').textContent =
      state.huddle.currentRound >= state.huddle.totalRounds
        ? 'See final standings →'
        : `Round ${state.huddle.currentRound + 1} →`;

    renderHuddleStandings();
  }

  function getSortedHuddleBoard() {
    return state.huddle.roster
      .map((name, idx) => {
        const rs = state.huddle.standings[name]?.rounds || [];
        const st = computeStats(rs);
        return {
          name,
          color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
          rounds: st.count,
          meanBrier: st.meanBrier,
          accuracy: st.accuracy,
          archetype: st.archetype,
        };
      })
      .sort((a, b) => {
        if (a.meanBrier === null && b.meanBrier === null) return 0;
        if (a.meanBrier === null) return 1;
        if (b.meanBrier === null) return -1;
        return a.meanBrier - b.meanBrier;
      });
  }

  function renderHuddleStandings() {
    const board = getSortedHuddleBoard();
    document.getElementById('huddleStandingsList').innerHTML = board
      .map(
        (row, i) => `
        <div class="table-row">
          <div>
            <span class="rank-num mono">${i + 1}.</span>
            <span class="dot" style="background:${row.color}"></span>
            <strong>${escapeHTML(row.name)}</strong>
          </div>
          <span class="mono">${row.meanBrier !== null ? row.meanBrier.toFixed(3) : '—'}</span>
        </div>
      `
      )
      .join('');

    const crowdSt = computeStats(state.huddle.crowdRounds);
    document.getElementById('huddleCrowdMeanBrier').textContent =
      crowdSt.meanBrier !== null ? crowdSt.meanBrier.toFixed(3) : '—';
  }

  function advanceHuddleRound() {
    if (state.huddle.currentRound >= state.huddle.totalRounds) {
      showHuddleSummary();
      return;
    }
    state.huddle.currentRound += 1;
    loadHuddleQuestion();
  }

  function showHuddleSummary() {
    document.getElementById('huddleMatchArea').classList.add('hidden');
    document.getElementById('huddleSummaryCard').classList.remove('hidden');

    const board = getSortedHuddleBoard();
    const winner = board[0];
    const crowdSt = computeStats(state.huddle.crowdRounds);

    document.getElementById('huddleWinnerHeadline').textContent =
      winner && winner.meanBrier !== null
        ? `${winner.name} wins (${winner.meanBrier.toFixed(3)} mean Brier)`
        : 'Match finished';

    if (crowdSt.meanBrier !== null && winner && winner.meanBrier !== null) {
      document.getElementById('huddleCrowdComparisonText').textContent =
        crowdSt.meanBrier < winner.meanBrier
          ? `Group consensus (${crowdSt.meanBrier.toFixed(3)}) beat every individual player.`
          : `${winner.name} also beat the pooled group consensus (${crowdSt.meanBrier.toFixed(3)}).`;
    } else {
      document.getElementById('huddleCrowdComparisonText').textContent = '';
    }

    document.getElementById('huddlePodiumGrid').innerHTML = board
      .map(
        (row, i) => `
        <div class="podium-item ${i === 0 ? 'winner' : ''}">
          <div class="label">${i === 0 ? '1st place' : `#${i + 1}`}</div>
          <div style="font-weight:600;font-size:1rem;margin-bottom:0.25rem">${escapeHTML(row.name)}</div>
          <div class="metric-num mono">${row.meanBrier !== null ? row.meanBrier.toFixed(3) : '—'}</div>
          <div class="metric-note">${row.accuracy !== null ? Math.round(row.accuracy * 100) + '% accuracy' : '—'} &middot; ${escapeHTML(row.archetype.title)}</div>
        </div>
      `
      )
      .join('');
  }

  // -------------------- INVITE LINK (REMOTE CHALLENGE) --------------------
  function initRemoteChallenge() {
    const playerInput = document.getElementById('challengePlayerName');
    playerInput.value = state.challenge.playerName;
    playerInput.addEventListener('input', () => {
      state.challenge.playerName = playerInput.value.trim();
      localStorage.setItem(STORAGE_KEYS.PLAYER_NAME, state.challenge.playerName);
    });

    document.getElementById('challengeNewCodeBtn').addEventListener('click', () => {
      state.challenge.code = randomLocalCode();
      document.getElementById('challengeJoinCodeInput').value = '';
      syncChallengeShareUI();
      refreshChallengeRoom();
    });

    document.getElementById('challengeModuleSelect').addEventListener('change', (e) => {
      state.challenge.module = e.target.value;
      syncChallengeShareUI();
    });

    document.getElementById('challengeRoundsSelect').addEventListener('change', (e) => {
      state.challenge.rounds = Number(e.target.value);
      syncChallengeShareUI();
    });

    document.getElementById('challengeJoinCodeInput').addEventListener('input', (e) => {
      const custom = e.target.value.trim().toUpperCase();
      if (custom) {
        state.challenge.code = custom;
        syncChallengeShareUI();
      }
    });

    document.getElementById('challengeCopyLinkBtn').addEventListener('click', () => {
      copyText(document.getElementById('challengeShareUrl').value, 'Invite link copied');
    });

    document.getElementById('challengeRefreshLbBtn').addEventListener('click', refreshChallengeRoom);
    document.getElementById('challengePlayBtn').addEventListener('click', startChallengeRun);
    document.getElementById('challengeAbortBtn').addEventListener('click', () => {
      document.getElementById('challengePlayCard').classList.add('hidden');
      document.getElementById('challengeLobbyCard').classList.remove('hidden');
    });

    const cSlider = document.getElementById('challengeConfSlider');
    cSlider.addEventListener('input', () => setChallengeConfidence(Number(cSlider.value)));
    document.querySelectorAll('#challengePresetRow .step-btn').forEach((btn) => {
      btn.addEventListener('click', () => setChallengeConfidence(Number(btn.dataset.conf)));
    });
    document.getElementById('challengeLockNextBtn').addEventListener('click', lockChallengeStep);

    document.getElementById('challengeCopyResultBtn').addEventListener('click', () => {
      copyText(document.getElementById('challengeResultShareUrl').value, 'Score link copied');
    });

    document.getElementById('challengeImportBtn').addEventListener('click', () => {
      importScoreTokenFromInput('challengeImportInput');
    });
    document.getElementById('challengeResultImportBtn').addEventListener('click', () => {
      importScoreTokenFromInput('challengeResultImportInput');
    });

    document.getElementById('challengeBackLobbyBtn').addEventListener('click', () => {
      document.getElementById('challengeResultsCard').classList.add('hidden');
      document.getElementById('challengeLobbyCard').classList.remove('hidden');
      refreshChallengeRoom();
    });

    syncChallengeShareUI();
  }

  function buildChallengeUrl(code, mod, rounds, resultToken = '') {
    const url = new URL(window.location.origin + window.location.pathname);
    url.searchParams.set('challenge', code);
    url.searchParams.set('module', mod);
    url.searchParams.set('rounds', String(rounds));
    if (resultToken) url.searchParams.set('result', resultToken);
    return url.toString();
  }

  function syncChallengeShareUI() {
    document.getElementById('challengeCodeDisplay').textContent = state.challenge.code;
    document.getElementById('challengeModuleSelect').value = state.challenge.module;
    document.getElementById('challengeRoundsSelect').value = String(state.challenge.rounds);
    document.getElementById('challengeShareUrl').value = buildChallengeUrl(
      state.challenge.code,
      state.challenge.module,
      state.challenge.rounds
    );
    renderRoomLeaderboard(
      mergeRoomEntries(state.challenge.code, state.challenge.entries),
      document.getElementById('challengeLobbyBoard')
    );
  }

  function mergeRoomEntries(code, serverEntries) {
    const localList = state.localRooms[code] || [];
    const map = new Map();
    [...localList, ...(serverEntries || [])].forEach((e) => {
      if (e && e.player) map.set(e.player.toLowerCase(), e);
    });
    const combined = Array.from(map.values());
    combined.sort((a, b) => a.mean_brier - b.mean_brier);
    state.localRooms[code] = combined;
    saveJSON(STORAGE_KEYS.LOCAL_ROOMS, state.localRooms);
    return combined;
  }

  function renderRoomLeaderboard(entries, container) {
    if (!entries.length) {
      container.innerHTML = `<p class="helper-note">No scores recorded in ${escapeHTML(state.challenge.code)} yet.</p>`;
      return;
    }
    container.innerHTML = entries
      .map(
        (e, i) => `
        <div class="table-row">
          <div>
            <span class="rank-num mono">${i + 1}.</span>
            <strong>${escapeHTML(e.player)}</strong>
            <span class="muted-inline">(${Math.round(e.accuracy * 100)}%)</span>
          </div>
          <span class="mono">${Number(e.mean_brier).toFixed(3)}</span>
        </div>
      `
      )
      .join('');
  }

  async function refreshChallengeRoom() {
    try {
      const data = await apiFetch(
        `/api/team/challenge?code=${encodeURIComponent(state.challenge.code)}&module=${encodeURIComponent(state.challenge.module)}&rounds=${state.challenge.rounds}`
      );
      state.challenge.entries = data.entries || [];
      const merged = mergeRoomEntries(state.challenge.code, state.challenge.entries);
      renderRoomLeaderboard(merged, document.getElementById('challengeLobbyBoard'));
      renderRoomLeaderboard(merged, document.getElementById('challengeFinalBoard'));
    } catch (err) {
      showToast(err.message);
    }
  }

  async function startChallengeRun() {
    const name = document.getElementById('challengePlayerName').value.trim();
    if (!name) {
      showToast('Enter your name first.');
      document.getElementById('challengePlayerName').focus();
      return;
    }
    state.challenge.playerName = name;
    localStorage.setItem(STORAGE_KEYS.PLAYER_NAME, name);

    try {
      const data = await apiFetch('/api/team/challenge', {
        method: 'POST',
        body: JSON.stringify({
          code: state.challenge.code,
          module: state.challenge.module,
          rounds: state.challenge.rounds,
        }),
      });
      state.challenge.code = data.code;
      state.challenge.deck = data.deck;
      state.challenge.entries = data.entries || [];
      state.challenge.activeIndex = 0;
      state.challenge.collectedAnswers = [];
      syncChallengeShareUI();

      document.getElementById('challengeLobbyCard').classList.add('hidden');
      document.getElementById('challengeResultsCard').classList.add('hidden');
      document.getElementById('challengePlayCard').classList.remove('hidden');

      renderChallengeQuestion();
    } catch (err) {
      showToast(err.message);
    }
  }

  function setChallengeConfidence(pct) {
    state.challenge.confidence = pct;
    document.getElementById('challengeConfSlider').value = String(pct);
    const mood = ghostMoodLabel(pct);
    document.getElementById('challengeConfReadout').textContent = `${pct}%`;
    // Update or create mood chip
    let moodChip = document.getElementById('challengeMoodChip');
    if (!moodChip) {
      const betPanel = document.querySelector('#challengePlayCard .bet-section');
      const row = betPanel.querySelector('.bet-label-row');
      moodChip = document.createElement('span');
      moodChip.id = 'challengeMoodChip';
      moodChip.className = 'ghost-mood-chip';
      row.insertBefore(moodChip, row.lastElementChild);
    }
    moodChip.textContent = mood.label;
    moodChip.style.setProperty('--chip-color', mood.color);
    document.querySelectorAll('#challengePresetRow .step-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.conf) === pct);
    });
    updateConfidenceGhost('challengeGhostWrap', pct);
  }

  function renderChallengeQuestion() {
    const idx = state.challenge.activeIndex;
    const q = state.challenge.deck[idx];
    state.challenge.selectedAnswer = null;
    setChallengeConfidence(65);

    document.getElementById('challengeActiveMeta').textContent =
      `${state.challenge.code} · ${idx + 1}/${state.challenge.deck.length}`;
    document.getElementById('challengeActiveModule').textContent = prettyTopic(q.module || 'mixed');
    document.getElementById('challengeQPrompt').textContent = q.clean_prompt || q.prompt;
    document.getElementById('challengeDomainPrompt').textContent = q.domain_prompt || 'Confidence';

    const lockBtn = document.getElementById('challengeLockNextBtn');
    lockBtn.disabled = true;
    lockBtn.textContent = idx + 1 < state.challenge.deck.length ? 'Next question →' : 'Finish & score →';

    renderAnswerInputs(document.getElementById('challengeAnswerZone'), q, (ans) => {
      state.challenge.selectedAnswer = ans;
      lockBtn.disabled = ans === null || ans === '';
    });
  }

  async function lockChallengeStep() {
    if (state.challenge.selectedAnswer === null) return;
    const q = state.challenge.deck[state.challenge.activeIndex];
    state.challenge.collectedAnswers.push({
      qid: q.qid,
      answer: state.challenge.selectedAnswer,
      confidence: state.challenge.confidence / 100,
    });

    if (state.challenge.activeIndex + 1 < state.challenge.deck.length) {
      state.challenge.activeIndex += 1;
      renderChallengeQuestion();
      return;
    }

    document.getElementById('challengeLockNextBtn').disabled = true;
    try {
      const res = await apiFetch('/api/team/challenge/submit', {
        method: 'POST',
        body: JSON.stringify({
          code: state.challenge.code,
          module: state.challenge.module,
          rounds: state.challenge.deck.length,
          player: state.challenge.playerName,
          answers: state.challenge.collectedAnswers,
        }),
      });

      (res.scored_rounds || []).forEach((sr) => {
        state.history.push({
          qid: sr.qid,
          prompt: sr.prompt,
          module: sr.module,
          confidence: sr.confidence,
          correct: sr.correct,
          brier: sr.brier,
          ts: Date.now(),
        });
      });
      saveJSON(STORAGE_KEYS.HISTORY, state.history);
      updateGlobalBadges();

      document.getElementById('challengePlayCard').classList.add('hidden');
      document.getElementById('challengeResultsCard').classList.remove('hidden');

      document.getElementById('challengeResultRoomPill').textContent = state.challenge.code;
      document.getElementById('challengeResultHeadline').textContent =
        `${res.entry.player}: ${res.entry.mean_brier.toFixed(3)} mean Brier (${Math.round(res.entry.accuracy * 100)}% accuracy)`;

      document.getElementById('challengeResultShareUrl').value = buildChallengeUrl(
        state.challenge.code,
        state.challenge.module,
        state.challenge.deck.length,
        res.share_token
      );

      const merged = mergeRoomEntries(state.challenge.code, [res.entry, ...(res.entries || [])]);
      renderRoomLeaderboard(merged, document.getElementById('challengeFinalBoard'));

      document.getElementById('challengeBreakdownList').innerHTML = (res.scored_rounds || [])
        .map(
          (sr, i) => `
          <div class="breakdown-row">
            <div class="row-between" style="font-weight:500">
              <span>${i + 1}. ${sr.correct ? 'Right' : 'Wrong'}</span>
              <span class="mono" style="color:${sr.correct ? 'var(--green)' : 'var(--red)'}">${sr.brier.toFixed(3)}</span>
            </div>
            <div style="color:var(--muted);margin-top:0.15rem">${escapeHTML(sr.prompt)}</div>
            <div style="margin-top:0.2rem;font-size:0.78rem;color:var(--ink-soft)">
              Picked ${escapeHTML(sr.formatted_answer)} (${Math.round(sr.confidence * 100)}%) &middot; Answer: ${escapeHTML(sr.reference_answer)}
            </div>
          </div>
        `
        )
        .join('');
    } catch (err) {
      showToast(err.message);
      document.getElementById('challengeLockNextBtn').disabled = false;
    }
  }

  function extractToken(rawInput) {
    const trimmed = rawInput.trim();
    if (!trimmed) return '';
    try {
      const u = new URL(trimmed);
      return u.searchParams.get('result') || trimmed;
    } catch {
      return trimmed;
    }
  }

  async function importScoreTokenFromInput(inputId) {
    const inp = document.getElementById(inputId);
    const token = extractToken(inp.value);
    if (!token) return;
    await importScoreToken(token);
    inp.value = '';
  }

  async function importScoreToken(token) {
    try {
      const res = await apiFetch('/api/team/challenge/import', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      state.challenge.code = res.entry.code;
      state.challenge.module = res.entry.module;
      state.challenge.rounds = res.entry.rounds;
      const merged = mergeRoomEntries(res.entry.code, [res.entry, ...(res.entries || [])]);
      syncChallengeShareUI();
      renderRoomLeaderboard(merged, document.getElementById('challengeFinalBoard'));
      showToast(`Added ${res.entry.player}'s score (${res.entry.mean_brier.toFixed(3)})`);
    } catch (err) {
      showToast(`Could not import score: ${err.message}`);
    }
  }

  function copyText(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(msg));
    } else {
      showToast(msg);
    }
  }

  // -------------------- CALIBRATION STATS VIEW --------------------
  function renderStatsView() {
    const stats = computeStats(state.history);
    document.getElementById('statMeanBrier').textContent =
      stats.meanBrier !== null ? stats.meanBrier.toFixed(3) : '—';
    document.getElementById('statAccuracy').textContent =
      stats.accuracy !== null ? `${Math.round(stats.accuracy * 100)}%` : '—';
    document.getElementById('statRoundsSub').textContent =
      `${stats.count} round${stats.count === 1 ? '' : 's'}`;

    if (stats.overconfidence !== null) {
      const pct = Math.round(stats.overconfidence * 100);
      document.getElementById('statBias').textContent = pct > 0 ? `+${pct}%` : `${pct}%`;
      document.getElementById('statBiasSub').textContent =
        pct > 4 ? 'Slightly overconfident' : pct < -4 ? 'Slightly cautious' : 'On target';
    } else {
      document.getElementById('statBias').textContent = '—';
      document.getElementById('statBiasSub').textContent = 'Stated minus actual';
    }

    document.getElementById('statArchetypeTitle').textContent = stats.archetype.title;
    document.getElementById('statArchetypeDesc').textContent = stats.archetype.summary;

    renderCalibrationSVG(stats.curve);

    const modList = document.getElementById('moduleBreakdownList');
    const modKeys = Object.keys(stats.byModule);
    if (!modKeys.length) {
      modList.innerHTML = '<p class="helper-note">No rounds answered yet.</p>';
    } else {
      modList.innerHTML = modKeys
        .sort()
        .map((m) => {
          const d = stats.byModule[m];
          const acc = Math.round((d.hits / d.n) * 100);
          const mb = (d.sumBrier / d.n).toFixed(3);
          return `
            <div class="table-row">
              <div>
                <strong>${escapeHTML(prettyTopic(m))}</strong>
                <span class="muted-inline">(${d.n})</span>
              </div>
              <span class="mono">${acc}% &middot; ${mb}</span>
            </div>
          `;
        })
        .join('');
    }

    const recentWrap = document.getElementById('recentHistoryList');
    if (!state.history.length) {
      recentWrap.innerHTML = '<p class="helper-note">Your recent bets will appear here.</p>';
    } else {
      recentWrap.innerHTML = state.history
        .slice(-7)
        .reverse()
        .map(
          (r) => `
          <div class="table-row">
            <div style="max-width:66%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeHTML(r.prompt)}">
              <span style="color:${r.correct ? 'var(--green)' : 'var(--red)'};margin-right:0.3rem">${r.correct ? '●' : '○'}</span>
              ${escapeHTML(r.prompt)}
            </div>
            <span class="mono">${Math.round(r.confidence * 100)}% &rarr; ${r.brier.toFixed(2)}</span>
          </div>
        `
        )
        .join('');
    }
  }

  function renderCalibrationSVG(curve) {
    const wrap = document.getElementById('calibrationChartWrap');

    // Remove any floating tooltip left by a previous render
    document.querySelectorAll('.cal-tooltip').forEach((el) => el.remove());

    const W = 480;
    const H = 300;
    const padL = 44;
    const padR = 22;
    const padT = 20;
    const padB = 40;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xOf = (p) => padL + ((p - 0.1) / 0.9) * plotW;
    const yOf = (hit) => padT + (1 - hit) * plotH;

    let grid = '';
    [0, 0.25, 0.5, 0.75, 1.0].forEach((yVal) => {
      const y = yOf(yVal);
      grid += `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-width="1" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--muted)" font-size="10.5" font-family="var(--font-mono)">${Math.round(yVal * 100)}%</text>
      `;
    });
    [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0].forEach((xVal) => {
      const x = xOf(xVal);
      grid += `
        <line x1="${x}" y1="${padT}" x2="${x}" y2="${H - padB}" stroke="var(--border)" stroke-width="1" />
        <text x="${x}" y="${H - padB + 18}" text-anchor="middle" fill="var(--muted)" font-size="10.5" font-family="var(--font-mono)">${Math.round(xVal * 100)}%</text>
      `;
    });

    const diagonal = `
      <line x1="${xOf(0.1)}" y1="${yOf(0.1)}" x2="${xOf(1.0)}" y2="${yOf(1.0)}"
            stroke="var(--border-strong)" stroke-width="1.5" stroke-dasharray="4 4" />
    `;

    const populated = curve.filter((row) => row.n > 0 && row.actual !== null);
    const tooltipData = [];
    let pathD = '';
    let points = '';
    let staticLabels = '';
    let hoverZones = '';

    populated.forEach((row, idx) => {
      const cx = xOf(Math.max(0.1, Math.min(1.0, row.stated)));
      const cy = yOf(row.actual);
      pathD += `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)} `;

      // Advice text keyed to the magnitude and direction of miscalibration
      const gap = row.stated - row.actual;
      const gapPct = Math.round(Math.abs(gap) * 100);
      let gapLabel, advice;
      if (Math.abs(gap) < 0.05) {
        gapLabel = 'Well calibrated';
        advice = 'Your confidence matches your hit rate here. This is exactly where you want to be.';
      } else if (gap > 0.15) {
        gapLabel = `${gapPct}pp overconfident`;
        advice = `When you bet around ${Math.round(row.stated * 100)}%, you only get it right ${Math.round(row.actual * 100)}% of the time. Dial your confidence back in this range.`;
      } else if (gap > 0.05) {
        gapLabel = `${gapPct}pp overconfident`;
        advice = `Slight overconfidence. Try betting a touch lower — maybe ${Math.round((row.stated - 0.08) * 100)}% — when you feel this sure.`;
      } else if (gap < -0.15) {
        gapLabel = `${gapPct}pp underconfident`;
        advice = `You're sandbagging. You actually hit ${Math.round(row.actual * 100)}% when you bet ${Math.round(row.stated * 100)}%. Push your bet up — your gut knows more than you're admitting.`;
      } else {
        gapLabel = `${gapPct}pp underconfident`;
        advice = `Slightly cautious. Your accuracy is higher than your stated bet. Try nudging up to around ${Math.round((row.stated + 0.07) * 100)}%.`;
      }

      tooltipData.push({ cx, cy, row, gapLabel, advice, gap });

      // Visible dot
      points += `<circle class="cal-pt" data-idx="${idx}"
        cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5"
        fill="var(--ink)" stroke="var(--surface)" stroke-width="2.5" />`;

      // Faint label shown when no dot is active
      staticLabels += `<text class="cal-static-label" data-idx="${idx}"
        x="${cx.toFixed(1)}" y="${(cy - 9).toFixed(1)}"
        text-anchor="middle" fill="var(--muted)" font-size="10" font-family="var(--font-mono)">
        ${Math.round(row.actual * 100)}%
      </text>`;

      // Large invisible hit zone — much easier to hover
      hoverZones += `<circle class="cal-zone" data-idx="${idx}"
        cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="22"
        fill="transparent" style="cursor:crosshair" />`;
    });

    const lineOrEmpty = populated.length === 0
      ? `<text x="${padL + plotW / 2}" y="${padT + plotH / 2 - 10}" text-anchor="middle" fill="var(--muted)" font-size="12.5">Play a few rounds to build your curve</text>
         <text x="${padL + plotW / 2}" y="${padT + plotH / 2 + 10}" text-anchor="middle" fill="var(--faint)" font-size="10.5">Each bin needs at least 1 answer</text>`
      : `<path d="${pathD}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`;

    // Crosshair lines hidden by default
    const crosshair = `
      <line id="calChX" x1="0" y1="${padT}" x2="0" y2="${H - padB}"
            stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="3 3" opacity="0" pointer-events="none"/>
      <line id="calChY" x1="${padL}" y1="0" x2="${W - padR}" y2="0"
            stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="3 3" opacity="0" pointer-events="none"/>
    `;

    wrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Calibration curve" style="cursor:crosshair">
        ${grid}
        ${diagonal}
        ${crosshair}
        ${lineOrEmpty}
        ${staticLabels}
        ${points}
        ${hoverZones}
        <text x="${padL + plotW / 2}" y="${H - 4}" text-anchor="middle" fill="var(--muted)" font-size="10.5">Stated confidence →</text>
        <text x="10" y="${padT + plotH / 2}" text-anchor="middle" fill="var(--muted)" font-size="10.5"
              transform="rotate(-90 10 ${padT + plotH / 2})">Hit rate</text>
      </svg>
    `;

    const svg = wrap.querySelector('svg');
    if (!svg || populated.length === 0) return;

    // Single reusable floating tooltip
    const floatTip = document.createElement('div');
    floatTip.className = 'cal-tooltip hidden';
    document.body.appendChild(floatTip);

    // Crosshair tracks mouse across the whole plot area
    svg.addEventListener('mousemove', (e) => {
      const rect = svg.getBoundingClientRect();
      const svgX = (e.clientX - rect.left) * (W / rect.width);
      const svgY = (e.clientY - rect.top) * (H / rect.height);
      const chX = svg.getElementById('calChX');
      const chY = svg.getElementById('calChY');
      if (svgX >= padL && svgX <= W - padR && svgY >= padT && svgY <= H - padB) {
        if (chX) { chX.setAttribute('x1', svgX); chX.setAttribute('x2', svgX); chX.setAttribute('opacity', '1'); }
        if (chY) { chY.setAttribute('y1', svgY); chY.setAttribute('y2', svgY); chY.setAttribute('opacity', '1'); }
      } else {
        if (chX) chX.setAttribute('opacity', '0');
        if (chY) chY.setAttribute('opacity', '0');
      }
    });
    svg.addEventListener('mouseleave', () => {
      svg.getElementById('calChX').setAttribute('opacity', '0');
      svg.getElementById('calChY').setAttribute('opacity', '0');
    });

    // Per-point hover
    svg.querySelectorAll('.cal-zone').forEach((zone) => {
      const idx = Number(zone.dataset.idx);
      const td = tooltipData[idx];
      if (!td) return;
      const dot = svg.querySelector(`.cal-pt[data-idx="${idx}"]`);
      const lbl = svg.querySelector(`.cal-static-label[data-idx="${idx}"]`);

      zone.addEventListener('mouseenter', () => {
        if (dot) { dot.setAttribute('r', '7.5'); dot.setAttribute('stroke-width', '3'); }
        if (lbl) lbl.setAttribute('opacity', '0');

        const isOver = td.gap > 0.05;
        const isUnder = td.gap < -0.05;
        const gapClass = isOver ? 'cal-tip-over' : isUnder ? 'cal-tip-under' : 'cal-tip-good';

        floatTip.innerHTML = `
          <div class="cal-tip-header">
            <span class="cal-tip-bin">${Math.round(td.row.stated * 100)}% confidence bin</span>
            <span class="cal-tip-n">${td.row.n} round${td.row.n === 1 ? '' : 's'}</span>
          </div>
          <div class="cal-tip-rows">
            <div class="cal-tip-row">
              <span class="cal-tip-key">You stated</span>
              <span class="cal-tip-val">${Math.round(td.row.stated * 100)}%</span>
            </div>
            <div class="cal-tip-row">
              <span class="cal-tip-key">Hit rate</span>
              <span class="cal-tip-val">${Math.round(td.row.actual * 100)}%</span>
            </div>
            <div class="cal-tip-row">
              <span class="cal-tip-key">Gap</span>
              <span class="cal-tip-val ${gapClass}">${td.gapLabel}</span>
            </div>
          </div>
          <div class="cal-tip-advice">${td.advice}</div>
        `;
        floatTip.classList.remove('hidden');
      });

      zone.addEventListener('mousemove', (e) => {
        const tipW = floatTip.offsetWidth || 260;
        const tipH = floatTip.offsetHeight || 130;
        let left = e.clientX + 16;
        let top = e.clientY - tipH / 2;
        if (left + tipW > window.innerWidth - 12) left = e.clientX - tipW - 16;
        if (top < 8) top = 8;
        if (top + tipH > window.innerHeight - 8) top = window.innerHeight - tipH - 8;
        floatTip.style.left = left + 'px';
        floatTip.style.top = top + 'px';
      });

      zone.addEventListener('mouseleave', () => {
        if (dot) { dot.setAttribute('r', '5'); dot.setAttribute('stroke-width', '2.5'); }
        if (lbl) lbl.setAttribute('opacity', '1');
        floatTip.classList.add('hidden');
      });
    });
  }

  // -------------------- FORECASTS VIEW --------------------
  function renderForecastsView() {
    const wrap = document.getElementById('pendingForecastsList');
    if (!state.forecasts.length) {
      wrap.innerHTML = `<p class="helper-note">No open forecasts yet. Choose <strong>+ New forecast</strong> to record a prediction.</p>`;
      return;
    }

    wrap.innerHTML = state.forecasts
      .map(
        (item) => `
        <div class="forecast-row" data-id="${escapeHTML(item.id)}">
          <div class="forecast-body">
            <div style="font-weight:500;margin-bottom:0.2rem">${escapeHTML(item.prompt)}</div>
            <div class="helper-note mono">
              Called <strong>${item.prediction ? 'Yes' : 'No'} (${Math.round(item.confidence * 100)}%)</strong> &middot; Due ${escapeHTML(item.resolve_by)}
            </div>
          </div>
          <div class="forecast-btns">
            <button type="button" class="btn btn-green btn-sm" data-outcome="true">Happened</button>
            <button type="button" class="btn btn-red btn-sm" data-outcome="false">Didn't</button>
            <button type="button" class="btn btn-outline btn-sm" data-delete="true" aria-label="Delete">&times;</button>
          </div>
        </div>
      `
      )
      .join('');

    wrap.querySelectorAll('.forecast-row').forEach((row) => {
      const id = row.dataset.id;
      row.querySelectorAll('[data-outcome]').forEach((btn) => {
        btn.addEventListener('click', () => resolvePendingForecast(id, btn.dataset.outcome === 'true'));
      });
      const delBtn = row.querySelector('[data-delete]');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          state.forecasts = state.forecasts.filter((f) => f.id !== id);
          saveJSON(STORAGE_KEYS.FORECASTS, state.forecasts);
          updateGlobalBadges();
          renderForecastsView();
        });
      }
    });
  }

  async function resolvePendingForecast(id, happened) {
    const idx = state.forecasts.findIndex((f) => f.id === id);
    if (idx === -1) return;
    const item = state.forecasts[idx];

    try {
      const res = await apiFetch('/api/resolve', {
        method: 'POST',
        body: JSON.stringify({
          prediction: item.prediction,
          confidence: item.confidence,
          happened,
        }),
      });

      state.history.push({
        qid: item.qid || 'forecast',
        prompt: item.prompt,
        module: 'forecasting',
        confidence: item.confidence,
        correct: res.correct,
        brier: res.brier,
        ts: Date.now(),
      });
      saveJSON(STORAGE_KEYS.HISTORY, state.history);

      state.forecasts.splice(idx, 1);
      saveJSON(STORAGE_KEYS.FORECASTS, state.forecasts);

      updateGlobalBadges();
      renderForecastsView();
      showToast(`Scored ${res.brier.toFixed(3)} Brier`);
    } catch (err) {
      showToast(err.message);
    }
  }

  // -------------------- Deep Links & Keyboard --------------------
  async function checkUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const challengeCode = params.get('challenge');
    const resultToken = params.get('result');

    if (challengeCode) {
      state.challenge.code = challengeCode.toUpperCase();
      if (params.get('module')) state.challenge.module = params.get('module');
      if (params.get('rounds')) state.challenge.rounds = Number(params.get('rounds')) || 5;

      switchView('team');
      document.querySelectorAll('.switch-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.teammode === 'challenge');
      });
      document.getElementById('teamHuddleContainer').classList.add('hidden');
      document.getElementById('teamChallengeContainer').classList.remove('hidden');

      syncChallengeShareUI();
      await refreshChallengeRoom();

      if (resultToken) {
        await importScoreToken(resultToken);
      }
    }
  }

  // -------------------- Walkthrough Tutorial --------------------

  const TUTORIAL_STEPS = [
    {
      title: "Hey! I'm your confidence ghost",
      body: "Welcome to Bet on Yourself. This isn't a normal quiz — you don't just pick answers, you bet on how sure you are. I'll show you how it works.",
      ghostMood: 'welcome',
      nextLabel: "Show me →",
    },
    {
      title: "Step 1: Answer the question",
      body: "Every round, you'll see a question with 2–4 choices (or a number to estimate). Read it carefully and pick what you think is right. Easy, right?",
      ghostMood: 'thinking',
      nextLabel: "Got it →",
    },
    {
      title: "Step 2: Bet your confidence",
      body: "Here's the twist — after you answer, you tell me how sure you are. Try dragging the slider below. Watch me change as your confidence changes!",
      ghostMood: 'interactive',
      showLiveSlider: true,
      nextLabel: "I see →",
    },
    {
      title: "Step 3: The Brier score",
      body: "Your score is (confidence − outcome)². Lower is better. If you're 90% sure and right, you score 0.010 (great!). But 90% and wrong? That's 0.810 — ouch. The game punishes overconfidence hard.",
      ghostMood: 'teaching',
      showBrierDemo: true,
      nextLabel: "Makes sense →",
    },
    {
      title: "The long game: Calibration",
      body: "Over many rounds, we'll plot whether your stated confidence matches your real accuracy. Land on the perfect diagonal and you're calibrated. That's the ultimate goal.",
      ghostMood: 'wise',
      nextLabel: "Let's play! →",
      isLast: true,
    },
  ];

  let wtStep = 0;
  let wtLiveConfidence = 65;

  function buildHeroGhost(mood) {
    let bodyColor, eyes, mouth, extras = '';

    if (mood === 'welcome') {
      bodyColor = '#F5F0E8';
      eyes = `
        <ellipse cx="52" cy="54" rx="11" ry="11" fill="#18181B"/>
        <circle cx="56" cy="50" r="4" fill="white"/>
        <ellipse cx="108" cy="54" rx="11" ry="11" fill="#18181B"/>
        <circle cx="112" cy="50" r="4" fill="white"/>`;
      mouth = `<path d="M56 92 Q80 108 104 92" stroke="#18181B" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      extras = `
        <circle cx="20" cy="30" r="6" fill="#FDE68A"><animate attributeName="opacity" values="0;1;0" dur="1.5s" repeatCount="indefinite"/></circle>
        <circle cx="140" cy="40" r="5" fill="#A5F3FC"><animate attributeName="opacity" values="1;0;1" dur="1.2s" repeatCount="indefinite"/></circle>
        <circle cx="30" cy="130" r="4" fill="#FCA5A5"><animate attributeName="opacity" values="0;1;0" dur="1.8s" repeatCount="indefinite"/></circle>`;

    } else if (mood === 'thinking') {
      bodyColor = '#D6E8D0';
      eyes = `
        <ellipse cx="52" cy="56" rx="10" ry="8" fill="#18181B"/>
        <circle cx="55" cy="53" r="3.5" fill="white"/>
        <ellipse cx="108" cy="56" rx="10" ry="8" fill="#18181B"/>
        <circle cx="111" cy="53" r="3.5" fill="white"/>`;
      mouth = `<path d="M56 90 Q80 96 104 90" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      // Thinking cloud
      extras = `
        <circle cx="130" cy="30" r="8" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="2" opacity="0.9"/>
        <circle cx="145" cy="22" r="12" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="2" opacity="0.9"/>
        <circle cx="155" cy="35" r="10" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="2" opacity="0.9"/>
        <text x="142" y="32" font-size="18" fill="var(--ink)">?</text>`;

    } else if (mood === 'interactive') {
      // Changes based on wtLiveConfidence
      if (wtLiveConfidence <= 29) {
        bodyColor = '#C8D8F0';
        eyes = `
          <ellipse cx="50" cy="54" rx="12" ry="14" fill="#18181B"/>
          <circle cx="54" cy="50" r="4" fill="white"/>
          <ellipse cx="110" cy="54" rx="12" ry="14" fill="#18181B"/>
          <circle cx="114" cy="50" r="4" fill="white"/>`;
        mouth = `<path d="M56 96 Q80 88 104 96" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      } else if (wtLiveConfidence <= 49) {
        bodyColor = '#D6E8D0';
        eyes = `
          <ellipse cx="52" cy="56" rx="10" ry="8" fill="#18181B"/>
          <circle cx="55" cy="53" r="3" fill="white"/>
          <ellipse cx="108" cy="56" rx="10" ry="8" fill="#18181B"/>
          <circle cx="111" cy="53" r="3" fill="white"/>`;
        mouth = `<path d="M56 92 Q80 96 104 92" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      } else if (wtLiveConfidence <= 69) {
        bodyColor = '#F5F0E8';
        eyes = `
          <ellipse cx="52" cy="56" rx="10" ry="10" fill="#18181B"/>
          <circle cx="55" cy="53" r="3.5" fill="white"/>
          <ellipse cx="108" cy="56" rx="10" ry="10" fill="#18181B"/>
          <circle cx="111" cy="53" r="3.5" fill="white"/>`;
        mouth = `<path d="M54 90 Q80 102 106 90" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      } else if (wtLiveConfidence <= 84) {
        bodyColor = '#D4EDD4';
        eyes = `
          <ellipse cx="52" cy="58" rx="10" ry="8" fill="#18181B"/>
          <circle cx="55" cy="55" r="3.5" fill="white"/>
          <path d="M38 48 Q52 52 66 48" stroke="#18181B" stroke-width="4.5" fill="none" stroke-linecap="round"/>
          <ellipse cx="108" cy="58" rx="10" ry="8" fill="#18181B"/>
          <circle cx="111" cy="55" r="3.5" fill="white"/>
          <path d="M94 48 Q108 52 122 48" stroke="#18181B" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
        mouth = `<path d="M60 94 Q80 100 100 94" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      } else {
        bodyColor = '#FDDCB5';
        eyes = `
          <ellipse cx="50" cy="52" rx="12" ry="13" fill="#18181B"/>
          <circle cx="54" cy="48" r="4.5" fill="white"/>
          <ellipse cx="110" cy="52" rx="12" ry="13" fill="#18181B"/>
          <circle cx="114" cy="48" r="4.5" fill="white"/>`;
        mouth = `<path d="M56 98 Q80 86 104 98" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
        extras = `
          <ellipse cx="128" cy="50" rx="6" ry="8" fill="#7DD3FC" opacity="0.85"/>
          <ellipse cx="140" cy="66" rx="5" ry="7" fill="#7DD3FC" opacity="0.65"/>`;
      }

    } else if (mood === 'teaching') {
      bodyColor = '#F5F0E8';
      eyes = `
        <ellipse cx="52" cy="56" rx="10" ry="10" fill="#18181B"/>
        <circle cx="55" cy="53" r="3.5" fill="white"/>
        <ellipse cx="108" cy="56" rx="10" ry="10" fill="#18181B"/>
        <circle cx="111" cy="53" r="3.5" fill="white"/>`;
      mouth = `<path d="M56 92 Q80 100 104 92" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      // Pointing finger
      extras = `
        <path d="M140 70 L165 50" stroke="var(--border-strong)" stroke-width="7" stroke-linecap="round"/>
        <circle cx="168" cy="47" r="10" fill="${bodyColor}" stroke="var(--border-strong)" stroke-width="3"/>`;

    } else if (mood === 'wise') {
      bodyColor = '#E8F4E8';
      eyes = `
        <ellipse cx="52" cy="58" rx="9" ry="9" fill="#18181B"/>
        <circle cx="54" cy="55" r="3" fill="white"/>
        <ellipse cx="108" cy="58" rx="9" ry="9" fill="#18181B"/>
        <circle cx="110" cy="55" r="3" fill="white"/>`;
      mouth = `<path d="M58 90 Q80 96 102 90" stroke="#18181B" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      // Little halo
      extras = `
        <ellipse cx="80" cy="10" rx="35" ry="8" fill="none" stroke="#FDE68A" stroke-width="3" opacity="0.8"/>`;
    }

    // Ghost body path (larger scale)
    const bodyPath = 'M20 90 Q20 20 80 20 Q140 20 140 90 Q140 115 125 108 Q110 115 100 108 Q90 115 80 108 Q70 115 60 108 Q50 115 35 108 Q20 115 20 90Z';

    return `
      <svg width="160" height="160" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${extras}
        <path d="${bodyPath}" fill="${bodyColor}" stroke="var(--border-strong)" stroke-width="4.5"/>
        ${eyes}
        ${mouth}
      </svg>`;
  }

  function renderWtStep(step) {
    const s = TUTORIAL_STEPS[step];
    const heroEl = document.getElementById('wtHeroGhost');
    const bubbleEl = document.getElementById('wtBubble');
    const demoEl = document.getElementById('wtDemoArea');

    // Update hero ghost
    heroEl.innerHTML = buildHeroGhost(s.ghostMood);
    heroEl.style.animation = 'none';
    setTimeout(() => heroEl.style.animation = '', 10);

    // Update speech bubble
    document.getElementById('wtTitle').textContent = s.title;
    document.getElementById('wtBody').textContent = s.body;
    bubbleEl.style.animation = 'none';
    setTimeout(() => bubbleEl.style.animation = '', 10);

    // Handle demo area
    demoEl.classList.add('hidden');
    demoEl.innerHTML = '';

    if (s.showLiveSlider) {
      demoEl.classList.remove('hidden');
      demoEl.innerHTML = `
        <div class="wt-live-slider">
          <div class="wt-live-ghost" id="wtLiveGhost">${buildHeroGhost('interactive').replace('160', '72').replace('viewBox="0 0 160 160"', 'viewBox="0 0 160 160"')}</div>
          <div class="wt-live-readout" id="wtLiveReadout">${wtLiveConfidence}%</div>
          <input type="range" id="wtLiveSliderInput" class="slider" min="10" max="99" step="1" value="${wtLiveConfidence}" />
          <div class="wt-live-hint">👆 Try dragging me! Watch the ghost change mood</div>
        </div>`;

      const sliderInput = document.getElementById('wtLiveSliderInput');
      sliderInput.addEventListener('input', () => {
        wtLiveConfidence = Number(sliderInput.value);
        document.getElementById('wtLiveReadout').textContent = `${wtLiveConfidence}%`;
        document.getElementById('wtLiveGhost').innerHTML = buildHeroGhost('interactive').replace('160', '72').replace('viewBox="0 0 160 160"', 'viewBox="0 0 160 160"');
        document.getElementById('wtLiveGhost').classList.add('wobble');
        setTimeout(() => document.getElementById('wtLiveGhost').classList.remove('wobble'), 600);
        // Also update the main hero
        heroEl.innerHTML = buildHeroGhost('interactive');
      });

    } else if (s.showBrierDemo) {
      demoEl.classList.remove('hidden');
      demoEl.innerHTML = `
        <div class="wt-demo-title">Example scores</div>
        <div class="wt-demo-content">
          <div class="wt-demo-row">
            <span class="wt-demo-label">90% confident · right</span>
            <span class="wt-demo-value good">0.010</span>
          </div>
          <div class="wt-demo-row">
            <span class="wt-demo-label">50% coin flip · either way</span>
            <span class="wt-demo-value neutral">0.250</span>
          </div>
          <div class="wt-demo-row">
            <span class="wt-demo-label">90% confident · wrong</span>
            <span class="wt-demo-value bad">0.810</span>
          </div>
          <div class="wt-demo-row">
            <span class="wt-demo-label">10% low bet · but you were right</span>
            <span class="wt-demo-value bad">0.810</span>
          </div>
        </div>`;
    }

    // Update progress
    const dotsEl = document.getElementById('wtDots');
    dotsEl.innerHTML = TUTORIAL_STEPS.map((_, i) =>
      `<div class="wt-dot ${i < step ? 'done' : i === step ? 'active' : ''}"></div>`
    ).join('');
    document.getElementById('wtStepLabel').textContent = `Step ${step + 1} of ${TUTORIAL_STEPS.length}`;

    // Update buttons
    const backBtn = document.getElementById('wtBackBtn');
    const nextBtn = document.getElementById('wtNextBtn');
    backBtn.style.visibility = step === 0 ? 'hidden' : 'visible';
    nextBtn.textContent = s.nextLabel || (s.isLast ? 'Start playing! →' : 'Next →');
  }

  function openWalkthrough() {
    wtStep = 0;
    wtLiveConfidence = 65;
    document.getElementById('wtOverlay').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderWtStep(0);
  }

  function closeWalkthrough() {
    document.getElementById('wtOverlay').classList.add('hidden');
    document.body.style.overflow = '';
    localStorage.setItem('boy_tutorial_done_v1', '1');
  }

  function initWalkthrough() {
    document.getElementById('wtNextBtn').addEventListener('click', () => {
      if (wtStep >= TUTORIAL_STEPS.length - 1) {
        closeWalkthrough();
      } else {
        wtStep++;
        renderWtStep(wtStep);
      }
    });

    document.getElementById('wtBackBtn').addEventListener('click', () => {
      if (wtStep > 0) {
        wtStep--;
        renderWtStep(wtStep);
      }
    });

    document.getElementById('wtSkipBtn').addEventListener('click', closeWalkthrough);

    // Keyboard navigation
    document.addEventListener('keydown', (e) => {
      if (document.getElementById('wtOverlay').classList.contains('hidden')) return;
      if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('wtNextBtn').click();
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        document.getElementById('wtBackBtn').click();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeWalkthrough();
      }
    });

    // Show on first visit (slight delay so page renders first)
    if (!localStorage.getItem('boy_tutorial_done_v1')) {
      setTimeout(openWalkthrough, 500);
    }
  }

  // -------------------- Shortcuts, Modals & Init --------------------
  function initShortcutsAndModals() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('brandHomeBtn').addEventListener('click', () => switchView('solo'));

    document.getElementById('jumpToForecastModuleBtn').addEventListener('click', () => {
      switchView('solo');
      document.querySelectorAll('.topic-pill').forEach((p) => {
        p.classList.toggle('active', p.dataset.module === 'forecasting');
      });
      state.solo.module = 'forecasting';
      loadSoloQuestion();
    });

    document.getElementById('resetStatsBtn').addEventListener('click', () => {
      if (window.confirm('Clear your saved calibration history in this browser?')) {
        state.history = [];
        saveJSON(STORAGE_KEYS.HISTORY, state.history);
        updateGlobalBadges();
        renderStatsView();
        showToast('History cleared');
      }
    });

    const modal = document.getElementById('helpModal');
    document.getElementById('howItWorksBtn').addEventListener('click', () => modal.classList.remove('hidden'));
    document.getElementById('closeHelpModalBtn').addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('replayTutorialBtn').addEventListener('click', () => {
      modal.classList.add('hidden');
      openWalkthrough();
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') modal.classList.add('hidden');
      const tag = (e.target && e.target.tagName) || '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (state.activeView === 'solo' && modal.classList.contains('hidden')) {
        if (!typing && ['1', '2', '3', '4'].includes(e.key) && !state.solo.resolved) {
          const btn = document.querySelector(`#soloAnswerZone .choice-btn[data-choice="${e.key}"]`);
          if (btn) btn.click();
        } else if (e.key === 'Enter') {
          if (state.solo.resolved) {
            e.preventDefault();
            loadSoloQuestion();
          } else if (state.solo.selectedAnswer !== null) {
            e.preventDefault();
            submitSoloBet();
          }
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initShortcutsAndModals();
    initWalkthrough();
    updateGlobalBadges();
    initSoloMode();
    initTeamMode();
    checkUrlParams();
    initGhostCursorTrail();
  });

  // -------------------- Ghost Cursor Trail --------------------
  function initGhostCursorTrail() {
    let throttle = false;
    document.addEventListener('mousemove', (e) => {
      if (throttle) return;
      throttle = true;
      setTimeout(() => throttle = false, 100);

      const ghostDot = document.createElement('div');
      ghostDot.className = 'ghost-cursor-dot';
      ghostDot.style.left = e.pageX + 'px';
      ghostDot.style.top = e.pageY + 'px';
      document.body.appendChild(ghostDot);

      setTimeout(() => {
        ghostDot.remove();
      }, 800);
    });
  }
})();
