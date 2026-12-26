/**
 * Lightweight client-side helper for GCP reCAPTCHA Enterprise / v3.
 * When VITE_RECAPTCHA_SITE_KEY is not configured, returns null so local dev
 * works seamlessly without loading external Google scripts.
 */
let scriptPromise = null;

export function getRecaptchaSiteKey() {
  return import.meta.env.VITE_RECAPTCHA_SITE_KEY || '';
}

export function loadRecaptchaScript(siteKey = getRecaptchaSiteKey(), mode = 'enterprise') {
  if (!siteKey || typeof window === 'undefined') return Promise.resolve(false);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const src =
      mode === 'enterprise'
        ? `https://www.google.com/recaptcha/enterprise.js?render=${encodeURIComponent(siteKey)}`
        : `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export async function executeRecaptcha(action = 'submit', mode = 'enterprise') {
  const siteKey = getRecaptchaSiteKey();
  if (!siteKey) return null;

  const loaded = await loadRecaptchaScript(siteKey, mode);
  if (!loaded || !window.grecaptcha) return null;

  const api = mode === 'enterprise' ? window.grecaptcha.enterprise : window.grecaptcha;
  if (!api?.ready || !api?.execute) return null;

  return new Promise((resolve) => {
    api.ready(async () => {
      try {
        const token = await api.execute(siteKey, { action });
        resolve(token);
      } catch {
        resolve(null);
      }
    });
  });
}
