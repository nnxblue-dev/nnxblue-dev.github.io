import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { analyzeSnapshot, SIMULATION_PROFILES } from '../detector.js';
import { createServer } from '../server.mjs';

function getProfile(id) {
  const found = SIMULATION_PROFILES.find((p) => p.id === id);
  assert.ok(found, `Missing simulation profile: ${id}`);
  return found;
}

function makeNormalSnapshot(overrides = {}) {
  return {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    platform: 'MacIntel',
    vendor: 'Google Inc.',
    languages: ['en-US', 'en'],
    hardwareConcurrency: 8,
    deviceMemory: 8,
    maxTouchPoints: 0,
    devicePixelRatio: 2,
    userAgentData: {
      mobile: false,
      platform: 'macOS',
      brands: [{ brand: 'Google Chrome', version: '131' }],
    },
    webdriver: false,
    webdriverOwnProperty: false,
    automationGlobals: [],
    tamperedApis: [],
    hasChromeObject: true,
    pluginsCount: 5,
    pdfViewerEnabled: true,
    notificationPermissionMismatch: false,
    webgl: {
      supported: true,
      vendor: 'Google Inc. (Apple)',
      renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
    },
    screen: { width: 1728, height: 1117, availWidth: 1728, availHeight: 1080 },
    viewport: { innerWidth: 1440, innerHeight: 820, outerWidth: 1440, outerHeight: 910 },
    isFullscreen: false,
    pointerFine: true,
    canHover: true,
    displayModeStandalone: false,
    iosStandalone: false,
    webviewBridges: [],
    referrer: 'https://www.google.com/',
    historyLength: 3,
    hasOpener: false,
    navigationType: 'navigate',
    timeZone: 'America/Los_Angeles',
    timezoneOffset: 480,
    speechVoicesCount: 15,
    storageAvailable: { localStorage: true, sessionStorage: true, cookiesEnabled: true },
    ...overrides,
  };
}

describe('ClientLens Dual-Axis Detector', () => {
  it('classifies standard Desktop Chrome without false positives', () => {
    const res = analyzeSnapshot(makeNormalSnapshot());
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.policy, 'allow');
  });

  it('classifies standard Desktop Safari without false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
        vendor: 'Apple Computer, Inc.',
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: true,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.policy, 'allow');
  });

  it('classifies standard Mobile Safari iOS without false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: false,
        pointerFine: false,
        canHover: false,
        screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
        viewport: { innerWidth: 393, innerHeight: 724, outerWidth: 393, outerHeight: 724 },
        referrer: 'https://www.google.com/',
        historyLength: 2,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.policy, 'allow');
  });

  it('classifies standard Desktop Firefox without false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0',
        platform: 'Linux x86_64',
        vendor: '',
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: true,
        webgl: { supported: true, vendor: 'AMD', renderer: 'AMD Radeon RX 6800 XT' },
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.policy, 'allow');
  });

  it('guards iOS Home Screen PWA (iosStandalone=true) from WKWebView or bot misclassification', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: false,
        pointerFine: false,
        canHover: false,
        iosStandalone: true,
        displayModeStandalone: true,
        screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
        viewport: { innerWidth: 393, innerHeight: 852, outerWidth: 393, outerHeight: 852 },
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
      })
    );
    assert.equal(res.clientContext.type, 'pwa_standalone');
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.equal(res.policy, 'allow');
  });

  it('detects Headless Playwright Cloud Browser', () => {
    const p = getProfile('cloud_playwright');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'cloud_bot');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.equal(res.botAssessment.isCloudBrowser, true);
    assert.equal(res.policy, 'block_or_restrict');
  });

  it('detects Stealth Cloud VM spoofing macOS Chrome', () => {
    const p = getProfile('stealth_cloud_vm');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'cloud_bot');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.equal(res.botAssessment.isCloudBrowser, true);
  });

  it('never lets organic pointer curvature override hard webdriver proof', () => {
    const p = getProfile('cloud_playwright');
    const res = analyzeSnapshot(
      { ...p.snapshot, webgl: { supported: true, vendor: 'Intel', renderer: 'Intel Iris' }, languages: ['en-US'], timeZone: 'America/Los_Angeles', automationGlobals: [], userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', platform: 'Win32', hasChromeObject: true, pluginsCount: 5, pdfViewerEnabled: true, viewport: { innerWidth: 1280, innerHeight: 720, outerWidth: 1280, outerHeight: 800 }, userAgentData: null },
      null,
      { pointerMoves: 20, organicCurvature: true, untrustedEvents: 0, zeroCoordClicks: 0, scrollEvents: 4, hasFocus: true }
    );
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
  });

  it('detects Android WebView and extracts host app package', () => {
    const p = getProfile('android_webview');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'android_webview');
    assert.equal(res.clientContext.type, 'android_webview');
    assert.equal(res.clientContext.isEmbedded, true);
    assert.equal(res.clientContext.hostApp, 'com.acme.shopping');
    assert.equal(res.policy, 'prompt_open_external');
    assert.equal(res.botAssessment.isLikelyBot, false);
  });

  it('detects iOS WKWebView', () => {
    const p = getProfile('ios_wkwebview');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'ios_wkwebview');
    assert.equal(res.clientContext.type, 'ios_wkwebview');
    assert.equal(res.clientContext.isEmbedded, true);
    assert.equal(res.policy, 'prompt_open_external');
    assert.equal(res.botAssessment.isLikelyBot, false);
  });

  it('detects Instagram, Facebook, TikTok, and WeChat In-App Browsers with exact hostApp', () => {
    const cases = [
      {
        hostApp: 'Instagram',
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/22A3354 Instagram 342.0.0',
      },
      {
        hostApp: 'Facebook',
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/22A3354 [FBAN/FBIOS;FBAV/480.0.0]',
      },
      {
        hostApp: 'TikTok',
        ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 BytedanceWebview/d8a21c6',
      },
      {
        hostApp: 'WeChat',
        ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50',
      },
    ];

    for (const tc of cases) {
      const isAndroid = /Android/i.test(tc.ua);
      const res = analyzeSnapshot(
        makeNormalSnapshot({
          userAgent: tc.ua,
          platform: isAndroid ? 'Linux armv81' : 'iPhone',
          maxTouchPoints: 5,
          devicePixelRatio: 3,
          userAgentData: null,
          hasChromeObject: false,
          pluginsCount: 0,
          pdfViewerEnabled: false,
          pointerFine: false,
          canHover: false,
          webgl: { supported: true, vendor: isAndroid ? 'ARM' : 'Apple Inc.', renderer: isAndroid ? 'Mali-G715' : 'Apple GPU' },
        })
      );
      assert.equal(res.clientContext.type, 'in_app_browser');
      assert.equal(res.clientContext.hostApp, tc.hostApp);
      assert.equal(res.clientContext.isEmbedded, true);
      assert.equal(res.policy, 'prompt_open_external');
    }
  });

  it('detects Android Chrome Custom Tab and extracts launching package', () => {
    const p = getProfile('chrome_custom_tab');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'chrome_custom_tab');
    assert.equal(res.clientContext.type, 'chrome_custom_tab');
    assert.equal(res.clientContext.isEmbedded, true);
    assert.equal(res.clientContext.hostApp, 'com.google.android.gm');
    assert.equal(res.policy, 'prompt_open_external');
  });

  it('classifies suspected iOS SFSafariViewController honestly as heuristic', () => {
    const p = getProfile('safari_vc');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'safari_view_controller');
    assert.equal(res.clientContext.type, 'safari_view_controller');
    assert.equal(res.clientContext.isEmbedded, true);
    assert.notEqual(res.clientContext.confidence, 'high');
    assert.ok(['low', 'medium'].includes(res.clientContext.confidence));
    assert.equal(res.policy, 'prompt_open_external');
  });

  it('detects Hybrid Automated WebView spoofing mobile WebView from cloud', () => {
    const p = getProfile('hybrid_bot_webview');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'hybrid_automated_webview');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.equal(res.clientContext.isEmbedded, true);
    assert.equal(res.policy, 'block_or_restrict');
  });

  it('detects user-reported iOS 27.2 full-bleed in-app browser snapshot (440x956 / innerHeight 894)', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        languages: ['en-US'],
        hardwareConcurrency: 4,
        deviceMemory: null,
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 5,
        pdfViewerEnabled: true,
        pointerFine: false,
        canHover: false,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
        screen: { width: 440, height: 956, availWidth: 440, availHeight: 956 },
        viewport: { innerWidth: 440, innerHeight: 894, outerWidth: 440, outerHeight: 894 },
        webviewBridges: [],
        referrer: '',
        historyLength: 2,
        hasOpener: false,
        navigationType: 'navigate',
        timeZone: 'Asia/Singapore',
        timezoneOffset: -480,
        speechVoicesCount: 0,
      }),
      null,
      {
        pointerMoves: 16,
        organicCurvature: true,
        untrustedEvents: 0,
        zeroCoordClicks: 0,
        scrollEvents: 538,
        hasFocus: false,
      }
    );
    assert.equal(res.verdict, 'safari_view_controller');
    assert.equal(res.clientContext.type, 'safari_view_controller');
    assert.equal(res.clientContext.isEmbedded, true);
    assert.equal(res.policy, 'prompt_open_external');
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.ok(['low', 'medium'].includes(res.clientContext.confidence));
  });

  it('detects Safari-UA-spoofed iOS WKWebView with zero JS bridges via HTTPS capabilities', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: false,
        pointerFine: false,
        canHover: false,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
        screen: { width: 440, height: 956, availWidth: 440, availHeight: 956 },
        viewport: { innerWidth: 440, innerHeight: 894, outerWidth: 440, outerHeight: 894 },
        webviewBridges: [],
        isSecureContext: true,
        capabilities: {
          serviceWorker: false,
          webShare: false,
          digitalCredentials: false,
          applePay: false,
          webkitNamespace: false,
          webkitMessageHandlerKeys: [],
          caches: true,
          pushManager: false,
        },
        referrer: '',
        historyLength: 1,
        hasOpener: false,
      })
    );
    assert.equal(res.verdict, 'ios_wkwebview');
    assert.equal(res.clientContext.type, 'ios_wkwebview');
    assert.equal(res.clientContext.confidence, 'high');
    assert.equal(res.clientContext.isEmbedded, true);
    assert.equal(res.policy, 'prompt_open_external');
  });

  it('allows standard iOS 26/27 Mobile Safari fresh tab without false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 5,
        pdfViewerEnabled: true,
        pointerFine: false,
        canHover: false,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
        screen: { width: 440, height: 956, availWidth: 440, availHeight: 956 },
        viewport: { innerWidth: 440, innerHeight: 778, outerWidth: 440, outerHeight: 894 },
        webviewBridges: [],
        isSecureContext: true,
        capabilities: {
          serviceWorker: true,
          webShare: true,
          digitalCredentials: true,
          applePay: true,
          webkitNamespace: false,
          webkitMessageHandlerKeys: [],
          caches: true,
          pushManager: true,
        },
        viewportUnits: { svh: 778, lvh: 894, dvh: 778, chromeDelta: 116, safeAreaTop: 62, safeAreaBottom: 0 },
        referrer: '',
        historyLength: 1,
        hasOpener: false,
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.policy, 'allow');
  });

  it('allows standard iOS 17 Mobile Safari navigated from Google without false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: false,
        pointerFine: false,
        canHover: false,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
        screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
        viewport: { innerWidth: 393, innerHeight: 659, outerWidth: 393, outerHeight: 659 },
        referrer: 'https://www.google.com/',
        historyLength: 2,
        hasOpener: false,
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.clientContext.isEmbedded, false);
    assert.equal(res.policy, 'allow');
  });

  it('allows standard iPadOS Safari despite high viewportRatio without false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15',
        platform: 'MacIntel',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 2,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 5,
        pdfViewerEnabled: true,
        pointerFine: false,
        canHover: false,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
        screen: { width: 1024, height: 1366, availWidth: 1024, availHeight: 1366 },
        viewport: { innerWidth: 1024, innerHeight: 1280, outerWidth: 1024, outerHeight: 1366 },
        isSecureContext: true,
        capabilities: { serviceWorker: true, webShare: true },
        referrer: '',
        historyLength: 1,
        hasOpener: false,
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.clientContext.os, 'iPadOS');
    assert.equal(res.clientContext.isEmbedded, false);
  });

  it('allows iOS Brave third-party browser (Brave/1) as standard_browser', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Brave/1 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        vendor: 'Apple Computer, Inc.',
        maxTouchPoints: 5,
        devicePixelRatio: 3,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: false,
        pointerFine: false,
        canHover: false,
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
        screen: { width: 393, height: 852, availWidth: 393, availHeight: 852 },
        viewport: { innerWidth: 393, innerHeight: 655, outerWidth: 393, outerHeight: 655 },
        referrer: '',
        historyLength: 1,
      })
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.clientContext.engine, 'Brave (iOS)');
    assert.equal(res.clientContext.isEmbedded, false);
  });

  it('detects Threads (Barcelona), TikTok Lite (AppName/ultralite), and Meta IABMV/1 in-app browsers', () => {
    const cases = [
      {
        hostApp: 'Threads',
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23D8133 Barcelona 425.0.0.26.58 Safari/604.1',
      },
      {
        hostApp: 'TikTok',
        ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 AppName/ultralite',
      },
      {
        hostApp: 'Meta App',
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23D8133 IABMV/1 Safari/604.1',
      },
    ];

    for (const tc of cases) {
      const isAndroid = /Android/i.test(tc.ua);
      const res = analyzeSnapshot(
        makeNormalSnapshot({
          userAgent: tc.ua,
          platform: isAndroid ? 'Linux armv81' : 'iPhone',
          maxTouchPoints: 5,
          devicePixelRatio: 3,
          userAgentData: null,
          hasChromeObject: false,
          pluginsCount: 0,
          pdfViewerEnabled: false,
          pointerFine: false,
          canHover: false,
          webgl: {
            supported: true,
            vendor: isAndroid ? 'ARM' : 'Apple Inc.',
            renderer: isAndroid ? 'Mali-G715' : 'Apple GPU',
          },
        })
      );
      assert.equal(res.clientContext.type, 'in_app_browser');
      assert.equal(res.clientContext.hostApp, tc.hostApp);
      assert.equal(res.clientContext.isEmbedded, true);
    }
  });

  it('detects Android WebView when ; wv) token is stripped via missing Chrome/webShare on HTTPS', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.100 Mobile Safari/537.36',
        platform: 'Linux armv81',
        maxTouchPoints: 5,
        devicePixelRatio: 2.625,
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        pdfViewerEnabled: false,
        pointerFine: false,
        canHover: false,
        isSecureContext: true,
        capabilities: { webShare: false, serviceWorker: true },
        webgl: { supported: true, vendor: 'ARM', renderer: 'Mali-G715' },
        screen: { width: 412, height: 915, availWidth: 412, availHeight: 915 },
        viewport: { innerWidth: 412, innerHeight: 820, outerWidth: 412, outerHeight: 820 },
      })
    );
    assert.equal(res.verdict, 'android_webview');
    assert.equal(res.clientContext.type, 'android_webview');
    assert.equal(res.clientContext.isEmbedded, true);
  });

  it('detects Desktop WebViews (macOS WKWebView, Edge WebView2, Electron) without mislabeling as Android', () => {
    const macWk = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
        platform: 'MacIntel',
        vendor: 'Apple Computer, Inc.',
        userAgentData: null,
        hasChromeObject: false,
        pluginsCount: 0,
        webviewBridges: ['webkit.messageHandlers'],
        webgl: { supported: true, vendor: 'Apple Inc.', renderer: 'Apple GPU' },
      })
    );
    assert.equal(macWk.verdict, 'desktop_webview');
    assert.equal(macWk.clientContext.type, 'desktop_webview');
    assert.equal(macWk.clientContext.hostApp, 'macOS WKWebView');
    assert.equal(macWk.clientContext.isEmbedded, true);

    const winWebView2 = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        platform: 'Win32',
        webviewBridges: ['chrome.webview'],
        webgl: { supported: true, vendor: 'Google Inc.', renderer: 'ANGLE (NVIDIA)' },
      })
    );
    assert.equal(winWebView2.verdict, 'desktop_webview');
    assert.equal(winWebView2.clientContext.hostApp, 'Edge WebView2');
    assert.equal(winWebView2.clientContext.isEmbedded, true);

    const electron = analyzeSnapshot(
      makeNormalSnapshot({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) MyDesktopApp/1.0.0 Chrome/130.0.0.0 Electron/33.0.0 Safari/537.36',
        platform: 'MacIntel',
        webviewBridges: [],
      })
    );
    assert.equal(electron.verdict, 'desktop_webview');
    assert.equal(electron.clientContext.hostApp, 'Electron');
    assert.equal(electron.clientContext.isEmbedded, true);
  });

  it('keeps passive human reading in iOS WKWebView at 0/100 bot score', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 0,
      hasFocus: true,
      trustedClicks: 0,
    });
    assert.equal(res.verdict, 'ios_wkwebview');
    assert.equal(res.botAssessment.score, 0);
    assert.equal(res.botAssessment.isLikelyBot, false);
  });

  it('keeps normal human tapping 5 buttons and flick-scrolling in iOS WKWebView at 0/100', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 538,
      hasFocus: false,
      trustedClicks: 5,
      orphanClicks: 0,
      exactCenterClicks: 0,
      zeroHoldClicks: 0,
      zeroHoldTouchClicks: 0,
      rapidMultiTargetClicks: 0,
      programmaticScrolls: 0,
      syntheticInputs: 0,
      lastPointerType: 'touch',
    });
    assert.equal(res.verdict, 'ios_wkwebview');
    assert.equal(res.botAssessment.score, 0);
    assert.equal(res.botAssessment.isLikelyBot, false);
  });

  it('does not penalize accidental or diluted exact-center taps in normal iOS WKWebView', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const singleAccidental = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 12,
      hasFocus: true,
      trustedClicks: 4,
      exactCenterClicks: 1,
      lastPointerType: 'touch',
    });
    assert.equal(singleAccidental.botAssessment.score, 0);
    assert.equal(singleAccidental.botAssessment.isLikelyBot, false);

    const diluted = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 40,
      hasFocus: true,
      trustedClicks: 20,
      exactCenterClicks: 2,
      lastPointerType: 'touch',
    });
    assert.equal(diluted.botAssessment.score, 0);
    assert.equal(diluted.botAssessment.isLikelyBot, false);
  });

  it('ignores desktop-only mouse kinematics on touch-capable iOS WKWebView', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 10,
      hasFocus: true,
      trustedClicks: 5,
      teleportedMouseClicks: 5,
      linearMousePaths: 5,
      lastPointerType: 'touch',
    });
    assert.equal(res.botAssessment.score, 0);
    assert.equal(res.botAssessment.isLikelyBot, false);
  });

  it('keeps macOS desktop trackpad Tap-to-Click safe from bot false positives', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({ maxTouchPoints: 0 }),
      null,
      {
        pointerMoves: 25,
        organicCurvature: true,
        untrustedEvents: 0,
        zeroCoordClicks: 0,
        scrollEvents: 8,
        hasFocus: true,
        trustedClicks: 8,
        zeroHoldClicks: 8,
        lastPointerType: 'mouse',
      }
    );
    assert.equal(res.verdict, 'standard_browser');
    assert.equal(res.botAssessment.isLikelyBot, false);
    assert.ok(res.botAssessment.score < 20);
  });

  it('detects agent driving real iOS WKWebView via evaluateJavaScript synthetic clicks', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 2,
      zeroCoordClicks: 0,
      scrollEvents: 0,
      hasFocus: true,
    });
    assert.equal(res.verdict, 'hybrid_automated_webview');
    assert.equal(res.clientContext.type, 'ios_wkwebview');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
    assert.equal(res.policy, 'block_or_restrict');
  });

  it('detects agent driving real iOS WKWebView via synthetic click plus programmatic scrolls', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 1,
      zeroCoordClicks: 0,
      scrollEvents: 3,
      hasFocus: true,
      programmaticScrolls: 2,
    });
    assert.equal(res.verdict, 'hybrid_automated_webview');
    assert.equal(res.clientContext.type, 'ios_wkwebview');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
  });

  it('detects agent driving real iOS WKWebView via trusted robotic taps (agent_in_ios_wkwebview profile)', () => {
    const p = getProfile('agent_in_ios_wkwebview');
    const res = analyzeSnapshot(p.snapshot, p.serverSignals, p.behaviorStats);
    assert.equal(res.verdict, 'hybrid_automated_webview');
    assert.equal(res.clientContext.type, 'ios_wkwebview');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
    assert.equal(res.policy, 'block_or_restrict');
  });

  it('detects agent driving real iOS WKWebView via rapid multi-target exact-center taps', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 0,
      hasFocus: true,
      trustedClicks: 3,
      exactCenterClicks: 2,
      rapidMultiTargetClicks: 2,
      lastPointerType: 'touch',
    });
    assert.equal(res.verdict, 'hybrid_automated_webview');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
  });

  it('detects agent driving real iOS WKWebView via repeated programmatic scrolls and orphan click', () => {
    const p = getProfile('ios_spoofed_wkwebview');
    const res = analyzeSnapshot(p.snapshot, null, {
      pointerMoves: 0,
      organicCurvature: false,
      untrustedEvents: 0,
      zeroCoordClicks: 0,
      scrollEvents: 4,
      hasFocus: true,
      trustedClicks: 1,
      orphanClicks: 1,
      programmaticScrolls: 3,
    });
    assert.equal(res.verdict, 'hybrid_automated_webview');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
  });

  it('detects local desktop agent with teleporting exact-center mouse clicks', () => {
    const res = analyzeSnapshot(
      makeNormalSnapshot({ maxTouchPoints: 0 }),
      null,
      {
        pointerMoves: 1,
        organicCurvature: false,
        untrustedEvents: 0,
        zeroCoordClicks: 0,
        scrollEvents: 0,
        hasFocus: true,
        trustedClicks: 3,
        exactCenterClicks: 3,
        teleportedMouseClicks: 2,
        lastPointerType: 'mouse',
      }
    );
    assert.equal(res.verdict, 'cloud_bot');
    assert.equal(res.botAssessment.isLikelyBot, true);
    assert.ok(res.botAssessment.score >= 45);
  });
});

describe('ClientLens Server Integration', () => {
  let server;
  let baseUrl;

  async function ensureStarted() {
    if (server) return;
    server = createServer();
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  }

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('GET / returns 200 HTML with Accept-CH header', async () => {
    await ensureStarted();
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
    assert.ok(res.headers.get('accept-ch'));
    const html = await res.text();
    assert.match(html, /ClientLens/);
  });

  it('GET /api/inspect detects X-Requested-With, HeadlessChrome Sec-CH-UA, missing Accept-Language, and cloud IP', async () => {
    await ensureStarted();
    const { status, body } = await new Promise((resolve, reject) => {
      const addr = server.address();
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: addr.port,
          path: '/api/inspect',
          method: 'GET',
          headers: {
            'X-Requested-With': 'com.acme.shopping',
            'Sec-CH-UA': '"HeadlessChrome";v="131"',
            'X-Forwarded-For': '54.210.18.42',
            'User-Agent': 'Mozilla/5.0 HeadlessChrome/131.0.0.0',
          },
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            resolve({
              status: res.statusCode,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        }
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(status, 200);
    const data = JSON.parse(body);
    assert.equal(data.xRequestedWith, 'com.acme.shopping');
    assert.match(data.secChUa, /HeadlessChrome/);
    assert.equal(data.acceptLanguage, '');
    assert.equal(data.clientIp, '54.210.18.42');
    assert.equal(data.cloudProviderMatch?.provider, 'AWS');
    assert.ok(Array.isArray(data.headerAnomalies));
    assert.ok(data.headerAnomalies.length >= 3);
  });

  it('POST /api/telemetry validates JSON and echoes verdict', async () => {
    await ensureStarted();
    const res = await fetch(`${baseUrl}/api/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verdict: 'cloud_bot', score: 90 }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.verdict, 'cloud_bot');
    assert.ok(data.receivedAt);
  });

  it('rejects path traversal attempts safely', async () => {
    await ensureStarted();
    // Raw http.request preserves /../../etc/passwd without client-side URL normalization
    const status = await new Promise((resolve, reject) => {
      const addr = server.address();
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: addr.port,
          path: '/../../etc/passwd',
          method: 'GET',
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on('error', reject);
      req.end();
    });
    assert.ok([400, 403, 404].includes(status), `Expected 400/403/404, got ${status}`);
  });

  it('GET /favicon.svg returns 200 image/svg+xml', async () => {
    await ensureStarted();
    const res = await fetch(`${baseUrl}/favicon.svg`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /image\/svg\+xml/);
    const svg = await res.text();
    assert.match(svg, /<svg/);
  });
});
