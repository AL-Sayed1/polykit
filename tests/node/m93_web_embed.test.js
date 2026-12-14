'use strict';
// Web page widget: what students paste is made to work, and sites that refuse framing are explained.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { prepare, toEmbed, parseStart, frameRefusal, sameSite } = require('../../src/shared/webEmbed');
const { validateFrameUrl } = require('../../src/shared/frameUrl');
const { createEmbedChecker } = require('../../src/services/embedCheck');
const { installFrameGuards } = require('../../src/main/frameGuards');

test('bare addresses get https and http is upgraded', () => {
  assert.equal(prepare('www.youtube.com').url, 'https://www.youtube.com');
  assert.equal(prepare('  example.org/timetable  ').url, 'https://example.org/timetable');
  assert.equal(prepare('http://example.org/a').url, 'https://example.org/a');
  assert.equal(prepare('https://example.org/a').changed, false);
  assert.ok(validateFrameUrl(prepare('www.youtube.com').url).ok);
  assert.deepEqual(prepare('').notes, []);
  // Still rejected by the safety check after normalising.
  assert.equal(validateFrameUrl(prepare('localhost:3000').url).ok, false);
  assert.equal(validateFrameUrl(prepare('192.168.1.1').url).ok, false);
});

test('YouTube links of every common shape become the privacy player', () => {
  const player = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0';
  for (const link of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'youtube.com/watch?v=dQw4w9WgXcQ&feature=share',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
  ]) assert.equal(prepare(link).url, player, link);
  assert.equal(prepare('https://youtu.be/dQw4w9WgXcQ?t=90').url, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=90');
  assert.equal(prepare('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s').url, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=90');
  assert.equal(prepare('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123_abc').url, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&list=PL123_abc');
  assert.equal(prepare('https://www.youtube.com/playlist?list=PL123_abc').url, 'https://www.youtube-nocookie.com/embed/videoseries?list=PL123_abc');
  // The plain page keeps its own link for Open in browser.
  assert.equal(prepare('youtu.be/dQw4w9WgXcQ').link, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(prepare('youtu.be/dQw4w9WgXcQ').provider, 'YouTube');
  // The home page and channels are not videos: left alone, so the refusal check can explain them.
  assert.equal(toEmbed('https://www.youtube.com/'), null);
  assert.equal(toEmbed('https://www.youtube.com/@somechannel'), null);
  assert.equal(toEmbed('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), null);
  assert.equal(toEmbed('https://www.youtube.com/watch?v=<script>'), null);
});

test('Vimeo, Spotify and Google links become their embeddable forms', () => {
  assert.equal(prepare('vimeo.com/76979871').url, 'https://player.vimeo.com/video/76979871?dnt=1');
  assert.equal(prepare('https://vimeo.com/1060225544/a40122d4b4').url, 'https://player.vimeo.com/video/1060225544?h=a40122d4b4&dnt=1');
  assert.equal(toEmbed('https://player.vimeo.com/video/76979871'), null);
  assert.equal(prepare('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=x').url, 'https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M');
  assert.equal(prepare('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC').url, 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(toEmbed('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC'), null);
  assert.equal(prepare('https://docs.google.com/document/d/1AbCdEf/edit?usp=sharing').url, 'https://docs.google.com/document/d/1AbCdEf/preview');
  assert.equal(prepare('https://docs.google.com/spreadsheets/d/1AbCdEf/edit#gid=0').url, 'https://docs.google.com/spreadsheets/d/1AbCdEf/preview');
  assert.equal(prepare('https://docs.google.com/presentation/d/1AbCdEf/edit').provider, 'Google Slides');
  assert.equal(toEmbed('https://docs.google.com/document/d/e/2PACX-1v/pub'), null);
  assert.equal(prepare('https://docs.google.com/forms/d/e/1FAIpQL/viewform').url, 'https://docs.google.com/forms/d/e/1FAIpQL/viewform?embedded=true');
  assert.equal(toEmbed('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseStart('1h2m3s'), 3723);
  assert.equal(parseStart('bogus'), 0);
});

test('frameRefusal reads X-Frame-Options and CSP frame-ancestors', () => {
  assert.equal(frameRefusal({ 'X-Frame-Options': 'SAMEORIGIN' }), 'x-frame-options');
  assert.equal(frameRefusal({ 'x-frame-options': ['DENY'] }), 'x-frame-options');
  assert.equal(frameRefusal({ 'x-frame-options': 'ALLOW-FROM https://a.example' }), null);
  assert.equal(frameRefusal({ 'content-security-policy': "default-src 'self'; frame-ancestors 'self' https://*.google.com" }), 'csp');
  assert.equal(frameRefusal({ 'content-security-policy': "frame-ancestors 'none'" }), 'csp');
  assert.equal(frameRefusal({ 'content-security-policy': 'frame-ancestors *', 'x-frame-options': 'DENY' }), null);
  assert.equal(frameRefusal({ 'content-security-policy-report-only': "frame-ancestors 'none'" }), null);
  assert.equal(frameRefusal({ 'content-security-policy': "script-src 'self'" }), null);
  assert.equal(frameRefusal({}), null);
  assert.equal(frameRefusal(new Headers({ 'X-Frame-Options': 'deny' })), 'x-frame-options');
  assert.equal(sameSite('https://www.youtube.com/', 'https://youtube.com/watch'), true);
  assert.equal(sameSite('https://a.example/', 'https://b.example/'), false);
  assert.equal(sameSite('nope', 'nope'), false);
});

test('the embed check asks the site once and never calls a network failure a refusal', async () => {
  const calls = [];
  const reply = (headers, url) => async (u, opts) => {
    calls.push({ u, opts });
    return { url: url || u, status: 200, headers: new Headers(headers), body: { cancel() {} } };
  };
  assert.deepEqual(await createEmbedChecker({ fetch: reply({ 'x-frame-options': 'SAMEORIGIN' }) })('https://www.youtube.com/'),
    { embeddable: false, reason: 'x-frame-options', finalUrl: 'https://www.youtube.com/' });
  assert.equal((await createEmbedChecker({ fetch: reply({}) })('https://example.org/')).embeddable, true);
  assert.equal(calls[0].opts.method, 'GET');
  assert.equal(calls[0].opts.redirect, 'follow');
  assert.equal((await createEmbedChecker({ fetch: async () => { throw new Error('offline'); } })('https://example.org/')).embeddable, null);
  // Never asked about local addresses, and a redirect to one is not judged.
  let asked = false;
  assert.equal((await createEmbedChecker({ fetch: async () => { asked = true; } })('https://localhost/')).embeddable, null);
  assert.equal(asked, false);
  assert.equal((await createEmbedChecker({ fetch: reply({ 'x-frame-options': 'DENY' }, 'https://10.0.0.1/') })('https://example.org/')).embeddable, null);
  // A slow site times out as unknown.
  const slow = createEmbedChecker({ timeoutMs: 20, fetch: (u, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) });
  assert.equal((await slow('https://example.org/')).embeddable, null);
});

test('a refused frame load is reported, other failures are not', () => {
  const wc = new EventEmitter();
  const seen = [];
  installFrameGuards({ webContents: wc, onFrameRefused: (url) => seen.push(url) });
  wc.emit('did-fail-load', {}, -27, 'ERR_BLOCKED_BY_RESPONSE', 'https://www.youtube.com/', false);
  wc.emit('did-fail-load', {}, -30, 'ERR_BLOCKED_BY_CSP', 'https://github.com/', false);
  wc.emit('did-fail-load', {}, -27, 'ERR_BLOCKED_BY_RESPONSE', 'https://www.youtube.com/', true); // main frame
  wc.emit('did-fail-load', {}, -3, 'ERR_ABORTED', 'https://example.org/', false);
  wc.emit('did-fail-load', {}, -20, 'ERR_BLOCKED_BY_CLIENT', 'https://example.org/', false);
  wc.emit('did-fail-load', {}, -27, 'ERR_BLOCKED_BY_RESPONSE', 'file:///x', false);
  assert.deepEqual(seen, ['https://www.youtube.com/', 'https://github.com/']);
});
