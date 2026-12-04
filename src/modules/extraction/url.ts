const UNSUPPORTED_URL_PATTERNS: Array<{ test: (url: string) => boolean; reason: string }> = [
  {
    test: (u) => u.startsWith('chrome://') || u.startsWith('edge://') || u.startsWith('brave://'),
    reason: 'Browser internal pages cannot be read by extensions.',
  },
  {
    test: (u) => u.startsWith('chrome-extension://') || u.startsWith('moz-extension://'),
    reason: 'Extension pages cannot be analyzed.',
  },
  {
    test: (u) => u.startsWith('about:') || u.startsWith('devtools:') || u.startsWith('view-source:'),
    reason: 'Special browser pages cannot be extracted.',
  },
  {
    test: (u) =>
      u.startsWith('https://chromewebstore.google.com') ||
      u.startsWith('https://chrome.google.com/webstore'),
    reason: 'Chrome restricts extensions from accessing the Chrome Web Store.',
  },
  {
    test: (u) => !u.startsWith('http://') && !u.startsWith('https://') && !u.startsWith('file://'),
    reason: 'Only standard web pages (http/https) are supported.',
  },
];

export function classifyTabUrl(url?: string): { isSupported: boolean; reason?: string } {
  if (!url) {
    return {
      isSupported: false,
      reason: 'No readable URL detected on this tab. Click the PageLens AI icon to grant access.',
    };
  }
  for (const rule of UNSUPPORTED_URL_PATTERNS) {
    if (rule.test(url)) {
      return { isSupported: false, reason: rule.reason };
    }
  }
  return { isSupported: true };
}

