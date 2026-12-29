// Normalized LMS / coursework data schema (UMD, pure).
// Every LMS addon (Moodle, Canvas, Blackboard, ...) adapts its data into these shapes, namespaced by providerId,
// so Today, Calendar, Spotlight, Study Hub Overview, AI widgets and MCP can work with any LMS uniformly.
(function attachPolyKitCourseworkSchema(global) {
  'use strict';

  const PROVIDER_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
  const CAPABILITIES = Object.freeze([
    'courses',
    'assignments',
    'assessments',
    'grades',
    'announcements',
    'updates',
    'teachers',
    'materials',
    'messages',
    'quizzes',
  ]);
  const ASSIGNMENT_STATUSES = Object.freeze(['pending', 'draft', 'submitted', 'graded', 'overdue', 'unknown']);

  const text = (value, max = 200) =>
    String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

  const safeUrl = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href.slice(0, 2000) : '';
    } catch {
      return '';
    }
  };

  const toEpochSec = (value) => {
    if (value === null || value === undefined || value === '') return 0;
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? Math.floor(value.getTime() / 1000) : 0;
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (value <= 0) return 0;
      return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
    }
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed / 1000) : 0;
  };

  const finiteOrNull = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));

  /** 53 bits of a text, as letters and digits (cyrb53). */
  function shortHash(value) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < value.length; i += 1) {
      const c = value.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  /**
   * Whose coursework it is, as a short text to keep with a task: "<site>.<user>", or '' when the provider does not say.
   * It is the same on every computer and holds no address or name.
   */
  function accountKey(account) {
    const site = String(account?.site ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const user = String(account?.user ?? '').trim();
    return site && user ? `${shortHash(site)}.${shortHash(`${site}|${user}`)}` : '';
  }

  function assertProviderId(providerId) {
    const id = String(providerId ?? '').trim();
    if (!PROVIDER_ID_RE.test(id)) throw new Error(`Invalid coursework providerId "${id}"`);
    return id;
  }

  function entityKey(providerId, id) {
    return `${assertProviderId(providerId)}:${String(id ?? '').trim()}`;
  }

  function normalizeCourse(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const id = String(raw.id ?? '').trim();
    if (!id) return null;
    return {
      providerId: pid,
      id,
      key: `${pid}:${id}`,
      code: text(raw.code ?? raw.shortname ?? id, 80),
      title: text(raw.title ?? raw.fullname ?? raw.name ?? raw.code ?? id, 200),
      url: safeUrl(raw.url),
      progress: finiteOrNull(raw.progress),
      starred: Boolean(raw.starred ?? raw.isfavourite),
      active: raw.active !== false,
      term: text(raw.term, 60),
      colorKey: text(raw.colorKey ?? raw.code ?? raw.shortname ?? id, 40),
    };
  }

  const statusOf = (raw) => {
    const status = text(raw.status, 24).toLowerCase();
    return ASSIGNMENT_STATUSES.includes(status) ? status : 'unknown';
  };

  /** Still to do: not handed in or graded. A quiz counts as done only when its addon says so with status. */
  const isOpen = (item) => item?.status !== 'submitted' && item?.status !== 'graded';

  function normalizeAssignment(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const id = String(raw.id ?? '').trim();
    if (!id) return null;
    return {
      providerId: pid,
      id,
      key: `${pid}:${id}`,
      courseId: String(raw.courseId ?? raw.course_id ?? '').trim(),
      courseCode: text(raw.courseCode ?? raw.course_shortname ?? raw.courseName, 80),
      title: text(raw.title ?? raw.name, 200),
      dueAt: toEpochSec(raw.dueAt ?? raw.duedate),
      status: statusOf(raw),
      url: safeUrl(raw.url),
      hasFiles: Boolean(raw.hasFiles),
    };
  }

  function normalizeAssessment(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const id = String(raw.id ?? '').trim();
    if (!id) return null;
    return {
      providerId: pid,
      id,
      key: `${pid}:${id}`,
      courseId: String(raw.courseId ?? raw.course_id ?? '').trim(),
      courseCode: text(raw.courseCode ?? raw.course_shortname ?? raw.courseName, 80),
      title: text(raw.title ?? raw.name, 200),
      kind: text(raw.kind || 'quiz', 30).toLowerCase(),
      assignmentId: String(raw.assignmentId ?? '').trim().slice(0, 80), // set when the quiz is graded as an assignment of its own
      openAt: toEpochSec(raw.openAt ?? raw.timeopen),
      closeAt: toEpochSec(raw.closeAt ?? raw.timeclose),
      attemptsCount: Math.max(0, Math.floor(Number(raw.attemptsCount) || 0)),
      graded: Boolean(raw.graded),
      status: statusOf(raw),
      url: safeUrl(raw.url),
    };
  }

  function normalizeGradeSummary(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const courseId = String(raw.courseId ?? raw.course_id ?? '').trim();
    if (!courseId) return null;
    const items = Array.isArray(raw.items)
      ? raw.items.slice(0, 200).map((it) => ({
          name: text(it?.name ?? it?.itemname, 160),
          gradeFormatted: text(it?.gradeFormatted ?? it?.grade_formatted, 32),
          percentage: text(it?.percentage, 24),
        })).filter((it) => it.name)
      : [];
    return {
      providerId: pid,
      courseId,
      key: `${pid}:${courseId}`,
      courseCode: text(raw.courseCode ?? raw.course_shortname ?? raw.courseName, 80),
      totalFormatted: text(raw.totalFormatted ?? raw.total, 32),
      percentage: text(raw.percentage, 24),
      items,
    };
  }

  function normalizeAnnouncement(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const id = String(raw.id ?? raw.discussion ?? raw.title ?? '').trim();
    if (!id) return null;
    return {
      providerId: pid,
      id,
      key: `${pid}:${id}`,
      courseId: String(raw.courseId ?? raw.course_id ?? '').trim(),
      courseCode: text(raw.courseCode ?? raw.course_shortname ?? raw.courseName, 80),
      title: text(raw.title ?? raw.subject, 200),
      bodyText: text(raw.bodyText ?? raw.message, 600),
      author: text(raw.author, 100),
      postedAt: toEpochSec(raw.postedAt ?? raw.created ?? raw.timemodified),
      url: safeUrl(raw.url),
    };
  }

  function normalizeUpdateItem(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const id = String(raw.id ?? raw.title ?? raw.module_name ?? '').trim();
    if (!id) return null;
    return {
      providerId: pid,
      id,
      key: `${pid}:${id}`,
      courseId: String(raw.courseId ?? raw.course_id ?? '').trim(),
      courseCode: text(raw.courseCode ?? raw.course_shortname ?? raw.courseName, 80),
      title: text(raw.title ?? raw.module_name, 200),
      kinds: Array.isArray(raw.kinds) ? raw.kinds.slice(0, 6).map((k) => text(k, 32)).filter(Boolean) : [],
      updatedAt: toEpochSec(raw.updatedAt ?? raw.timeupdated),
      url: safeUrl(raw.url),
    };
  }

  function normalizeTeacher(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const name = text(raw.name ?? raw.fullname, 120);
    if (!name) return null;
    const email = text(raw.email, 160);
    return {
      providerId: pid,
      courseId: String(raw.courseId ?? raw.course_id ?? '').trim(),
      name,
      role: text(raw.role || 'Instructor', 60),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
    };
  }

  function normalizeConversation(providerId, raw = {}) {
    const pid = assertProviderId(providerId);
    const id = String(raw.id ?? '').trim();
    if (!id) return null;
    return {
      providerId: pid,
      id,
      key: `${pid}:${id}`,
      title: text(raw.title ?? raw.name, 160) || 'Conversation',
      unreadCount: Math.max(0, Math.floor(Number(raw.unreadCount ?? raw.unreadcount) || 0)),
      lastText: text(raw.lastText, 240),
      updatedAt: toEpochSec(raw.updatedAt),
    };
  }

  const NORMALIZERS = Object.freeze({
    courses: normalizeCourse,
    assignments: normalizeAssignment,
    assessments: normalizeAssessment,
    grades: normalizeGradeSummary,
    announcements: normalizeAnnouncement,
    updates: normalizeUpdateItem,
    teachers: normalizeTeacher,
    messages: normalizeConversation,
    quizzes: normalizeAssessment,
  });

  function normalizeList(kind, providerId, items) {
    const fn = NORMALIZERS[kind];
    if (!fn || !Array.isArray(items)) return [];
    const out = [];
    for (const item of items.slice(0, 500)) {
      const normalized = fn(providerId, item);
      if (normalized) out.push(normalized);
    }
    return out;
  }

  const api = Object.freeze({
    PROVIDER_ID_RE,
    CAPABILITIES,
    ASSIGNMENT_STATUSES,
    isOpen,
    accountKey,
    toEpochSec,
    assertProviderId,
    entityKey,
    toEpochSec,
    safeUrl,
    normalizeCourse,
    normalizeAssignment,
    normalizeAssessment,
    normalizeGradeSummary,
    normalizeAnnouncement,
    normalizeUpdateItem,
    normalizeTeacher,
    normalizeConversation,
    normalizeList,
  });

  global.PolyKitCourseworkSchema = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
