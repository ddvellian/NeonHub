import { Capacitor } from '@capacitor/core';

export const APP_VERSION = '1.0.0';
export const GITHUB_REPO = 'ddvellian/neonhub';

function isNewerVersion(latest, current) {
  const a = String(latest).replace(/^v/, '').split('.').map(Number);
  const b = String(current).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const numA = a[i] || 0;
    const numB = b[i] || 0;
    if (numA > numB) return true;
    if (numA < numB) return false;
  }
  return false;
}

export function getPlatformLabel() {
  if (Capacitor.getPlatform() === 'android') return 'Android';
  if (navigator.userAgent.toLowerCase().includes('electron')) return 'Windows Desktop';
  return 'Web';
}

export async function checkAppUpdate(force = false) {
  const platform = Capacitor.getPlatform();
  if (!force && platform !== 'android') return null;

  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) return null;
    const release = await res.json();
    const latest = (release.tag_name || '').replace(/^v/, '');
    if (!latest || !isNewerVersion(latest, APP_VERSION)) {
      return force ? { upToDate: true, version: APP_VERSION } : null;
    }

    const assets = release.assets || [];
    const apk = assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
    const exe = assets.find((a) => a.name.toLowerCase().endsWith('.exe'));

    return {
      upToDate: false,
      version: latest,
      notes: release.body || '',
      url: platform === 'android'
        ? (apk?.browser_download_url || release.html_url)
        : (exe?.browser_download_url || release.html_url)
    };
  } catch (e) {
    return null;
  }
}
