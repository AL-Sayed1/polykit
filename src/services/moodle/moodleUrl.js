'use strict';

// Moodle site address helpers, shared by MoodleClient and the login screen.

const MOODLE_URL_HINT = 'Enter your Moodle site address, like https://moodle.youruniversity.edu';

/**
 * Turns what a student types or pastes ("moodle.uni.edu", ".../login/index.php", ".../my/") into the
 * site's base address. Returns '' when it is not an http(s) address.
 */
function normalizeMoodleUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  if (!u.hostname) return '';
  let p = u.pathname
    .replace(/\/(login\/index\.php|login\/token\.php|my\/?|index\.php|webservice\/rest\/server\.php|admin\/tool\/mobile\/launch\.php)$/i, '')
    .replace(/\/+$/, '');
  return `${u.protocol}//${u.host}${p}`;
}

module.exports = { MOODLE_URL_HINT, normalizeMoodleUrl };
