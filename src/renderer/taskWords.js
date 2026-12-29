// A task typed as one line: "Lab report IT6030 friday 5pm !high, do wednesday, remind me at 7pm". spotlightParser.js reads
// the course, the date, the repeat and the priority; this adds the day to do it and the reminder, and says what was read.
// Used by every place a task can be typed. Pure (UMD).
(function attachPolyKitTaskWords(root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const Spotlight = root.PolyKitSpotlight || (node ? require('./spotlightParser') : null);
  const Plan = root.PolyKitTaskPlan || (node ? require('../shared/taskPlan') : null);
  const Due = root.PolyKitDueDate || (node ? require('../shared/dueDate') : null);
  const Repeat = root.PolyKitRepeat || (node ? require('../shared/repeat') : null);

  const DAY = '(?:today|tonight|tomorrow|tmrw?|(?:(?:this|next)\\s+)?(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?|in\\s+\\d{1,2}\\s+days?|\\d{1,2}(?:st|nd|rd|th)?\\s+[a-z]{3,9}|[a-z]{3,9}\\s+\\d{1,2}(?:st|nd|rd|th)?)';
  const END = '(?=\\s|$|[.,!?;:])';
  // "do friday", not "what to do friday": that is a title.
  const PLAN_RE = new RegExp(`(?<!\\bto)(?:^|[\\s,]+)(?:do(?:\\s+it)?|plan(?:ned)?(?:\\s+(?:it|for))?)\\s+(?:on\\s+)?(${DAY})${END}`, 'i');
  const REMIND_RE = /(?:^|[\s,]+)(?:and\s+)?(?:remind(?:er)?\s+me|remind(?:er)?\s+(?=at\b|on\b|\d|the\b|tomorrow\b|tonight\b|today\b))\s*(.+)$/i;
  const REMIND_TO_RE = /^\s*remind\s+me\s+to\s+(.+)$/i;
  const BEFORE_RE = /^(?:(\d{1,2})\s+days?|(?:a|one|the)\s+(?:day|evening|night)|1\s+day)\s+before(?:\s+(?:it(?:'s|\s+is)?\s+)?due)?/i;

  const squash = (text) => text.replace(/\s+/g, ' ').replace(/\s*,\s*$/, '').trim();

  /** The moment ('YYYY-MM-DDTHH:MM') said by "at 7pm", "tomorrow morning", "friday": today when no day is named. */
  function moment(said, now) {
    if (!said.dueDate && !said.dueTime) return '';
    const today = Plan.dayOf(now);
    const time = said.dueTime || '08:00';
    const day = said.dueDate || (time > Plan.timeOf(now) ? today : Plan.addDays(today, 1));
    return `${day}T${time}`;
  }

  /** Takes "remind me …" off the end: { rest, reminder }, or null. What follows the time goes back to the title. */
  function takeReminder(text, now) {
    const m = REMIND_RE.exec(text);
    if (!m) return null;
    const before = BEFORE_RE.exec(m[1]);
    if (before) {
      const time = Spotlight.parseSpotlightTaskInput(m[1].slice(before[0].length), { now }).dueTime;
      return { rest: text.slice(0, m.index), reminder: { daysBefore: Number(before[1]) || 1, time: time || '18:00' } };
    }
    const said = Spotlight.parseSpotlightTaskInput(m[1], { now });
    const at = moment(said, now);
    return at ? { rest: `${text.slice(0, m.index)} ${said.title}`, reminder: { at } } : null;
  }

  function takePlan(text, now) {
    const m = PLAN_RE.exec(text);
    const day = m && Spotlight.parseSpotlightTaskInput(m[1], { now }).dueDate;
    const rest = day ? text.replace(m[0], ' ') : '';
    return day && squash(rest) ? { rest, planDate: day } : null;
  }

  /**
   * parse(text, { courses, forceExam, now, skip }) → the fields of a task: title, courseCode, courseName, dueDate, dueTime,
   * priority, isExam, examDetectedBy, and repeat, planDate and reminders when they were said. `skip` names the kinds that
   * were read wrong ('due', 'plan', 'remind', 'course', 'exam', 'priority'): those words stay in the title.
   */
  function parse(text, { courses = [], forceExam = false, now = new Date(), skip = [] } = {}) {
    const today = Plan.dayOf(now);
    const asked = !skip.includes('remind') && REMIND_TO_RE.exec(text); // "remind me to call the library at 4pm" is a task and its reminder
    if (asked) {
      const task = parse(asked[1], { courses, forceExam, now, skip });
      if (task.title && !task.reminders) {
        if (task.dueTime) {
          const at = moment(task, now);
          return { ...task, dueDate: '', dueTime: '', planDate: at.slice(0, 10), reminders: [{ at }], ...(task.repeat ? { dueDate: at.slice(0, 10) } : {}) };
        }
        if (task.dueDate) return { ...task, dueDate: task.repeat ? task.dueDate : '', planDate: task.dueDate, reminders: [{ at: `${task.dueDate}T08:00` }] };
        return task;
      }
    }
    const reminded = skip.includes('remind') ? null : takeReminder(text, now);
    const planned = skip.includes('plan') ? null : takePlan(reminded ? reminded.rest : text, now);
    const body = planned ? planned.rest : reminded ? reminded.rest : text;
    const task = Spotlight.parseSpotlightTaskInput(squash(body), { courses, forceExam, now, skip });
    // "at 5pm" with no day: the next time the clock says so.
    if (task.dueTime && !task.dueDate) task.dueDate = task.dueTime > Plan.timeOf(now) ? today : Plan.addDays(today, 1);
    if (planned) task.planDate = planned.planDate;
    if (reminded) {
      const { reminder } = reminded;
      const at = Plan.reminderAt(reminder, task);
      if (at && at > `${today}T${Plan.timeOf(now)}`) task.reminders = [reminder]; // one that has passed would never ring
    }
    return task;
  }

  /** What was understood, in a few words each: [{ kind, text }]. */
  function said(task, now = Date.now()) {
    const out = [];
    const add = (kind, text) => text && out.push({ kind, text });
    if (task.dueDate) add('due', `Due ${Due.label(task, now)}`);
    if (task.planDate) add('plan', `Do ${Due.label({ dueDate: task.planDate }, now)}`);
    if (task.repeat) add('repeat', Repeat.label(Repeat.normalize(task.repeat, task.dueDate)));
    for (const r of task.reminders || []) {
      const at = Plan.reminderAt(r, task);
      if (at) add('remind', `Reminder ${Due.label({ dueDate: at.slice(0, 10), dueTime: at.slice(11) }, now)}`);
    }
    add('course', task.courseCode);
    if (task.isExam) add('exam', 'Exam');
    if (task.priority !== 'normal') add('priority', task.priority === 'high' ? 'High priority' : 'Low priority');
    return out;
  }

  /** The fields tasks.create takes. */
  const fields = (task) => ({
    title: task.title,
    dueDate: task.dueDate || '',
    dueTime: task.dueTime || '',
    courseCode: task.courseCode || '',
    priority: task.priority || 'normal',
    isExam: Boolean(task.isExam),
    linkedDeckIds: [],
    ...(task.repeat ? { repeat: task.repeat } : {}),
    ...(task.planDate ? { planDate: task.planDate } : {}),
    ...(task.reminders?.length ? { reminders: task.reminders } : {}),
  });

  root.PolyKitTaskWords = Object.freeze({ parse, said, fields });
  if (node) module.exports = root.PolyKitTaskWords;
})(typeof window !== 'undefined' ? window : globalThis);
