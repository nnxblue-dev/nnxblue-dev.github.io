import {
  collectClientSnapshot,
  createBehaviorTracker,
  analyzeSnapshot,
  SIMULATION_PROFILES,
} from './detector.js';

const CATEGORY_LABELS = {
  cloud_bot: 'Cloud & Bot',
  webview: 'WebView & In-App',
  custom_tab_svc: 'Custom Tab / SFSafariVC',
  consistency: 'Consistency',
  behavior: 'Behavior',
  server: 'Server',
};

const VERDICT_TITLES = {
  standard_browser: 'Verified Standard Browser',
  pwa_standalone: 'Installed PWA (Standalone)',
  in_app_browser: 'In-App Browser Detected',
  android_webview: 'Android WebView Detected',
  ios_wkwebview: 'iOS WKWebView Detected',
  chrome_custom_tab: 'Android Chrome Custom Tab',
  safari_view_controller: 'Suspected iOS SFSafariViewController',
  desktop_webview: 'Desktop In-App WebView Detected',
  cloud_bot: 'Automated / Cloud Browser Detected',
  hybrid_automated_webview: 'Automated Agent / Bot in WebView',
};

const POLICY_LABELS = {
  allow: 'Allow Access',
  prompt_open_external: 'Prompt Open in System Browser',
  challenge_or_step_up: 'Step-Up Challenge',
  block_or_restrict: 'Block or Restrict',
};

const state = {
  activeProfileId: 'live',
  activeCategory: 'all',
  liveSnapshot: null,
  liveServerSignals: null,
  liveBehaviorStats: null,
  currentReport: null,
  stepUpVerified: false,
};

function getEl(id) {
  return document.getElementById(id);
}

function clearChildren(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function getConfiguredInspectUrl() {
  if (typeof window !== 'undefined' && typeof window.CLIENTLENS_INSPECT_URL === 'string') {
    const val = window.CLIENTLENS_INSPECT_URL.trim();
    if (val) return val;
  }
  const meta =
    typeof document !== 'undefined'
      ? document.querySelector('meta[name="clientlens-inspect-url"]')
      : null;
  const content = meta?.getAttribute('content')?.trim() || '';
  return content || null;
}

function isStaticOnlyOrigin() {
  if (typeof window === 'undefined') return true;
  if (window.location.protocol === 'file:') return true;
  return /\.github\.io$/i.test(window.location.hostname || '');
}

async function fetchServerSignalsWithTimeout(timeoutMs = 1500) {
  const customUrl = getConfiguredInspectUrl();
  if (!customUrl && isStaticOnlyOrigin()) {
    return null;
  }
  const targetUrl = customUrl || '/api/inspect';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function copyTextSafe(text, buttonEl, defaultLabel) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (buttonEl) {
      buttonEl.textContent = 'Copied!';
      setTimeout(() => {
        buttonEl.textContent = defaultLabel;
      }, 1600);
    }
  } catch {
    if (buttonEl) {
      buttonEl.textContent = 'Copy Failed';
      setTimeout(() => {
        buttonEl.textContent = defaultLabel;
      }, 1600);
    }
  }
}

function getCurrentInputs() {
  if (state.activeProfileId === 'live') {
    return {
      isSimulated: false,
      profile: null,
      snapshot: state.liveSnapshot || {},
      serverSignals: state.liveServerSignals,
      behaviorStats: state.liveBehaviorStats,
    };
  }
  const profile = SIMULATION_PROFILES.find((p) => p.id === state.activeProfileId);
  if (!profile) {
    return {
      isSimulated: false,
      profile: null,
      snapshot: state.liveSnapshot || {},
      serverSignals: state.liveServerSignals,
      behaviorStats: state.liveBehaviorStats,
    };
  }
  return {
    isSimulated: true,
    profile,
    snapshot: profile.snapshot,
    serverSignals: profile.serverSignals,
    behaviorStats: profile.behaviorStats,
  };
}

function renderPolicyBar(report, snapshot) {
  const bar = getEl('adaptive-policy-bar');
  const titleEl = getEl('policy-bar-title');
  const codeEl = getEl('policy-bar-code');
  const bodyEl = getEl('policy-bar-body');
  const actionsEl = getEl('policy-bar-actions');
  const noteEl = getEl('policy-bar-note');

  clearChildren(actionsEl);
  noteEl.hidden = true;
  noteEl.textContent = '';

  bar.classList.remove('policy-allow', 'policy-embedded', 'policy-bot');

  const policy = report.policy;
  codeEl.textContent = `policy: ${policy}`;

  if (policy === 'allow') {
    bar.classList.add('policy-allow');
    titleEl.textContent = 'Verified Access — Full Experience Enabled';
    bodyEl.textContent =
      'Cookies, WebAuthn passkeys, OAuth popups, and checkout flows run without container restrictions or automation friction.';

    const badge = createEl('span', 'badge badge-allow', 'No escape prompt or challenge required');
    actionsEl.appendChild(badge);
    return;
  }

  if (policy === 'prompt_open_external') {
    bar.classList.add('policy-embedded');
    const hostName = report.clientContext.hostApp || report.clientContext.label;
    titleEl.textContent = `Embedded Container Escape UX (${hostName})`;
    bodyEl.textContent =
      'In-app WebViews often isolate cookies, block Google/Apple OAuth, or break passkeys. Offer visitors a seamless one-tap escape to Safari or Chrome.';

    const copyLinkBtn = createEl('button', 'btn btn-primary btn-sm', 'Copy Link for System Browser');
    copyLinkBtn.type = 'button';
    copyLinkBtn.id = 'policy-copy-link-btn';
    copyLinkBtn.addEventListener('click', () => {
      copyTextSafe(window.location.href, copyLinkBtn, 'Copy Link for System Browser');
    });

    const isAndroid = /Android/i.test(snapshot.userAgent || '');
    const isDesktopWebView = report.clientContext.type === 'desktop_webview';
    const guideBtn = createEl(
      'button',
      'btn btn-sm',
      isAndroid
        ? 'Preview Android Intent URI'
        : isDesktopWebView
        ? 'Show Open-in-Browser Instructions'
        : 'Show Open-in-Safari Instructions'
    );
    guideBtn.type = 'button';
    guideBtn.id = 'policy-escape-guide-btn';
    guideBtn.addEventListener('click', () => {
      noteEl.hidden = false;
      if (isAndroid) {
        const hostPath = window.location.host + window.location.pathname + window.location.search;
        const intentUri = `intent://${hostPath}#Intent;scheme=https;package=com.android.chrome;end`;
        noteEl.textContent = `Android Chrome Intent fallback: ${intentUri}`;
      } else if (isDesktopWebView) {
        noteEl.textContent =
          'Desktop browser escape instructions: Use the host app\'s "Open in Browser" button or copy the link into Chrome, Safari, Edge, or Firefox for full cookies, extensions, and passkeys.';
      } else {
        noteEl.textContent =
          'iOS Safari escape instructions: Tap the Share or More (•••) icon in the host app toolbar and choose "Open in Safari" so passkeys and existing logins carry over.';
      }
    });

    actionsEl.appendChild(copyLinkBtn);
    actionsEl.appendChild(guideBtn);
    return;
  }

  // Bot / Cloud / Hybrid restriction or step-up challenge
  bar.classList.add('policy-bot');
  titleEl.textContent =
    policy === 'block_or_restrict'
      ? 'High-Risk Automated Traffic — Protected Actions Gated'
      : 'Suspicious Session — Step-Up Verification Recommended';
  bodyEl.textContent =
    'Sensitive routes (checkout, coupons, scraping-prone endpoints) stay gated behind an interactive proof or server-side challenge.';

  const box = createEl('div', 'stepup-box');
  const verifyBtn = createEl(
    'button',
    'btn btn-steel btn-sm',
    state.stepUpVerified ? 'Interactive Proof Passed (Demo)' : 'Run Interactive Step-Up Proof'
  );
  verifyBtn.type = 'button';
  verifyBtn.id = 'policy-stepup-btn';

  const resultSpan = createEl('span', 'stepup-result');
  resultSpan.id = 'policy-stepup-status';
  if (state.stepUpVerified) {
    resultSpan.textContent = 'Verified human pointer interaction in demo gate.';
  }

  verifyBtn.addEventListener('click', (e) => {
    if (e.isTrusted === false) {
      noteEl.hidden = false;
      noteEl.textContent = 'Blocked: synthetic untrusted click event (isTrusted=false).';
      return;
    }
    state.stepUpVerified = true;
    verifyBtn.textContent = 'Interactive Proof Passed (Demo)';
    resultSpan.textContent = 'Verified human pointer interaction in demo gate.';
    noteEl.hidden = false;
    noteEl.textContent =
      'Note: In production, pair client interaction proof with server-issued nonces or Turnstile/WebAuthn verification.';
  });

  box.appendChild(verifyBtn);
  box.appendChild(resultSpan);
  actionsEl.appendChild(box);
}

function renderSignals(signals) {
  const counts = { triggered: 0, suspicious: 0, normal: 0, unavailable: 0 };
  for (const sig of signals) {
    if (counts[sig.status] !== undefined) counts[sig.status] += 1;
  }
  getEl('count-triggered').textContent = String(counts.triggered);
  getEl('count-suspicious').textContent = String(counts.suspicious);
  getEl('count-normal').textContent = String(counts.normal);
  getEl('count-unavailable').textContent = String(counts.unavailable);

  const filtered =
    state.activeCategory === 'all'
      ? signals
      : signals.filter((s) => s.category === state.activeCategory);

  const listEl = getEl('signals-list');
  clearChildren(listEl);

  if (filtered.length === 0) {
    const empty = createEl('div', 'signal-row');
    empty.appendChild(createEl('div', 'signal-detail', 'No signals recorded in this category.'));
    listEl.appendChild(empty);
    return;
  }

  for (const sig of filtered) {
    const row = createEl('div', 'signal-row');

    const titleCol = createEl('div');
    titleCol.appendChild(createEl('div', 'signal-name', sig.name));
    titleCol.appendChild(
      createEl('div', 'signal-cat', CATEGORY_LABELS[sig.category] || sig.category)
    );

    const statusCol = createEl('div');
    let badgeClass = 'badge badge-neutral';
    let statusText = sig.status;
    if (sig.status === 'triggered') {
      badgeClass = sig.category === 'webview' || sig.category === 'custom_tab_svc'
        ? 'badge badge-embedded'
        : 'badge badge-bot';
      statusText = 'Triggered';
    } else if (sig.status === 'suspicious') {
      badgeClass = 'badge badge-embedded';
      statusText = 'Suspicious';
    } else if (sig.status === 'normal') {
      badgeClass = 'badge badge-allow';
      statusText = 'Normal';
    } else {
      statusText = 'Unavailable';
    }
    statusCol.appendChild(createEl('span', badgeClass, statusText));

    const weightText =
      sig.weight > 0 ? `+${sig.weight}` : sig.weight < 0 ? String(sig.weight) : '0';
    const weightClass =
      sig.weight > 0
        ? 'signal-weight positive'
        : sig.weight < 0
        ? 'signal-weight negative'
        : 'signal-weight';
    const weightCol = createEl('div', weightClass, weightText);

    const observedCol = createEl('div', 'signal-observed', sig.observed || '—');
    const detailCol = createEl('div', 'signal-detail', sig.detail || '');

    row.appendChild(titleCol);
    row.appendChild(statusCol);
    row.appendChild(weightCol);
    row.appendChild(observedCol);
    row.appendChild(detailCol);
    listEl.appendChild(row);
  }
}

function renderAll() {
  const { isSimulated, profile, snapshot, serverSignals, behaviorStats } = getCurrentInputs();
  const report = analyzeSnapshot(snapshot, serverSignals, behaviorStats);
  state.currentReport = { report, snapshot, serverSignals, behaviorStats };

  // Header status badge
  const headerDot = getEl('header-status-dot');
  const headerText = getEl('header-status-text');
  headerDot.classList.remove('status-allow', 'status-embedded', 'status-bot');
  if (report.botAssessment.isLikelyBot) {
    headerDot.classList.add('status-bot');
    headerText.textContent = `Bot Risk ${report.botAssessment.score}/100`;
  } else if (report.clientContext.isEmbedded) {
    headerDot.classList.add('status-embedded');
    headerText.textContent = report.clientContext.hostApp || 'Embedded Browser';
  } else {
    headerDot.classList.add('status-allow');
    headerText.textContent = 'Standard Browser';
  }

  // Simulator Banner
  const simBanner = getEl('sim-active-banner');
  if (isSimulated && profile) {
    simBanner.hidden = false;
    getEl('sim-banner-desc').textContent = `${profile.label} — ${profile.description}`;
    getEl('verdict-source-label').textContent = `Simulated Profile · ${profile.label}`;
  } else {
    simBanner.hidden = true;
    getEl('verdict-source-label').textContent = serverSignals
      ? 'Live Session Inspection (Client + Server Headers)'
      : 'Live Session Inspection (Client-Only Mode)';
  }

  // Verdict Title & Policy Badge
  getEl('verdict-title').textContent = VERDICT_TITLES[report.verdict] || report.verdict;
  getEl('verdict-summary').textContent = report.summary;

  const policyBadge = getEl('verdict-policy-badge');
  policyBadge.className = 'badge';
  if (report.policy === 'allow') policyBadge.classList.add('badge-allow');
  else if (report.policy === 'prompt_open_external') policyBadge.classList.add('badge-embedded');
  else policyBadge.classList.add('badge-bot');
  policyBadge.textContent = POLICY_LABELS[report.policy] || report.policy;

  // Risk Score Meter
  const score = report.botAssessment.score;
  getEl('bot-score-readout').textContent = `${score} / 100`;
  const progressbar = getEl('bot-risk-progressbar');
  progressbar.setAttribute('aria-valuenow', String(score));
  const fill = getEl('bot-risk-fill');
  fill.style.width = `${score}%`;
  if (score >= 45) fill.style.backgroundColor = 'var(--crimson)';
  else if (score >= 20) fill.style.backgroundColor = 'var(--amber)';
  else fill.style.backgroundColor = 'var(--emerald)';

  // Container readout
  getEl('container-label-readout').textContent = report.clientContext.label;
  const confBadge = getEl('container-confidence-badge');
  confBadge.className = 'badge';
  if (report.clientContext.confidence === 'high') confBadge.classList.add('badge-info');
  else confBadge.classList.add('badge-neutral');
  confBadge.textContent = `${report.clientContext.confidence} confidence`;

  // 4-field telemetry summary
  getEl('kv-os-engine').textContent = `${report.clientContext.os} · ${report.clientContext.engine}`;
  getEl('kv-webgl').textContent =
    snapshot.webgl?.renderer || (snapshot.webgl?.supported ? 'WebGL Enabled' : 'Unavailable');

  if (behaviorStats) {
    if (
      (behaviorStats.untrustedEvents || 0) > 0 ||
      (behaviorStats.syntheticInputs || 0) > 0 ||
      (behaviorStats.zeroCoordClicks || 0) > 0
    ) {
      getEl('kv-behavior').textContent = 'Synthetic events';
    } else if (
      (behaviorStats.orphanClicks || 0) > 0 ||
      (behaviorStats.exactCenterClicks || 0) >= 2 ||
      (behaviorStats.zeroHoldTouchClicks || 0) >= 2 ||
      (behaviorStats.rapidMultiTargetClicks || 0) > 0 ||
      (behaviorStats.teleportedMouseClicks || 0) >= 2 ||
      (behaviorStats.linearMousePaths || 0) > 0 ||
      (behaviorStats.programmaticScrolls || 0) >= 2
    ) {
      getEl('kv-behavior').textContent = 'Robotic interaction';
    } else if (behaviorStats.organicCurvature) {
      getEl('kv-behavior').textContent = `Organic (${behaviorStats.pointerMoves} moves)`;
    } else if ((behaviorStats.trustedClicks || 0) > 0) {
      getEl('kv-behavior').textContent = `${behaviorStats.trustedClicks} clicks · ${behaviorStats.pointerMoves} moves`;
    } else {
      getEl('kv-behavior').textContent = `${behaviorStats.pointerMoves} moves`;
    }
  } else {
    getEl('kv-behavior').textContent = 'Not sampled';
  }

  if (serverSignals) {
    getEl('kv-server').textContent = serverSignals.xRequestedWith
      ? `X-Req: ${serverSignals.xRequestedWith}`
      : serverSignals.cloudProviderMatch
      ? `${serverSignals.cloudProviderMatch.provider} IP`
      : 'Headers OK';
  } else {
    getEl('kv-server').textContent = 'Client-only';
  }

  renderPolicyBar(report, snapshot);
  renderSignals(report.signals);
}

function setupSimulatorTabs() {
  const container = getEl('simulator-tabs');
  for (const profile of SIMULATION_PROFILES) {
    const btn = createEl('button', 'sim-tab', profile.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', 'false');
    btn.dataset.profile = profile.id;
    btn.id = `sim-tab-${profile.id}`;
    container.appendChild(btn);
  }

  container.addEventListener('click', (e) => {
    const tab = e.target.closest('.sim-tab');
    if (!tab) return;
    const profileId = tab.dataset.profile;
    if (!profileId) return;

    state.activeProfileId = profileId;
    state.stepUpVerified = false;
    for (const el of container.querySelectorAll('.sim-tab')) {
      const isSelected = el.dataset.profile === profileId;
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    }
    renderAll();
  });

  getEl('sim-reset-live-btn').addEventListener('click', () => {
    state.activeProfileId = 'live';
    state.stepUpVerified = false;
    for (const el of container.querySelectorAll('.sim-tab')) {
      const isSelected = el.dataset.profile === 'live';
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    }
    renderAll();
  });
}

function setupFilterTabs() {
  const container = getEl('signal-filter-tabs');
  container.addEventListener('click', (e) => {
    const tab = e.target.closest('.filter-tab');
    if (!tab) return;
    const category = tab.dataset.category;
    if (!category) return;
    state.activeCategory = category;
    for (const el of container.querySelectorAll('.filter-tab')) {
      el.classList.toggle('active', el.dataset.category === category);
    }
    if (state.currentReport) {
      renderSignals(state.currentReport.report.signals);
    }
  });
}

function setupExportAndSnippetButtons() {
  const copyJsonBtn = getEl('copy-json-btn');
  copyJsonBtn.addEventListener('click', () => {
    if (!state.currentReport) return;
    const json = JSON.stringify(state.currentReport, null, 2);
    copyTextSafe(json, copyJsonBtn, 'Copy JSON Report');
  });

  const downloadJsonBtn = getEl('download-json-btn');
  downloadJsonBtn.addEventListener('click', () => {
    if (!state.currentReport) return;
    const json = JSON.stringify(state.currentReport, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.dataset.clientlensInternal = 'true';
    a.href = url;
    a.download = `clientlens-report-${state.activeProfileId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  const copyClientBtn = getEl('copy-client-snippet-btn');
  copyClientBtn.addEventListener('click', () => {
    copyTextSafe(getEl('client-snippet-code').textContent, copyClientBtn, 'Copy Snippet');
  });

  const copyServerBtn = getEl('copy-server-snippet-btn');
  copyServerBtn.addEventListener('click', () => {
    copyTextSafe(getEl('server-snippet-code').textContent, copyServerBtn, 'Copy Snippet');
  });
}

async function init() {
  setupSimulatorTabs();
  setupFilterTabs();
  setupExportAndSnippetButtons();

  const tracker = createBehaviorTracker((stats) => {
    state.liveBehaviorStats = stats;
    if (state.activeProfileId === 'live') {
      renderAll();
    }
  });
  state.liveBehaviorStats = tracker.getStats();

  const [snapshot, serverSignals] = await Promise.all([
    collectClientSnapshot(),
    fetchServerSignalsWithTimeout(1500),
  ]);

  state.liveSnapshot = snapshot;
  state.liveServerSignals = serverSignals;

  renderAll();

  const customInspectUrl = getConfiguredInspectUrl();
  let isSameOriginInspect = !customInspectUrl;
  if (customInspectUrl && typeof window !== 'undefined') {
    try {
      isSameOriginInspect =
        new URL(customInspectUrl, window.location.href).origin === window.location.origin;
    } catch {
      isSameOriginInspect = false;
    }
  }

  if (serverSignals && state.currentReport && isSameOriginInspect) {
    fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verdict: state.currentReport.report.verdict,
        policy: state.currentReport.report.policy,
        score: state.currentReport.report.botAssessment.score,
        clientType: state.currentReport.report.clientContext.type,
      }),
    }).catch(() => {});
  }
}

init();
