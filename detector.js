/**
 * ClientLens Detection Engine (detector.js)
 * Pure ESM module compatible with both modern browsers and Node.js.
 * Performs dual-axis inspection:
 *   Axis 1: Automation & Cloud/Headless Browser Detection (botAssessment)
 *   Axis 2: Embedded Client Container / WebView / In-App Browser Detection (clientContext)
 */

const AUTOMATION_GLOBAL_KEYS = [
  '__playwright__binding__',
  '__pwInitScripts',
  '__puppeteer_evaluation_script__',
  '_selenium',
  'callSelenium',
  '__webdriver_evaluate',
  '__driver_evaluate',
  '__webdriver_script_fn',
  '__webdriver_unwrapped',
  '__fxdriver_evaluate',
  '_phantom',
  'callPhantom',
  '__nightmare',
  'domAutomation',
  'domAutomationController',
  'Cypress',
];

const WEBVIEW_BRIDGES = [
  { name: 'webkit.messageHandlers', check: (w) => Boolean(w.webkit && w.webkit.messageHandlers) },
  { name: 'ReactNativeWebView', check: (w) => Boolean(w.ReactNativeWebView) },
  { name: 'flutter_inappwebview', check: (w) => Boolean(w.flutter_inappwebview) },
  { name: 'Android', check: (w) => typeof w.Android === 'object' && w.Android !== null },
  { name: 'AndroidInterface', check: (w) => Boolean(w.AndroidInterface) },
  { name: 'Capacitor', check: (w) => Boolean(w.Capacitor && w.Capacitor.isNativePlatform) },
  { name: 'cordova', check: (w) => Boolean(w.cordova) },
  { name: 'WeixinJSBridge', check: (w) => Boolean(w.WeixinJSBridge) },
  { name: 'TelegramWebviewProxy', check: (w) => Boolean(w.TelegramWebviewProxy) },
  { name: 'Telegram.WebApp', check: (w) => Boolean(w.Telegram && w.Telegram.WebApp && w.Telegram.WebApp.initData !== undefined) },
];

const BRANDED_IN_APP_RULES = [
  { app: 'Instagram', pattern: /\bInstagram\b/i },
  { app: 'Facebook', pattern: /\b(FBAN|FBAV|FB_IAB|FBIOS|FB4A)\b/i },
  { app: 'TikTok', pattern: /\b(BytedanceWebview|TikTok|musical_ly|trill)\b/i },
  { app: 'WeChat', pattern: /\bMicroMessenger\b/i, bridge: 'WeixinJSBridge' },
  { app: 'LINE', pattern: /\bLine\/[\d.]+/i },
  { app: 'LinkedIn', pattern: /\bLinkedInApp\b/i },
  { app: 'Snapchat', pattern: /\bSnapchat\b/i },
  { app: 'Twitter / X', pattern: /\b(TwitterAndroid|Twitter for iPhone|Twitter)\b/i },
  { app: 'Pinterest', pattern: /\bPinterest\b/i },
  { app: 'Google Search App', pattern: /\bGSA\/[\d.]+/i },
  { app: 'Telegram', pattern: /\bTelegram\b/i, bridge: 'TelegramWebviewProxy' },
  { app: 'Slack', pattern: /\bSlack\b/i },
  { app: 'Discord', pattern: /\bDiscord\b/i },
  { app: 'Reddit', pattern: /\bReddit\b/i },
  { app: 'KakaoTalk', pattern: /\bKAKAOTALK\b/i },
  { app: 'WhatsApp', pattern: /\bWhatsApp\b/i },
  { app: 'Naver', pattern: /NAVER\(inapp/i },
];

const NON_UTC_REGIONAL_LANGS =
  /^(en-(US|CA|AU|NZ|IN)|es-(MX|AR|CO|CL|PE)|pt-BR|fr-CA|ja-JP|ko-KR|zh-(CN|TW|HK)|de-(DE|AT|CH)|it-IT|nl-NL|pl-PL|ru-RU|tr-TR|hi-IN|vi-VN|th-TH|id-ID)/i;

function safeProbe(fn, fallback) {
  try {
    const val = fn();
    return val === undefined ? fallback : val;
  } catch {
    return fallback;
  }
}

/**
 * Collects a plain JSON-serializable snapshot of browser signals.
 * Safe to invoke only in browser contexts (returns minimal fallback if window/navigator missing).
 */
export async function collectClientSnapshot() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      userAgent: 'Node.js Runtime',
      platform: 'Node',
      vendor: '',
      languages: [],
      hardwareConcurrency: null,
      deviceMemory: null,
      maxTouchPoints: 0,
      devicePixelRatio: 1,
      userAgentData: null,
      webdriver: false,
      webdriverOwnProperty: false,
      automationGlobals: [],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: null,
      notificationPermissionMismatch: false,
      webgl: { supported: false, vendor: '', renderer: '' },
      screen: { width: 0, height: 0, availWidth: 0, availHeight: 0 },
      viewport: { innerWidth: 0, innerHeight: 0, outerWidth: 0, outerHeight: 0 },
      isFullscreen: false,
      pointerFine: false,
      canHover: false,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: [],
      referrer: '',
      historyLength: 0,
      hasOpener: false,
      navigationType: 'unknown',
      timeZone: 'UTC',
      timezoneOffset: 0,
      speechVoicesCount: 0,
      storageAvailable: { localStorage: false, sessionStorage: false, cookiesEnabled: false },
    };
  }

  const userAgent = safeProbe(() => String(navigator.userAgent || ''), '');
  const platform = safeProbe(() => String(navigator.platform || ''), '');
  const vendor = safeProbe(() => String(navigator.vendor || ''), '');
  const languages = safeProbe(
    () => (Array.isArray(navigator.languages) ? navigator.languages.map(String) : navigator.language ? [String(navigator.language)] : []),
    []
  );
  const hardwareConcurrency = safeProbe(
    () => (typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null),
    null
  );
  const deviceMemory = safeProbe(
    () => (typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null),
    null
  );
  const maxTouchPoints = safeProbe(
    () => (typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0),
    0
  );
  const devicePixelRatio = safeProbe(
    () => (typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 1),
    1
  );

  const userAgentData = safeProbe(() => {
    const uad = navigator.userAgentData;
    if (!uad) return null;
    return {
      mobile: Boolean(uad.mobile),
      platform: String(uad.platform || ''),
      brands: Array.isArray(uad.brands)
        ? uad.brands.map((b) => ({ brand: String(b.brand || ''), version: String(b.version || '') }))
        : [],
    };
  }, null);

  const webdriver = safeProbe(() => Boolean(navigator.webdriver), false);
  const webdriverOwnProperty = safeProbe(
    () => Object.prototype.hasOwnProperty.call(navigator, 'webdriver'),
    false
  );

  const automationGlobals = safeProbe(() => {
    const found = [];
    for (const key of AUTOMATION_GLOBAL_KEYS) {
      if (key in window && window[key] !== undefined) {
        found.push(key);
      } else if (typeof document !== 'undefined' && key in document && document[key] !== undefined) {
        found.push(`document.${key}`);
      }
    }
    try {
      const docKeys = typeof document !== 'undefined' ? Object.keys(document) : [];
      for (const k of docKeys) {
        if (/^\$?cdc_/.test(k)) {
          found.push(k);
        }
      }
      const winKeys = Object.getOwnPropertyNames(window);
      for (const k of winKeys) {
        if (/^\$?cdc_/.test(k) && !found.includes(k)) {
          found.push(k);
        }
      }
    } catch {
      // Ignore cross-origin or restricted enumeration errors
    }
    return found;
  }, []);

  const tamperedApis = safeProbe(() => {
    const list = [];
    const fnToString = Function.prototype.toString;
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const s = fnToString.call(navigator.permissions.query);
      if (!/\[native code\]/.test(s)) {
        list.push('navigator.permissions.query');
      }
    }
    if (typeof WebGLRenderingContext !== 'undefined' && WebGLRenderingContext.prototype?.getParameter) {
      const s = fnToString.call(WebGLRenderingContext.prototype.getParameter);
      if (!/\[native code\]/.test(s)) {
        list.push('WebGLRenderingContext.prototype.getParameter');
      }
    }
    return list;
  }, []);

  const hasChromeObject = safeProbe(() => typeof window.chrome !== 'undefined', false);
  const pluginsCount = safeProbe(() => (navigator.plugins ? navigator.plugins.length : 0), 0);
  const pdfViewerEnabled = safeProbe(
    () => (typeof navigator.pdfViewerEnabled === 'boolean' ? navigator.pdfViewerEnabled : null),
    null
  );

  let notificationPermissionMismatch = false;
  try {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'denied' &&
      navigator.permissions &&
      typeof navigator.permissions.query === 'function'
    ) {
      const perm = await Promise.race([
        navigator.permissions.query({ name: 'notifications' }),
        new Promise((resolve) => setTimeout(() => resolve(null), 300)),
      ]);
      if (perm && perm.state === 'prompt') {
        notificationPermissionMismatch = true;
      }
    }
  } catch {
    notificationPermissionMismatch = false;
  }

  const webgl = safeProbe(() => {
    if (typeof document === 'undefined') return { supported: false, vendor: '', renderer: '' };
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return { supported: false, vendor: '', renderer: '' };
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      return {
        supported: true,
        vendor: String(gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL) || ''),
        renderer: String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || ''),
      };
    }
    return {
      supported: true,
      vendor: String(gl.getParameter(gl.VENDOR) || ''),
      renderer: String(gl.getParameter(gl.RENDERER) || ''),
    };
  }, { supported: false, vendor: '', renderer: '' });

  const screen = safeProbe(
    () => ({
      width: Number(window.screen?.width || 0),
      height: Number(window.screen?.height || 0),
      availWidth: Number(window.screen?.availWidth || 0),
      availHeight: Number(window.screen?.availHeight || 0),
    }),
    { width: 0, height: 0, availWidth: 0, availHeight: 0 }
  );

  const viewport = safeProbe(
    () => ({
      innerWidth: Number(window.innerWidth || 0),
      innerHeight: Number(window.innerHeight || 0),
      outerWidth: Number(window.outerWidth || 0),
      outerHeight: Number(window.outerHeight || 0),
    }),
    { innerWidth: 0, innerHeight: 0, outerWidth: 0, outerHeight: 0 }
  );

  const isFullscreen = safeProbe(() => Boolean(document.fullscreenElement), false);
  const pointerFine = safeProbe(() => Boolean(window.matchMedia?.('(pointer: fine)').matches), false);
  const canHover = safeProbe(() => Boolean(window.matchMedia?.('(hover: hover)').matches), false);
  const displayModeStandalone = safeProbe(
    () => Boolean(window.matchMedia?.('(display-mode: standalone)').matches),
    false
  );
  const iosStandalone = safeProbe(() => navigator.standalone === true, false);

  const webviewBridges = safeProbe(() => {
    const found = [];
    for (const rule of WEBVIEW_BRIDGES) {
      try {
        if (rule.check(window)) found.push(rule.name);
      } catch {
        // Ignore bridge access errors
      }
    }
    return found;
  }, []);

  const referrer = safeProbe(() => String(document.referrer || ''), '');
  const historyLength = safeProbe(() => Number(window.history?.length || 0), 0);
  const hasOpener = safeProbe(() => Boolean(window.opener), false);
  const navigationType = safeProbe(() => {
    const entries = performance.getEntriesByType?.('navigation');
    if (entries && entries.length > 0 && entries[0].type) {
      return String(entries[0].type);
    }
    return 'unknown';
  }, 'unknown');

  const timeZone = safeProbe(() => String(Intl.DateTimeFormat().resolvedOptions().timeZone || ''), '');
  const timezoneOffset = safeProbe(() => new Date().getTimezoneOffset(), 0);
  const speechVoicesCount = safeProbe(
    () => (window.speechSynthesis && typeof window.speechSynthesis.getVoices === 'function'
      ? window.speechSynthesis.getVoices().length
      : 0),
    0
  );

  const storageAvailable = safeProbe(() => {
    let ls = false;
    let ss = false;
    try {
      window.localStorage.setItem('__cl_probe', '1');
      window.localStorage.removeItem('__cl_probe');
      ls = true;
    } catch {
      ls = false;
    }
    try {
      window.sessionStorage.setItem('__cl_probe', '1');
      window.sessionStorage.removeItem('__cl_probe');
      ss = true;
    } catch {
      ss = false;
    }
    return {
      localStorage: ls,
      sessionStorage: ss,
      cookiesEnabled: Boolean(navigator.cookieEnabled),
    };
  }, { localStorage: false, sessionStorage: false, cookiesEnabled: false });

  return {
    userAgent,
    platform,
    vendor,
    languages,
    hardwareConcurrency,
    deviceMemory,
    maxTouchPoints,
    devicePixelRatio,
    userAgentData,
    webdriver,
    webdriverOwnProperty,
    automationGlobals,
    tamperedApis,
    hasChromeObject,
    pluginsCount,
    pdfViewerEnabled,
    notificationPermissionMismatch,
    webgl,
    screen,
    viewport,
    isFullscreen,
    pointerFine,
    canHover,
    displayModeStandalone,
    iosStandalone,
    webviewBridges,
    referrer,
    historyLength,
    hasOpener,
    navigationType,
    timeZone,
    timezoneOffset,
    speechVoicesCount,
    storageAvailable,
  };
}

/**
 * Tracks organic user interaction patterns in the browser.
 */
export function createBehaviorTracker(onUpdate) {
  const stats = {
    pointerMoves: 0,
    organicCurvature: false,
    untrustedEvents: 0,
    zeroCoordClicks: 0,
    scrollEvents: 0,
    hasFocus: typeof document !== 'undefined' ? safeProbe(() => document.hasFocus(), true) : true,
  };

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      getStats: () => ({ ...stats }),
      destroy: () => {},
    };
  }

  const samples = [];
  let timer = null;

  function scheduleNotify() {
    if (typeof onUpdate !== 'function') return;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      onUpdate({ ...stats });
    }, 200);
  }

  function onPointerMove(e) {
    if (e.isTrusted === false) {
      stats.untrustedEvents += 1;
      scheduleNotify();
      return;
    }
    stats.pointerMoves += 1;
    if (samples.length < 30) {
      samples.push({ x: e.clientX, y: e.clientY });
    } else {
      samples.shift();
      samples.push({ x: e.clientX, y: e.clientY });
    }
    if (!stats.organicCurvature && samples.length >= 6) {
      // Check non-collinearity across sampled points (area of triangle > threshold)
      const p0 = samples[0];
      const pMid = samples[Math.floor(samples.length / 2)];
      const pLast = samples[samples.length - 1];
      const cross = Math.abs(
        (pMid.x - p0.x) * (pLast.y - p0.y) - (pMid.y - p0.y) * (pLast.x - p0.x)
      );
      if (cross > 120) {
        stats.organicCurvature = true;
      }
    }
    scheduleNotify();
  }

  function onClick(e) {
    if (e.isTrusted === false) {
      stats.untrustedEvents += 1;
    } else if (e.clientX === 0 && e.clientY === 0 && e.detail > 0) {
      stats.zeroCoordClicks += 1;
    }
    scheduleNotify();
  }

  function onPointerDown(e) {
    if (e.isTrusted === false) {
      stats.untrustedEvents += 1;
      scheduleNotify();
    }
  }

  function onScroll() {
    stats.scrollEvents += 1;
    scheduleNotify();
  }

  function onFocus() {
    stats.hasFocus = true;
    scheduleNotify();
  }

  function onBlur() {
    stats.hasFocus = false;
    scheduleNotify();
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('click', onClick, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('focus', onFocus, { passive: true });
  window.addEventListener('blur', onBlur, { passive: true });

  return {
    getStats: () => ({ ...stats }),
    destroy: () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    },
  };
}

function parseFriendlyEnvironment(ua = '', platform = '', maxTouchPoints = 0) {
  let os = 'Unknown OS';
  if (/iPhone|iPod/i.test(ua)) os = 'iOS';
  else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) os = 'iPadOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua) || /Win32|Win64/i.test(platform)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua) || /Linux/i.test(platform)) os = 'Linux';

  let engine = 'Unknown Browser';
  if (/HeadlessChrome/i.test(ua)) engine = 'Headless Chrome';
  else if (/Edg\/|EdgiOS\/|EdgA\//i.test(ua)) engine = 'Microsoft Edge';
  else if (/OPR\/|OPiOS\//i.test(ua)) engine = 'Opera';
  else if (/SamsungBrowser\//i.test(ua)) engine = 'Samsung Internet';
  else if (/Firefox\/|FxiOS\//i.test(ua)) engine = 'Firefox';
  else if (/CriOS\//i.test(ua)) engine = 'Chrome (iOS)';
  else if (/Chrome\//i.test(ua)) engine = 'Chrome';
  else if (/Safari\//i.test(ua)) engine = 'Safari';
  else if (/AppleWebKit\//i.test(ua)) engine = 'AppleWebKit';

  return { os, engine };
}

function isDesktopChromeClaim(ua = '') {
  return (
    /Chrome\/\d+/i.test(ua) &&
    !/Mobile|Android|iPhone|iPad|iPod|Edg\/|OPR\/|Brave|Vivaldi|SamsungBrowser|CriOS|wv\)/i.test(ua)
  );
}

/**
 * Pure, deterministic dual-axis evaluation of client + server + behavior signals.
 */
export function analyzeSnapshot(snapshot = {}, serverSignals = null, behaviorStats = null) {
  const s = snapshot || {};
  const ua = String(s.userAgent || '');
  const platform = String(s.platform || '');
  const languages = Array.isArray(s.languages) ? s.languages : [];
  const webgl = s.webgl || { supported: false, vendor: '', renderer: '' };
  const renderer = String(webgl.renderer || '');
  const viewport = s.viewport || { innerWidth: 0, innerHeight: 0, outerWidth: 0, outerHeight: 0 };
  const screen = s.screen || { width: 0, height: 0, availWidth: 0, availHeight: 0 };
  const bridges = Array.isArray(s.webviewBridges) ? s.webviewBridges : [];
  const automationGlobals = Array.isArray(s.automationGlobals) ? s.automationGlobals : [];
  const tamperedApis = Array.isArray(s.tamperedApis) ? s.tamperedApis : [];
  const uadBrands = Array.isArray(s.userAgentData?.brands) ? s.userAgentData.brands : [];

  const signals = [];
  let botScore = 0;

  let hasHardBotProof = false;
  let hasCloudInfraSignal = false;
  let headlessUaFired = false;
  let webdriverFired = false;
  let headlessGeoFired = false;
  let automationGlobalsFired = false;
  let cloudDatacenterIpFired = false;

  // ---------------------------------------------------------------------------
  // AXIS 1: AUTOMATION & CLOUD BROWSER SIGNALS
  // ---------------------------------------------------------------------------

  // 1. navigator.webdriver
  if (s.webdriver === true) {
    botScore += 45;
    hasHardBotProof = true;
    webdriverFired = true;
    signals.push({
      id: 'navigator_webdriver',
      category: 'cloud_bot',
      name: 'navigator.webdriver Flag',
      status: 'triggered',
      weight: 45,
      observed: 'true',
      detail: 'WebDriver automation flag is explicitly enabled by the browser runtime.',
    });
  } else {
    signals.push({
      id: 'navigator_webdriver',
      category: 'cloud_bot',
      name: 'navigator.webdriver Flag',
      status: 'normal',
      weight: 0,
      observed: 'false',
      detail: 'Standard non-automated navigator.webdriver state.',
    });
  }

  // 2. Automation framework globals
  if (automationGlobals.length > 0) {
    botScore += 45;
    hasHardBotProof = true;
    automationGlobalsFired = true;
    signals.push({
      id: 'automation_globals',
      category: 'cloud_bot',
      name: 'Automation Runtime Globals',
      status: 'triggered',
      weight: 45,
      observed: automationGlobals.join(', '),
      detail: 'Framework injection artifacts (Playwright, Puppeteer, Selenium, or CDC tokens) found in DOM/window.',
    });
  } else {
    signals.push({
      id: 'automation_globals',
      category: 'cloud_bot',
      name: 'Automation Runtime Globals',
      status: 'normal',
      weight: 0,
      observed: 'None detected',
      detail: 'No Playwright, Puppeteer, Selenium, or ChromeDriver global hooks present.',
    });
  }

  // 3. Headless / Automation User-Agent or Client Hints brands
  const headlessUaPattern =
    /HeadlessChrome|Playwright|Puppeteer|PhantomJS|Selenium|WebDriver|Scrapy|curl\/|Wget\/|python-requests|Go-http-client|node-fetch|undici|aiohttp|httpx|\b(Googlebot|bingbot|Baiduspider|YandexBot|DuckDuckBot|Slurp)\b/i;
  const headlessBrand = uadBrands.find((b) => /HeadlessChrome|Playwright|Puppeteer/i.test(b.brand));
  if (headlessUaPattern.test(ua) || headlessBrand) {
    botScore += 40;
    hasHardBotProof = true;
    headlessUaFired = true;
    signals.push({
      id: 'headless_user_agent',
      category: 'cloud_bot',
      name: 'Headless / Automation UA Signature',
      status: 'triggered',
      weight: 40,
      observed: headlessBrand ? `${headlessBrand.brand} (${ua.slice(0, 80)})` : ua.slice(0, 120),
      detail: 'User-Agent or Sec-CH-UA brand explicitly identifies an automated or headless client.',
    });
  } else {
    signals.push({
      id: 'headless_user_agent',
      category: 'cloud_bot',
      name: 'Headless / Automation UA Signature',
      status: 'normal',
      weight: 0,
      observed: ua ? ua.slice(0, 90) + (ua.length > 90 ? '…' : '') : 'Empty UA',
      detail: 'No explicit headless or scraper identifier in User-Agent.',
    });
  }

  // 4. Stealth / API Tampering
  if (s.webdriverOwnProperty === true && s.webdriver !== true) {
    botScore += 25;
    signals.push({
      id: 'stealth_webdriver_override',
      category: 'cloud_bot',
      name: 'Stealth WebDriver Property Override',
      status: 'triggered',
      weight: 25,
      observed: 'ownProperty=true, value=false',
      detail: 'navigator defines an own "webdriver" property overriding the prototype getter (common stealth evasion).',
    });
  } else {
    signals.push({
      id: 'stealth_webdriver_override',
      category: 'cloud_bot',
      name: 'Stealth WebDriver Property Override',
      status: 'normal',
      weight: 0,
      observed: s.webdriverOwnProperty ? 'ownProperty=true (matches value)' : 'Prototype getter intact',
      detail: 'No hidden property override masking navigator.webdriver.',
    });
  }

  if (tamperedApis.length > 0) {
    botScore += 18;
    signals.push({
      id: 'tampered_native_apis',
      category: 'cloud_bot',
      name: 'Patched Native Browser APIs',
      status: 'triggered',
      weight: 18,
      observed: tamperedApis.join(', '),
      detail: 'Function.prototype.toString indicates JS monkey-patching on core browser APIs.',
    });
  } else {
    signals.push({
      id: 'tampered_native_apis',
      category: 'cloud_bot',
      name: 'Patched Native Browser APIs',
      status: 'normal',
      weight: 0,
      observed: '[native code] intact',
      detail: 'Permissions and WebGL methods pass native function signature checks.',
    });
  }

  // 5. Cloud / Software GPU WebGL Renderer
  const strongCloudGpu = /swiftshader|llvmpipe|softpipe|mesa offscreen|lavapipe/i.test(renderer);
  const vmGpu = /microsoft basic render driver|vmware|svga3d|virtualbox|vbox|qemu|bochs|virgl|parallels/i.test(renderer);
  if (strongCloudGpu) {
    botScore += 30;
    hasCloudInfraSignal = true;
    signals.push({
      id: 'cloud_webgl_renderer',
      category: 'cloud_bot',
      name: 'Cloud / Software WebGL Renderer',
      status: 'triggered',
      weight: 30,
      observed: renderer,
      detail: 'Software rasterizer (SwiftShader / llvmpipe / Mesa) strongly indicates a headless cloud container or VM without physical GPU.',
    });
  } else if (vmGpu) {
    botScore += 20;
    hasCloudInfraSignal = true;
    signals.push({
      id: 'cloud_webgl_renderer',
      category: 'cloud_bot',
      name: 'Cloud / Virtualized GPU Renderer',
      status: 'suspicious',
      weight: 20,
      observed: renderer,
      detail: 'Virtual machine display adapter detected via WEBGL_debug_renderer_info.',
    });
  } else if (webgl.supported) {
    signals.push({
      id: 'cloud_webgl_renderer',
      category: 'cloud_bot',
      name: 'Hardware WebGL Renderer',
      status: 'normal',
      weight: 0,
      observed: renderer || 'Generic WebGL Renderer',
      detail: 'Hardware or standard platform graphics driver reported.',
    });
  } else {
    signals.push({
      id: 'cloud_webgl_renderer',
      category: 'cloud_bot',
      name: 'Hardware WebGL Renderer',
      status: 'unavailable',
      weight: 0,
      observed: 'WebGL unavailable',
      detail: 'WebGL context could not be initialized in this environment.',
    });
  }

  // 6. Cross-Signal OS / Platform / GPU Mismatch
  const claimsWindows = /Windows NT/i.test(ua);
  const claimsMac = /Macintosh|Mac OS X/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua);
  const claimsIos = /iPhone|iPad|iPod/i.test(ua);
  const platformIsLinux = /Linux/i.test(platform) && !/Android/i.test(ua);
  const platformIsWin = /Win/i.test(platform);
  const platformIsMac = /Mac/i.test(platform);

  const osMismatchReasons = [];
  if (claimsWindows && (platformIsLinux || platformIsMac)) {
    osMismatchReasons.push(`UA claims Windows but navigator.platform is "${platform}"`);
  }
  if (claimsMac && (platformIsLinux || platformIsWin)) {
    osMismatchReasons.push(`UA claims macOS but navigator.platform is "${platform}"`);
  }
  if (claimsIos && (platformIsLinux || platformIsWin || /Android/i.test(platform))) {
    osMismatchReasons.push(`UA claims iOS but navigator.platform is "${platform}"`);
  }
  if ((claimsMac || claimsIos) && /swiftshader|llvmpipe|softpipe|mesa|direct3d/i.test(renderer)) {
    osMismatchReasons.push(`Apple UA paired with non-Apple GPU "${renderer}"`);
  }

  if (osMismatchReasons.length > 0) {
    botScore += 30;
    if (platformIsLinux || /swiftshader|llvmpipe|mesa/i.test(renderer)) {
      hasCloudInfraSignal = true;
    }
    signals.push({
      id: 'os_platform_gpu_mismatch',
      category: 'consistency',
      name: 'OS / Platform / GPU Consistency',
      status: 'triggered',
      weight: 30,
      observed: osMismatchReasons.join('; '),
      detail: 'Spoofed User-Agent contradicts underlying OS platform or graphics hardware.',
    });
  } else {
    signals.push({
      id: 'os_platform_gpu_mismatch',
      category: 'consistency',
      name: 'OS / Platform / GPU Consistency',
      status: 'normal',
      weight: 0,
      observed: `UA matches platform (${platform || 'unspecified'})`,
      detail: 'Claimed OS, navigator.platform, and GPU architecture are internally consistent.',
    });
  }

  // 7. Mobile UA Spoofing from Desktop / Cloud
  const claimsMobile = /iPhone|iPod|Android.*Mobile/i.test(ua);
  const noTouchDesktopInput =
    claimsMobile &&
    (s.maxTouchPoints ?? 0) === 0 &&
    s.pointerFine === true &&
    s.canHover === true;
  const iphoneLowDpr = /iPhone/i.test(ua) && s.devicePixelRatio === 1;

  if (noTouchDesktopInput || iphoneLowDpr) {
    const weight = noTouchDesktopInput ? 25 : 20;
    botScore += weight;
    signals.push({
      id: 'mobile_ua_spoofing',
      category: 'consistency',
      name: 'Mobile Touch & Input Consistency',
      status: 'triggered',
      weight,
      observed: noTouchDesktopInput
        ? `Mobile UA with maxTouchPoints=0, pointer:fine, hover:hover`
        : `iPhone UA with devicePixelRatio=1`,
      detail: 'Mobile User-Agent fails physical touchscreen and display density checks.',
    });
  } else {
    signals.push({
      id: 'mobile_ua_spoofing',
      category: 'consistency',
      name: 'Mobile Touch & Input Consistency',
      status: 'normal',
      weight: 0,
      observed: `touchPoints=${s.maxTouchPoints ?? 0}, dpr=${s.devicePixelRatio ?? 1}`,
      detail: 'Touch capabilities and pixel ratio match claimed device form factor.',
    });
  }

  // 8. Headless Window Geometry
  const zeroOuterDims =
    (viewport.outerWidth === 0 || viewport.outerHeight === 0) && viewport.innerWidth > 0;
  const default800x600 =
    !s.isFullscreen &&
    !claimsMobile &&
    viewport.innerWidth === 800 &&
    viewport.innerHeight === 600 &&
    viewport.outerWidth === 800 &&
    viewport.outerHeight === 600;

  if (zeroOuterDims) {
    botScore += 25;
    headlessGeoFired = true;
    signals.push({
      id: 'headless_geometry',
      category: 'cloud_bot',
      name: 'Headless Viewport & Chrome Geometry',
      status: 'triggered',
      weight: 25,
      observed: `inner=${viewport.innerWidth}x${viewport.innerHeight}, outer=${viewport.outerWidth}x${viewport.outerHeight}`,
      detail: 'Outer window dimensions are zero while inner viewport is active (classic headless frame).',
    });
  } else if (default800x600) {
    botScore += 15;
    headlessGeoFired = true;
    signals.push({
      id: 'headless_geometry',
      category: 'cloud_bot',
      name: 'Headless Viewport & Chrome Geometry',
      status: 'suspicious',
      weight: 15,
      observed: '800x600 exact zero-chrome viewport',
      detail: 'Viewport matches default headless 800x600 window with zero browser frame height.',
    });
  } else {
    signals.push({
      id: 'headless_geometry',
      category: 'cloud_bot',
      name: 'Headless Viewport & Chrome Geometry',
      status: 'normal',
      weight: 0,
      observed: `inner=${viewport.innerWidth}x${viewport.innerHeight}, outer=${viewport.outerWidth}x${viewport.outerHeight}`,
      detail: 'Window dimensions show expected browser chrome/viewport behavior.',
    });
  }

  // 9. Desktop Chromium missing window.chrome (strictly scoped)
  const desktopChrome = isDesktopChromeClaim(ua);
  if (desktopChrome && s.hasChromeObject === false) {
    botScore += 18;
    signals.push({
      id: 'missing_window_chrome',
      category: 'consistency',
      name: 'Desktop Chromium Runtime Object',
      status: 'suspicious',
      weight: 18,
      observed: 'window.chrome missing on Desktop Chrome UA',
      detail: 'Desktop Chrome user-agents normally expose window.chrome; missing in headless or stripped runtimes.',
    });
  } else {
    signals.push({
      id: 'missing_window_chrome',
      category: 'consistency',
      name: 'Desktop Chromium Runtime Object',
      status: 'normal',
      weight: 0,
      observed: desktopChrome ? 'window.chrome present' : 'N/A (non-Desktop-Chrome UA)',
      detail: desktopChrome
        ? 'Expected window.chrome object is present.'
        : 'Skipped outside desktop Chrome to prevent false positives on Safari/Firefox/mobile.',
    });
  }

  // 10. Notification Permission Mismatch
  if (s.notificationPermissionMismatch === true) {
    botScore += 22;
    signals.push({
      id: 'notification_permission_mismatch',
      category: 'consistency',
      name: 'Permissions API Consistency',
      status: 'triggered',
      weight: 22,
      observed: 'Notification.permission="denied" vs Permissions="prompt"',
      detail: 'Headless browsers frequently fail to sync Notification.permission with navigator.permissions.query().',
    });
  } else {
    signals.push({
      id: 'notification_permission_mismatch',
      category: 'consistency',
      name: 'Permissions API Consistency',
      status: 'normal',
      weight: 0,
      observed: 'Consistent',
      detail: 'Notification permission state matches Permissions API.',
    });
  }

  // 11. Empty Languages or Desktop Chrome zero plugins/PDF
  if (languages.length === 0) {
    botScore += 18;
    signals.push({
      id: 'navigator_languages',
      category: 'consistency',
      name: 'Navigator Languages & Plugins',
      status: 'triggered',
      weight: 18,
      observed: 'languages=[] (empty)',
      detail: 'navigator.languages is empty, typical of unconfigured headless browser containers.',
    });
  } else if (desktopChrome && s.pluginsCount === 0 && s.pdfViewerEnabled === false) {
    botScore += 12;
    signals.push({
      id: 'navigator_languages',
      category: 'consistency',
      name: 'Navigator Languages & Plugins',
      status: 'suspicious',
      weight: 12,
      observed: `langs=${languages.slice(0, 2).join(',')}, plugins=0, pdfViewer=false`,
      detail: 'Desktop Chrome reports zero plugins and disabled PDF viewer (headless Chromium trait).',
    });
  } else {
    signals.push({
      id: 'navigator_languages',
      category: 'consistency',
      name: 'Navigator Languages & Plugins',
      status: 'normal',
      weight: 0,
      observed: languages.slice(0, 3).join(', '),
      detail: 'Locale languages and capabilities are populated normally.',
    });
  }

  // 12. Cloud Container Timezone / Locale Mismatch
  const primaryLang = String(languages[0] || '');
  const isUtcTz = s.timeZone === 'UTC' || s.timeZone === 'Etc/UTC';
  if (isUtcTz && NON_UTC_REGIONAL_LANGS.test(primaryLang)) {
    botScore += 12;
    hasCloudInfraSignal = true;
    signals.push({
      id: 'cloud_timezone_locale',
      category: 'cloud_bot',
      name: 'Container Timezone vs. Locale',
      status: 'suspicious',
      weight: 12,
      observed: `tz=${s.timeZone}, lang=${primaryLang}`,
      detail: 'Browser reports UTC container timezone alongside a non-UTC regional locale.',
    });
  } else {
    signals.push({
      id: 'cloud_timezone_locale',
      category: 'cloud_bot',
      name: 'Container Timezone vs. Locale',
      status: 'normal',
      weight: 0,
      observed: `tz=${s.timeZone || 'unknown'}, lang=${primaryLang || 'unknown'}`,
      detail: 'Timezone and regional language configuration show no cloud-container mismatch.',
    });
  }

  // 13. Behavioral Telemetry
  if (behaviorStats) {
    if ((behaviorStats.untrustedEvents || 0) > 0 || (behaviorStats.zeroCoordClicks || 0) > 0) {
      botScore += 15;
      signals.push({
        id: 'behavior_telemetry',
        category: 'behavior',
        name: 'Interactive Pointer & Event Integrity',
        status: 'triggered',
        weight: 15,
        observed: `untrusted=${behaviorStats.untrustedEvents || 0}, zeroCoordClicks=${behaviorStats.zeroCoordClicks || 0}`,
        detail: 'Synthetic (isTrusted=false) or zero-coordinate programmatic clicks detected.',
      });
    } else if (
      behaviorStats.organicCurvature &&
      (behaviorStats.pointerMoves || 0) >= 6
    ) {
      if (!hasHardBotProof) {
        botScore = Math.max(0, botScore - 10);
      }
      signals.push({
        id: 'behavior_telemetry',
        category: 'behavior',
        name: 'Interactive Pointer & Event Integrity',
        status: 'normal',
        weight: hasHardBotProof ? 0 : -10,
        observed: `organicCurvature=true, moves=${behaviorStats.pointerMoves}`,
        detail: hasHardBotProof
          ? 'Organic pointer motion observed, but hard automation proof remains authoritative.'
          : 'Human-like curved pointer motion observed (-10 risk adjustment).',
      });
    } else {
      signals.push({
        id: 'behavior_telemetry',
        category: 'behavior',
        name: 'Interactive Pointer & Event Integrity',
        status: 'normal',
        weight: 0,
        observed: `moves=${behaviorStats.pointerMoves || 0}, scrolls=${behaviorStats.scrollEvents || 0}`,
        detail: 'Awaiting further user interaction or neutral interaction state.',
      });
    }
  } else {
    signals.push({
      id: 'behavior_telemetry',
      category: 'behavior',
      name: 'Interactive Pointer & Event Integrity',
      status: 'unavailable',
      weight: 0,
      observed: 'No behavior tracker input',
      detail: 'Behavioral interaction listeners not yet sampled.',
    });
  }

  // 14. Server-Side Header & Cloud IP Signals
  if (serverSignals) {
    const secChUa = String(serverSignals.secChUa || '');
    const secChPlatform = String(serverSignals.secChUaPlatform || '').replace(/"/g, '');
    const serverUa = String(serverSignals.userAgent || ua);

    if (/HeadlessChrome/i.test(secChUa)) {
      botScore += 40;
      hasHardBotProof = true;
      headlessUaFired = true;
      signals.push({
        id: 'server_sec_ch_ua_headless',
        category: 'server',
        name: 'Server Sec-CH-UA Header',
        status: 'triggered',
        weight: 40,
        observed: secChUa,
        detail: 'HTTP Sec-CH-UA Client Hint explicitly identifies HeadlessChrome.',
      });
    } else if (secChPlatform) {
      const claimsAndroid = /Android/i.test(ua);
      const chMismatch =
        (claimsWindows && /Linux|macOS|Android|iOS/i.test(secChPlatform)) ||
        (claimsMac && /Linux|Windows|Android/i.test(secChPlatform)) ||
        (claimsIos && /Linux|Windows|macOS/i.test(secChPlatform)) ||
        (claimsAndroid && /Linux|Windows|macOS|iOS/i.test(secChPlatform));
      if (chMismatch) {
        botScore += 25;
        if (/Linux/i.test(secChPlatform)) hasCloudInfraSignal = true;
        signals.push({
          id: 'server_sec_ch_ua_contradiction',
          category: 'server',
          name: 'Server UA vs. Sec-CH-UA Consistency',
          status: 'triggered',
          weight: 25,
          observed: `UA="${serverUa.slice(0, 45)}…" vs Platform="${secChPlatform}"`,
          detail: 'Server-observed Sec-CH-UA-Platform contradicts claimed User-Agent OS.',
        });
      } else {
        signals.push({
          id: 'server_sec_ch_ua_contradiction',
          category: 'server',
          name: 'Server UA vs. Sec-CH-UA Consistency',
          status: 'normal',
          weight: 0,
          observed: `${secChPlatform} (${secChUa.slice(0, 60) || 'no brand'})`,
          detail: 'HTTP Client Hints align with User-Agent claims.',
        });
      }
    }

    if (serverSignals.cloudProviderMatch) {
      botScore += 25;
      hasCloudInfraSignal = true;
      cloudDatacenterIpFired = true;
      const match = serverSignals.cloudProviderMatch;
      signals.push({
        id: 'server_cloud_ip',
        category: 'server',
        name: 'Cloud / Datacenter IP ASN Match',
        status: 'triggered',
        weight: 25,
        observed: `${serverSignals.clientIp || 'unknown'} (${match.provider} ${match.cidr || ''})`.trim(),
        detail: 'Request source IP belongs to a cloud hosting provider range rather than a residential ISP.',
      });
    } else {
      signals.push({
        id: 'server_cloud_ip',
        category: 'server',
        name: 'Cloud / Datacenter IP ASN Match',
        status: 'normal',
        weight: 0,
        observed: serverSignals.clientIp || 'Local / Residential',
        detail: 'IP address did not match built-in cloud datacenter CIDR ranges.',
      });
    }

    if (!serverSignals.acceptLanguage) {
      botScore += 15;
      signals.push({
        id: 'server_accept_language',
        category: 'server',
        name: 'HTTP Accept-Language Header',
        status: 'suspicious',
        weight: 15,
        observed: 'Missing',
        detail: 'Standard browsers send Accept-Language; missing header suggests scripted HTTP or headless runtime.',
      });
    } else {
      signals.push({
        id: 'server_accept_language',
        category: 'server',
        name: 'HTTP Accept-Language Header',
        status: 'normal',
        weight: 0,
        observed: serverSignals.acceptLanguage,
        detail: 'Standard Accept-Language negotiation header present.',
      });
    }

    const modernBrowserClaim = /Chrome\/1[1-9]\d|Firefox\/1[1-9]\d/i.test(serverUa);
    if (modernBrowserClaim && !serverSignals.secFetchSite && !serverSignals.secFetchMode) {
      botScore += 10;
      signals.push({
        id: 'server_sec_fetch',
        category: 'server',
        name: 'HTTP Sec-Fetch Metadata Headers',
        status: 'suspicious',
        weight: 10,
        observed: 'Missing Sec-Fetch-Site / Mode',
        detail: 'Modern browser UA claimed without standard Fetch Metadata request headers.',
      });
    }
  } else {
    signals.push({
      id: 'server_inspection',
      category: 'server',
      name: 'Server HTTP Header & IP Inspection',
      status: 'unavailable',
      weight: 0,
      observed: 'Client-only mode',
      detail: 'Run with the Node server (or backend middleware) to inspect X-Requested-With, Sec-CH-UA, and Cloud ASN.',
    });
  }

  botScore = Math.max(0, Math.min(100, botScore));
  const isLikelyBot = botScore >= 45;
  const isCloudBrowser =
    hasCloudInfraSignal &&
    (botScore >= 35 ||
      (cloudDatacenterIpFired && (headlessUaFired || webdriverFired || headlessGeoFired || automationGlobalsFired)));

  // ---------------------------------------------------------------------------
  // AXIS 2: CLIENT CONTAINER / WEBVIEW / IN-APP BROWSER DETECTION
  // ---------------------------------------------------------------------------
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (s.maxTouchPoints || 0) > 1);
  const env = parseFriendlyEnvironment(ua, platform, s.maxTouchPoints || 0);

  let clientType = 'standard_browser';
  let isEmbedded = false;
  let confidence = 'high';
  let hostApp = null;
  let clientLabel = `${env.engine} on ${env.os}`;

  // 2A. Branded In-App Browsers
  const matchedBrand = BRANDED_IN_APP_RULES.find(
    (rule) => rule.pattern.test(ua) || (rule.bridge && bridges.includes(rule.bridge))
  );

  // 2B. Android WebView signals
  const xRequestedWith = String(serverSignals?.xRequestedWith || '').trim();
  const validAndroidPkgHeader =
    xRequestedWith &&
    xRequestedWith !== 'XMLHttpRequest' &&
    xRequestedWith !== 'com.android.browser' &&
    /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(xRequestedWith);

  const hasAndroidWvToken = isAndroid && /; wv\)/i.test(ua);
  const hasAndroidLegacyWebView = isAndroid && /Version\/\d+\.\d+/i.test(ua) && /Chrome\/\d+/i.test(ua);
  const androidBridge = bridges.find((b) =>
    ['ReactNativeWebView', 'flutter_inappwebview', 'Android', 'AndroidInterface', 'Capacitor', 'cordova'].includes(b)
  );

  // 2C. PWA standalone guard
  const isPwaStandalone = s.iosStandalone === true || s.displayModeStandalone === true;

  // 2D. iOS WKWebView signals
  const iosThirdPartyBrowser = /CriOS\/|FxiOS\/|EdgiOS\/|OPiOS\/|DuckDuckGo\/|OPT\/|Focus\//i.test(ua);
  const hasAppleWebKitOnly =
    isIos && /AppleWebKit\//i.test(ua) && !/Safari\//i.test(ua) && !iosThirdPartyBrowser;
  const iosBridge = bridges.find((b) =>
    ['webkit.messageHandlers', 'ReactNativeWebView', 'flutter_inappwebview', 'Capacitor', 'cordova'].includes(b)
  );

  // 2E. Android Chrome Custom Tab signals
  const referrer = String(s.referrer || '');
  const androidAppReferrerMatch = /^android-app:\/\/([^/]+)/i.exec(referrer);
  const viewportRatio =
    screen.height > 0 && viewport.innerHeight > 0 ? viewport.innerHeight / screen.height : 1;

  // 2F. SFSafariViewController heuristic signals
  const isIosStandardSafariUa =
    isIos && /Safari\//i.test(ua) && !iosThirdPartyBrowser && !isPwaStandalone && !hasAppleWebKitOnly;

  if (matchedBrand) {
    clientType = 'in_app_browser';
    isEmbedded = true;
    confidence = 'high';
    hostApp = matchedBrand.app;
    clientLabel = `${matchedBrand.app} In-App Browser`;
    signals.push({
      id: 'branded_in_app_browser',
      category: 'webview',
      name: 'Branded In-App Browser Signature',
      status: 'triggered',
      weight: 0,
      observed: `${matchedBrand.app} (${ua.slice(0, 75)})`,
      detail: `Page is running inside ${matchedBrand.app}'s embedded in-app browser container.`,
    });
  } else if (hasAndroidWvToken || validAndroidPkgHeader || hasAndroidLegacyWebView || (isAndroid && androidBridge)) {
    clientType = 'android_webview';
    isEmbedded = true;
    confidence = 'high';
    hostApp = validAndroidPkgHeader ? xRequestedWith : androidBridge || 'Android Host App';
    clientLabel = `Android WebView (${hostApp})`;
    signals.push({
      id: 'android_webview_detection',
      category: 'webview',
      name: 'Android WebView Container',
      status: 'triggered',
      weight: 0,
      observed: [
        hasAndroidWvToken ? 'UA "; wv)"' : '',
        validAndroidPkgHeader ? `X-Requested-With: ${xRequestedWith}` : '',
        androidBridge ? `bridge: ${androidBridge}` : '',
      ]
        .filter(Boolean)
        .join(' | '),
      detail: 'Deterministic Android WebView marker detected via User-Agent, header, or JS bridge.',
    });
  } else if (isPwaStandalone) {
    clientType = 'pwa_standalone';
    isEmbedded = false;
    confidence = 'high';
    hostApp = null;
    clientLabel = `Installed PWA (${env.os})`;
    signals.push({
      id: 'pwa_standalone_guard',
      category: 'webview',
      name: 'PWA Standalone Display Guard',
      status: 'normal',
      weight: 0,
      observed: s.iosStandalone ? 'navigator.standalone=true' : 'display-mode: standalone',
      detail: 'Recognized as a user-installed Home Screen PWA rather than a host app WKWebView.',
    });
  } else if (hasAppleWebKitOnly || (isIos && iosBridge)) {
    clientType = 'ios_wkwebview';
    isEmbedded = true;
    confidence = 'high';
    hostApp = iosBridge || 'iOS Host App';
    clientLabel = `iOS WKWebView (${hostApp})`;
    signals.push({
      id: 'ios_wkwebview_detection',
      category: 'webview',
      name: 'iOS WKWebView Container',
      status: 'triggered',
      weight: 0,
      observed: [
        hasAppleWebKitOnly ? 'AppleWebKit without Safari/ token' : '',
        iosBridge ? `bridge: ${iosBridge}` : '',
      ]
        .filter(Boolean)
        .join(' | '),
      detail: 'iOS embedded WKWebView detected (AppleWebKit missing Safari token and/or native messageHandlers bridge).',
    });
  } else if (isAndroid && /Chrome\//i.test(ua) && androidAppReferrerMatch) {
    clientType = 'chrome_custom_tab';
    isEmbedded = true;
    confidence = 'high';
    hostApp = androidAppReferrerMatch[1];
    clientLabel = `Chrome Custom Tab (${hostApp})`;
    signals.push({
      id: 'chrome_custom_tab',
      category: 'custom_tab_svc',
      name: 'Android Chrome Custom Tab',
      status: 'triggered',
      weight: 0,
      observed: referrer,
      detail: `android-app:// referrer confirms Chrome Custom Tab launched from package "${hostApp}".`,
    });
  } else if (
    isAndroid &&
    /Chrome\//i.test(ua) &&
    !validAndroidPkgHeader &&
    (s.historyLength ?? 0) === 1 &&
    !s.hasOpener &&
    viewportRatio > 0 &&
    viewportRatio < 0.86
  ) {
    clientType = 'chrome_custom_tab';
    isEmbedded = true;
    confidence = 'medium';
    hostApp = 'Android App (Heuristic)';
    clientLabel = 'Suspected Chrome Custom Tab';
    signals.push({
      id: 'chrome_custom_tab',
      category: 'custom_tab_svc',
      name: 'Android Chrome Custom Tab (Heuristic)',
      status: 'suspicious',
      weight: 0,
      observed: `history=1, opener=false, viewportRatio=${viewportRatio.toFixed(2)}`,
      detail: 'Single-entry history and constrained chrome without X-Requested-With suggests Chrome Custom Tab.',
    });
  } else if (isIosStandardSafariUa) {
    let svcClues = 0;
    const clueNotes = [];
    if ((s.historyLength ?? 0) === 1) {
      svcClues += 1;
      clueNotes.push('history=1');
    }
    if (!referrer) {
      svcClues += 1;
      clueNotes.push('empty referrer');
    }
    if (!s.hasOpener) {
      svcClues += 1;
      clueNotes.push('no opener');
    }
    if (screen.height > 0 && viewport.innerHeight > 0 && viewportRatio <= 0.82) {
      svcClues += 2;
      clueNotes.push(`viewportRatio=${viewportRatio.toFixed(2)}`);
    }
    if (s.navigationType === 'navigate' || !s.navigationType || s.navigationType === 'unknown') {
      svcClues += 1;
      clueNotes.push(`nav=${s.navigationType || 'navigate'}`);
    }

    if (svcClues >= 5 && screen.height > 0 && viewport.innerHeight > 0 && viewportRatio <= 0.82) {
      clientType = 'safari_view_controller';
      isEmbedded = true;
      confidence = svcClues >= 6 ? 'medium' : 'low';
      hostApp = 'iOS App (Heuristic)';
      clientLabel = 'Suspected iOS SFSafariViewController';
      signals.push({
        id: 'safari_view_controller',
        category: 'custom_tab_svc',
        name: 'iOS SFSafariViewController (Heuristic)',
        status: 'suspicious',
        weight: 0,
        observed: clueNotes.join(', '),
        detail:
          'Apple isolates SFSafariViewController intentionally for privacy; heuristic match based on fresh history, empty referrer, and constrained dual-bar viewport.',
      });
    } else {
      signals.push({
        id: 'safari_view_controller',
        category: 'custom_tab_svc',
        name: 'iOS SFSafariViewController (Heuristic)',
        status: 'normal',
        weight: 0,
        observed: `Standard iOS Safari (ratio=${viewportRatio.toFixed(2)})`,
        detail: 'iOS Safari session shows normal navigation or full browser viewport proportions.',
      });
    }
  } else if (bridges.length > 0) {
    clientType = isIos ? 'ios_wkwebview' : 'android_webview';
    isEmbedded = true;
    confidence = 'high';
    hostApp = bridges[0];
    clientLabel = `Embedded WebView (${hostApp})`;
    signals.push({
      id: 'webview_js_bridge',
      category: 'webview',
      name: 'Native WebView JS Bridge',
      status: 'triggered',
      weight: 0,
      observed: bridges.join(', '),
      detail: 'Native host application bridge injected onto window object.',
    });
  }

  if (!isEmbedded && clientType !== 'pwa_standalone') {
    signals.push({
      id: 'embedded_container_check',
      category: 'webview',
      name: 'Embedded WebView / In-App Container',
      status: 'normal',
      weight: 0,
      observed: clientLabel,
      detail: 'No WebView tokens, native JS bridges, X-Requested-With package headers, or In-App browser UA patterns found.',
    });
  }

  // ---------------------------------------------------------------------------
  // COMBINED PRIMARY VERDICT & POLICY RECOMMENDATION
  // ---------------------------------------------------------------------------
  let verdict = 'standard_browser';
  let policy = 'allow';
  let summary = '';

  if (isLikelyBot && isEmbedded) {
    verdict = 'hybrid_automated_webview';
    policy = 'block_or_restrict';
    summary = `High-risk automated/cloud traffic (${botScore}/100) spoofing an embedded ${clientLabel} environment.`;
  } else if (isLikelyBot) {
    verdict = 'cloud_bot';
    policy = botScore >= 70 ? 'block_or_restrict' : 'challenge_or_step_up';
    summary = isCloudBrowser
      ? `Automated cloud/headless browser detected (${botScore}/100 risk score) with virtualized or server-side indicators.`
      : `Automated browser signals detected (${botScore}/100 risk score). Step-up challenge or block recommended.`;
  } else if (isEmbedded) {
    verdict = clientType;
    policy = 'prompt_open_external';
    summary =
      clientType === 'safari_view_controller'
        ? `Heuristically looks like an iOS SFSafariViewController session (${confidence} confidence). Offer a subtle "Open in Safari" fallback for OAuth or payments.`
        : `Embedded ${clientLabel} detected (${confidence} confidence). Prompt visitor to open in their system browser for full cookies, passkeys, and OAuth.`;
  } else {
    verdict = 'standard_browser';
    policy = 'allow';
    summary = `Verified ${clientLabel} session with consistent platform signals and no embedded WebView indicators.`;
  }

  return {
    verdict,
    policy,
    botAssessment: {
      score: botScore,
      isLikelyBot,
      isCloudBrowser,
      hasHardBotProof,
    },
    clientContext: {
      type: clientType,
      isEmbedded,
      confidence,
      hostApp,
      label: clientLabel,
      os: env.os,
      engine: env.engine,
    },
    signals,
    summary,
    timestamp: new Date().toISOString(),
  };
}

/**
 * 8 Realistic Raw Simulation Profiles
 */
export const SIMULATION_PROFILES = [
  {
    id: 'cloud_playwright',
    label: 'Cloud Playwright (Linux)',
    description: 'Headless Chromium running on a Linux cloud container with SwiftShader GPU and datacenter IP.',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.85 Safari/537.36',
      platform: 'Linux x86_64',
      vendor: 'Google Inc.',
      languages: ['en-US'],
      hardwareConcurrency: 2,
      deviceMemory: 4,
      maxTouchPoints: 0,
      devicePixelRatio: 1,
      userAgentData: {
        mobile: false,
        platform: 'Linux',
        brands: [
          { brand: 'HeadlessChrome', version: '131' },
          { brand: 'Chromium', version: '131' },
        ],
      },
      webdriver: true,
      webdriverOwnProperty: false,
      automationGlobals: ['__playwright__binding__', '__pwInitScripts'],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'Google Inc. (Google)',
        renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      },
      screen: { width: 1280, height: 720, availWidth: 1280, availHeight: 720 },
      viewport: { innerWidth: 1280, innerHeight: 720, outerWidth: 0, outerHeight: 0 },
      isFullscreen: false,
      pointerFine: true,
      canHover: true,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: [],
      referrer: '',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'UTC',
      timezoneOffset: 0,
      speechVoicesCount: 0,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: {
      xRequestedWith: '',
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.85 Safari/537.36',
      secChUa: '"HeadlessChrome";v="131", "Chromium";v="131"',
      secChUaPlatform: '"Linux"',
      secChUaMobile: '?0',
      secFetchSite: 'none',
      secFetchMode: 'navigate',
      secFetchDest: 'document',
      acceptLanguage: '',
      clientIp: '54.210.18.42',
      cloudProviderMatch: { provider: 'AWS', cidr: '54.208.0.0/12' },
    },
    behaviorStats: {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 0,
      hasFocus: true,
    },
  },
  {
    id: 'stealth_cloud_vm',
    label: 'Stealth Cloud VM (Spoofed Mac)',
    description: 'Stealth-patched cloud browser masking webdriver and spoofing macOS Chrome on Linux llvmpipe.',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      platform: 'Linux x86_64',
      vendor: 'Google Inc.',
      languages: ['en-US', 'en'],
      hardwareConcurrency: 4,
      deviceMemory: 8,
      maxTouchPoints: 0,
      devicePixelRatio: 1,
      userAgentData: {
        mobile: false,
        platform: 'macOS',
        brands: [{ brand: 'Google Chrome', version: '131' }],
      },
      webdriver: false,
      webdriverOwnProperty: true,
      automationGlobals: [],
      tamperedApis: ['navigator.permissions.query'],
      hasChromeObject: true,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: true,
      webgl: {
        supported: true,
        vendor: 'Mesa',
        renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)',
      },
      screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 900 },
      viewport: { innerWidth: 1440, innerHeight: 900, outerWidth: 1440, outerHeight: 900 },
      isFullscreen: false,
      pointerFine: true,
      canHover: true,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: [],
      referrer: '',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'UTC',
      timezoneOffset: 0,
      speechVoicesCount: 0,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: {
      xRequestedWith: '',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      secChUa: '"Google Chrome";v="131", "Chromium";v="131"',
      secChUaPlatform: '"Linux"',
      secChUaMobile: '?0',
      secFetchSite: 'none',
      secFetchMode: 'navigate',
      secFetchDest: 'document',
      acceptLanguage: 'en-US,en;q=0.9',
      clientIp: '34.120.44.19',
      cloudProviderMatch: { provider: 'Google Cloud', cidr: '34.64.0.0/10' },
    },
    behaviorStats: {
      pointerMoves: 2,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 1,
      scrollEvents: 0,
      hasFocus: true,
    },
  },
  {
    id: 'android_webview',
    label: 'Android WebView',
    description: 'Native Android shopping app loading the page inside android.webkit.WebView.',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.100 Mobile Safari/537.36',
      platform: 'Linux armv81',
      vendor: 'Google Inc.',
      languages: ['en-US', 'en'],
      hardwareConcurrency: 8,
      deviceMemory: 8,
      maxTouchPoints: 5,
      devicePixelRatio: 2.625,
      userAgentData: null,
      webdriver: false,
      webdriverOwnProperty: false,
      automationGlobals: [],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'ARM',
        renderer: 'Mali-G715',
      },
      screen: { width: 412, height: 915, availWidth: 412, availHeight: 915 },
      viewport: { innerWidth: 412, innerHeight: 820, outerWidth: 412, outerHeight: 820 },
      isFullscreen: false,
      pointerFine: false,
      canHover: false,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: ['AndroidInterface'],
      referrer: '',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'America/Los_Angeles',
      timezoneOffset: 480,
      speechVoicesCount: 12,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: {
      xRequestedWith: 'com.acme.shopping',
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.100 Mobile Safari/537.36',
      secChUa: '"Android WebView";v="131", "Chromium";v="131"',
      secChUaPlatform: '"Android"',
      secChUaMobile: '?1',
      secFetchSite: 'cross-site',
      secFetchMode: 'navigate',
      secFetchDest: 'document',
      acceptLanguage: 'en-US,en;q=0.9',
      clientIp: '73.162.40.11',
      cloudProviderMatch: null,
    },
    behaviorStats: {
      pointerMoves: 8,
      organicCurvature: true,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 2,
      hasFocus: true,
    },
  },
  {
    id: 'ios_wkwebview',
    label: 'iOS WKWebView',
    description: 'Native iOS app rendering a page via WKWebView (AppleWebKit missing Safari token + messageHandlers).',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83',
      platform: 'iPhone',
      vendor: 'Apple Computer, Inc.',
      languages: ['en-US', 'en'],
      hardwareConcurrency: 6,
      deviceMemory: null,
      maxTouchPoints: 5,
      devicePixelRatio: 3,
      userAgentData: null,
      webdriver: false,
      webdriverOwnProperty: false,
      automationGlobals: [],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'Apple Inc.',
        renderer: 'Apple GPU',
      },
      screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
      viewport: { innerWidth: 393, innerHeight: 740, outerWidth: 393, outerHeight: 740 },
      isFullscreen: false,
      pointerFine: false,
      canHover: false,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: ['webkit.messageHandlers'],
      referrer: '',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'America/New_York',
      timezoneOffset: 300,
      speechVoicesCount: 24,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: null,
    behaviorStats: {
      pointerMoves: 7,
      organicCurvature: true,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 1,
      hasFocus: true,
    },
  },
  {
    id: 'instagram_iab',
    label: 'Instagram In-App Browser',
    description: 'Link tapped from an Instagram Story or Bio on iOS, running inside Instagram’s WebView.',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 342.0.0.14.96 (iPhone16,1; iOS 18_0; en_US; en; scale=3.00; 1179x2556; 628391021)',
      platform: 'iPhone',
      vendor: 'Apple Computer, Inc.',
      languages: ['en-US'],
      hardwareConcurrency: 6,
      deviceMemory: null,
      maxTouchPoints: 5,
      devicePixelRatio: 3,
      userAgentData: null,
      webdriver: false,
      webdriverOwnProperty: false,
      automationGlobals: [],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'Apple Inc.',
        renderer: 'Apple GPU',
      },
      screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
      viewport: { innerWidth: 393, innerHeight: 718, outerWidth: 393, outerHeight: 718 },
      isFullscreen: false,
      pointerFine: false,
      canHover: false,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: ['webkit.messageHandlers'],
      referrer: 'https://l.instagram.com/',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'America/Chicago',
      timezoneOffset: 360,
      speechVoicesCount: 24,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: null,
    behaviorStats: {
      pointerMoves: 9,
      organicCurvature: true,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 3,
      hasFocus: true,
    },
  },
  {
    id: 'chrome_custom_tab',
    label: 'Android Chrome Custom Tab',
    description: 'Link opened from Gmail on Android inside a Chrome Custom Tab (android-app:// referrer).',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.100 Mobile Safari/537.36',
      platform: 'Linux armv81',
      vendor: 'Google Inc.',
      languages: ['en-US', 'en'],
      hardwareConcurrency: 8,
      deviceMemory: 12,
      maxTouchPoints: 5,
      devicePixelRatio: 3,
      userAgentData: {
        mobile: true,
        platform: 'Android',
        brands: [{ brand: 'Google Chrome', version: '131' }],
      },
      webdriver: false,
      webdriverOwnProperty: false,
      automationGlobals: [],
      tamperedApis: [],
      hasChromeObject: true,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'ARM',
        renderer: 'Mali-G715',
      },
      screen: { width: 412, height: 892, availWidth: 412, availHeight: 892 },
      viewport: { innerWidth: 412, innerHeight: 750, outerWidth: 412, outerHeight: 750 },
      isFullscreen: false,
      pointerFine: false,
      canHover: false,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: [],
      referrer: 'android-app://com.google.android.gm/',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'America/Los_Angeles',
      timezoneOffset: 480,
      speechVoicesCount: 10,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: {
      xRequestedWith: '',
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.100 Mobile Safari/537.36',
      secChUa: '"Google Chrome";v="131", "Chromium";v="131"',
      secChUaPlatform: '"Android"',
      secChUaMobile: '?1',
      secFetchSite: 'cross-site',
      secFetchMode: 'navigate',
      secFetchDest: 'document',
      acceptLanguage: 'en-US,en;q=0.9',
      clientIp: '73.162.40.11',
      cloudProviderMatch: null,
    },
    behaviorStats: {
      pointerMoves: 6,
      organicCurvature: true,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 2,
      hasFocus: true,
    },
  },
  {
    id: 'safari_vc',
    label: 'iOS SFSafariViewController (Heuristic)',
    description: 'Link opened inside an iOS app via SFSafariViewController (privacy-isolated, heuristic classification).',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      vendor: 'Apple Computer, Inc.',
      languages: ['en-US', 'en'],
      hardwareConcurrency: 6,
      deviceMemory: null,
      maxTouchPoints: 5,
      devicePixelRatio: 3,
      userAgentData: null,
      webdriver: false,
      webdriverOwnProperty: false,
      automationGlobals: [],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'Apple Inc.',
        renderer: 'Apple GPU',
      },
      screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
      viewport: { innerWidth: 393, innerHeight: 682, outerWidth: 393, outerHeight: 682 },
      isFullscreen: false,
      pointerFine: false,
      canHover: false,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: [],
      referrer: '',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'America/Los_Angeles',
      timezoneOffset: 480,
      speechVoicesCount: 24,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: null,
    behaviorStats: {
      pointerMoves: 6,
      organicCurvature: true,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 1,
      hasFocus: true,
    },
  },
  {
    id: 'hybrid_bot_webview',
    label: 'Hybrid Bot Spoofing WebView',
    description: 'Automated cloud script pretending to be an Android WebView while running on Linux SwiftShader.',
    snapshot: {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
      platform: 'Linux x86_64',
      vendor: 'Google Inc.',
      languages: ['en-US'],
      hardwareConcurrency: 2,
      deviceMemory: 4,
      maxTouchPoints: 0,
      devicePixelRatio: 1,
      userAgentData: null,
      webdriver: true,
      webdriverOwnProperty: false,
      automationGlobals: ['__puppeteer_evaluation_script__'],
      tamperedApis: [],
      hasChromeObject: false,
      pluginsCount: 0,
      pdfViewerEnabled: false,
      notificationPermissionMismatch: false,
      webgl: {
        supported: true,
        vendor: 'Google Inc.',
        renderer: 'Google SwiftShader',
      },
      screen: { width: 412, height: 915, availWidth: 412, availHeight: 915 },
      viewport: { innerWidth: 412, innerHeight: 915, outerWidth: 0, outerHeight: 0 },
      isFullscreen: false,
      pointerFine: true,
      canHover: true,
      displayModeStandalone: false,
      iosStandalone: false,
      webviewBridges: [],
      referrer: '',
      historyLength: 1,
      hasOpener: false,
      navigationType: 'navigate',
      timeZone: 'UTC',
      timezoneOffset: 0,
      speechVoicesCount: 0,
      storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    },
    serverSignals: {
      xRequestedWith: 'com.fake.crawler',
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
      secChUa: '"HeadlessChrome";v="131"',
      secChUaPlatform: '"Linux"',
      secChUaMobile: '?0',
      secFetchSite: '',
      secFetchMode: '',
      secFetchDest: '',
      acceptLanguage: '',
      clientIp: '159.65.10.12',
      cloudProviderMatch: { provider: 'DigitalOcean', cidr: '159.65.0.0/16' },
    },
    behaviorStats: {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 1,
      zeroCoordClicks: 0,
      scrollEvents: 0,
      hasFocus: true,
    },
  },
];
