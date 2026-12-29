'use strict';

const EARLIER_SINCE = require('./apiSince');

// The exact addon API, one entry per member, for the polykit-addon AI skill (ai-skill/skills/polykit-addon).
// scripts/build-addon-skill.js turns this into references/api.json, references/api-*.md and
// references/polykit-addon.d.ts. tests/node/m92_addon_skill.test.js checks that every member here exists in the real
// API objects (src/main/addonHost.js, src/renderer/core/addons.js, src/renderer/boot/addonWindow.js,
// src/mcp/createServer.js) and that every real member is listed here, so this file cannot drift from the code.
//
// Entry: { path, ts, summary, more?, details?, guide?, throws?, returns? }
//   path     where the member is reached, from the context's root object (`api.views.add`)
//   ts       its TypeScript declaration inside the parent interface (used for the .d.ts file)
//   summary  one line: what it does
//   more     a second signature a later version added; `ts` itself never changes once released
//   details  anything an addon author must know to use it right (limits, order, what is clamped or ignored)
//   throws   when it throws, in the words of the error
//   guide    the guide page and section that shows it in use

const { SETTINGS_PLACES } = require('../../src/shared/projectMeta');
const { contentEntries, CONTENT_TYPES } = require('./apiCatalogContent');

//   stability 'stable' (kept across releases) or 'unstable' (may change in any release); since: the PolyKit that added it
const TYPES = String.raw`
/** Any value that survives JSON.stringify / structured cloning (no functions, DOM nodes or class instances). */
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** addon.json after PolyKit checked it (src/services/addonPackage.js normalizeManifest). */
interface Manifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  homepage: string;
  polykit: string;
  main: string;
  mcp: string;
  renderer: { scripts: string[]; styles: string[] };
  windows: { kipPet?: { scripts: string[]; styles: string[] }; kipPanel?: { scripts: string[]; styles: string[] } };
  shortcuts: ManifestShortcut[];
  notifications: { id: string; label: string; description: string; default: boolean }[];
}

interface ManifestShortcut {
  name: string;
  label: string;
  description: string;
  keys: string | { win: string; mac: string };
  view: string;
  after?: string;
}

/** PolyKit's update checker state. */
interface UpdateStatus {
  status: 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'ready' | 'error';
  current: string;
  latest: null | { version: string; name?: string; notes?: string; url?: string; publishedAt?: string; needs?: string };
  installable?: boolean;
  installing?: boolean;
  mode: string;
  progress: number;
  error: string;
  checkedAt: string | null;
  pageUrl?: string;
}

/** The answer convention every handler should use. */
/** An addon on this computer. repository: 'official', the https address of a repository's list, or '' (from a file). PolyKit 4.4.0. */
interface InstalledAddon { id: string; name: string; version: string; on: boolean; error: string; repository: string }
interface Result { success: boolean; message?: string; [key: string]: unknown }

/** The timetable shape read by Today, Calendar, Kip, class alerts, the menu bar and the polykit_timetable AI tool. PolyKit saves every timetable in this shape and drops other fields. */
interface Schedule {
  term?: string;
  termDescription?: string;
  cachedAt?: string;
  /** First and last day of classes, "YYYY-MM-DD". (PolyKit 4.2) */
  termStart?: string;
  termEnd?: string;
  /** For a timetable that repeats over 2 to 4 weeks. start: the first day of a week 1; a week runs seven days from there. (PolyKit 4.2) */
  weeks?: { count: number; names?: string[]; start: string };
  /** Days without classes, "YYYY-MM-DD". pausesWeeks: the week after carries on where the weeks left off. (PolyKit 4.2) */
  holidays?: Array<{ from: string; to?: string; name?: string; pausesWeeks?: boolean }>;
  courses: Array<{
    /** Any stable id for the class. */
    id?: string;
    subject: string;
    courseNumber: string;
    title: string;
    instructor?: string;
    meetings: Array<{
      days: Array<'SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT'>;
      beginTime: string; // "0900"
      endTime: string; // "1015"
      building?: string;
      room?: string;
      locationLabel?: string;
      /** The week numbers it takes place in, from 1. Leave it out for every week. (PolyKit 4.2) */
      weeks?: number[];
    }>;
  }>;
}

interface ViewDef {
  /** Lower-case letters, digits and dashes, up to 40. It is yours alone: use it with every api call. When another page has the same id, both stay and yours goes by "<addon id>-<id>" in the page (its section is #view-<addon id>-<id>), so style your own classes, not #view-<id>. (Before PolyKit 4.4 such an addon did not start.) */
  id: string;
  title: string;
  navLabel?: string;
  /** SVG markup, about 15x15, drawn with currentColor. */
  icon?: string;
  /** The page markup. Inline <script> and on*="" attributes do not run (content security policy). */
  html: string;
  badgeId?: string;
  /** Commands Spotlight offers for this page. run() opens something inside it, after PolyKit shows the page. */
  spotlight?: Array<{ label: string; run?: () => void }>;
  onShow?: () => void;
  onHide?: () => void;
  /** Runs once, the first time the page is shown. */
  lazyLoad?: () => void;
  /** 'full': your page gets the whole area, without PolyKit's margins and scrolling. For a canvas, a map or a board that scrolls itself. */
  layout?: 'full';
}

interface WidgetContext {
  id: string;
  instanceId: string;
  config: { [key: string]: unknown };
  root: HTMLElement | null;
  /** Aborted when the card is removed: addEventListener(type, fn, { signal: w.signal }). */
  signal?: AbortSignal;
  /** Timers that stop when the card is removed: w.timers.setInterval(fn, ms), w.timers.setTimeout(fn, ms). */
  timers: { setInterval(fn: () => void, ms: number): unknown; setTimeout(fn: () => void, ms: number): unknown; clearAll?(): void };
}

interface WidgetSpec {
  /** kebab-case. Keep it across versions. When another card has the same id, both stay and yours goes by "<addon id>-<id>". */
  id: string;
  title: string;
  description?: string;
  /** Update order among cards (default 1000). */
  order?: number;
  /** In bento units: 12 columns wide, rows of 40 px. */
  defaultSize?: { w: number; h: number };
  minSize?: { w: number; h: number };
  /** The card's markup (one root element). PolyKit keeps it in a parking slot until the card is placed. */
  html?: string;
  /** Or: an element you built (singleton cards). */
  root?: (doc: Document) => HTMLElement;
  /** Or, with multiple: true, builds a new root for each copy of the card. */
  create?: (doc: Document) => HTMLElement;
  multiple?: boolean;
  fill?: boolean;
  mount?: (root: HTMLElement, w: WidgetContext) => void;
  /** Runs on every Today redraw. Make it idempotent. data is a copy: your changes to it change nothing. */
  update?: (data: { sched: any; dashboard: any; stats: any }, w: WidgetContext) => void;
  unmount?: (w: WidgetContext) => void;
  onShow?: (w: WidgetContext) => void;
  onHide?: (w: WidgetContext) => void;
  /** Shelf group: overview, schedule, coursework, focus, or tools (default). */
  category?: 'overview' | 'schedule' | 'coursework' | 'focus' | 'tools';
  /** The little picture on its shelf tile: up to 12 boxes [x, y, w, h, accent 0|1] on a 96 x 52 canvas. */
  preview?: [number, number, number, number, 0 | 1][];
  [key: string]: unknown;
}

/** A course file for api.documents.open, as your file source lists it. */
interface DocumentFile {
  /** With its extension: "Week 3.pptx". */
  name: string;
  fileurl: string;
  /** The file source it belongs to. Default: your addon id. */
  sourceId?: string;
  courseId?: string | number;
  mimetype?: string;
  size?: number;
  /** Unix seconds. A newer file offers itself when the person opens one they highlighted. */
  timemodified?: number;
  beside?: boolean;
}

/** A read-only data scope an addon exposes to AI widgets, named "<addon id>:<name>". */
interface WidgetScopeDef {
  name: string;
  label?: string;
  description?: string;
  /** Default true: personal scopes require explicit user consent before sharing with external domains. */
  personal?: boolean;
  /** Marks the scope pill as sensitive on the approval card. */
  sensitive?: boolean;
  read: () => Json;
}

/** Confirmation dialog options for api.ui.confirm(). */
/** api.storage in app and window scripts: your addon's own JSON values, wiped when the addon is removed. */
interface AddonStorage {
  get<T = Json>(key: string, fallback?: T): T;
  set(key: string, value: Json): boolean;
  remove(key: string): boolean;
  keys(): string[];
  clear(): void;
}

interface ConfirmOptions {
  title?: string;
  text?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

/** A context signal for Kip's mood and speech rotation in the main window. */
interface KipSignalDef {
  id: string;
  priority?: 'alert' | 'calm';
  /** One of api.kip.expressions(). Default 'addon_ok'. */
  expression?: string;
  label: string;
  /** Accepted for older addons; since 4.1 Kip's bubble has no mood colour, so it shows nowhere. */
  pillTone?: 'pill-urgent' | 'pill-warning' | 'pill-ok' | 'pill-accent' | 'pill-neutral';
  when: () => boolean | { priority?: 'alert' | 'calm'; expression?: string; label?: string; pillTone?: string; lines?: string[] } | null | undefined;
}

/** A picture for Kip as data: PolyKit checks it and paints it. One pixel is one of Kip's own. */
interface KipPicture {
  /** Whole pixels. The most depends on the spot: head 80 x 44, ears 112 x 60, face 54 x 40, desk 48 x 48, garland 100 x 28. */
  width: number;
  height: number;
  /** Up to 32 colours: one character for each, and what it is, as in { k: '#170d0a' }. "." is always an empty pixel. */
  colors: { [key: string]: string };
  /** Up to 24 frames: each is as many rows as height says, of as many colour keys as width says, with a line break between rows. */
  frames: string[];
  /** Which frames play over and over, by number (up to 64). Default: all of them in order. With less motion, only the first shows. */
  loop?: number[];
  /** The same for the night, 10 pm to 6 am (room pieces). */
  night?: number[];
  /** The same for a moment after it was pressed ("desk"). */
  pressed?: number[];
  /** How long each frame stays, 60 to 4000 ms. Default 420. */
  ms?: number;
}

/** One thing for Kip's wardrobe. */
interface KipCosmeticDef {
  /** Lower-case letters, digits and dashes. Never change it: what Kip has on is remembered by it. */
  id: string;
  /** head, ears and face are worn, one of each at a time. desk and garland are for his room, with one thing from an addon in each. */
  spot: 'head' | 'ears' | 'face' | 'desk' | 'garland';
  name: string;
  /** One sentence under its name in the wardrobe. Your addon's name follows it. */
  description?: string;
  /** What Kip says when it goes on for the first time. A face in brackets first picks one, as in "[proud] A hat!". */
  line?: string;
  /** What pressing it does, for screen readers and its tooltip ("desk"). Default: its name. */
  label?: string;
  /** How far it comes down over the top of his head, in pixels. Default 2 for head, 42 for ears. */
  overlap?: number;
  /** Without it, Kip has the piece at once. A level lists it with his own rewards; a hint shows as a secret until when() is true. */
  unlock?: { level: number } | { hint: string; when: () => boolean };
  /** What flies up when it is pressed ("desk"). */
  puff?: 'heart' | 'note' | 'confetti';
  /** It was pressed in his room ("desk"). */
  onPress?: () => void;
  picture: KipPicture;
}

/** What api.kip.addCosmetics gives back. */
interface KipCosmetics {
  /** Changes one of them, by its id. */
  update(id: string, patch: { name?: string; description?: string; line?: string; label?: string; picture?: KipPicture }): void;
  /** Takes them all back. What Kip has on is remembered, for when they return. */
  remove(): void;
}

/** api.stage.open(): one layer over the whole window, for a game, a focus mode or a slideshow. */
interface StageDef {
  /** What the stage is, for screen readers. */
  label: string;
  /** Its markup. Style it with your own classes; the stage itself has no frame. */
  html?: string;
  /** Classes for the stage's body element. */
  className?: string;
  /** Open it filling the screen (the window goes full screen too). */
  fullScreen?: boolean;
  /** After it closed: 'closed' (you called close), 'escape', 'outside' (a click beside it), 'replaced' (another stage opened) or 'window' (the person closed PolyKit's window). */
  onClose?: (reason: 'closed' | 'escape' | 'outside' | 'replaced' | 'window') => void;
  /** Escape or a click beside it: return false to keep it open (for example, pause a game instead). */
  onDismiss?: (reason: 'escape' | 'outside') => boolean | void;
  /** The stage started or stopped filling the screen, including when the person left full screen with the system's own key. */
  onFullScreenChange?: (on: boolean) => void;
}

/** An open stage. */
interface StageHandle {
  /** The stage's body: your markup is inside it. */
  readonly element: HTMLElement;
  close(): void;
  /** Fills the screen (true) or goes back to a layer over the page. Returns the new state. */
  setFullScreen(on: boolean): boolean;
  isFullScreen(): boolean;
  isOpen(): boolean;
}

/** A copy of the Pomodoro timer. */
interface PomodoroState {
  phase: 'focus' | 'short_break' | 'long_break';
  running: boolean;
  paused: boolean;
  remainingSec: number;
  totalSec: number;
  /** Round number, from 1. */
  cycle: number;
  completedToday: number;
  /** The focus goal the person typed. */
  label: string;
  /** This break follows a finished focus session (not a skipped one). */
  focusCompleted: boolean;
}

/** A button in the Pomodoro sheet and on Today's Pomodoro card. */
interface PomodoroActionDef {
  id: string;
  /** Button text, up to 30 characters ("Play Break Game"). */
  label: string;
  /** Tooltip. */
  title?: string;
  /** SVG markup shown before the label. */
  icon?: string;
  /** Whether to show it now. Without it, in every break. */
  when?: (state: PomodoroState) => boolean;
  run: () => void | Promise<void>;
}

/** A button in the top bar, beside Search, Pomodoro and Sync. */
interface TopbarButtonDef {
  id: string;
  /** What the button does, up to 40 characters: the hover card's title and what screen readers say ("Play Break Game"). */
  label: string;
  /** A word beside the icon, up to 12 characters ("Game"). Without it the button is just its icon. */
  text?: string;
  /** The hover card's title when it should differ from label, up to 60 characters. */
  title?: string;
  /** A line or two under the title in the hover card, up to 200 characters. Screen readers say it after the label. */
  description?: string;
  /** svg markup (shown 14 x 14; use currentColor). */
  icon?: string;
  /** 'neutral' (default) looks like Sync; 'accent' and 'green' stand out, for something that is on now. */
  tone?: 'neutral' | 'accent' | 'green';
  /** A small mark on its corner (PolyKit 4.4): 'busy' is a turning ring, 'attention' an exclamation mark. Say in description what it means. */
  badge?: 'busy' | 'attention' | '';
  /** The built-in control it follows (default 'sync', the end of the bar). Buttons after the same control keep the order they were added in. */
  after?: 'search' | 'pomodoro' | 'sync';
  /** Start hidden; show it later with setHidden(false). */
  hidden?: boolean;
  /** The name of one of your addon.json shortcuts: its keys show in the hover card, as on the built-in buttons. */
  shortcut?: string;
  onClick: () => void | Promise<void>;
}

/** What a top bar button's update() can change. */
interface TopbarButtonUpdate {
  label?: string;
  text?: string;
  title?: string;
  description?: string;
  icon?: string;
  tone?: 'neutral' | 'accent' | 'green';
  /** '' takes it off. */
  badge?: 'busy' | 'attention' | '';
}

/** A button you added to the top bar. */
interface TopbarButtonHandle {
  readonly id: string;
  /** The button on the page, to open your api.ui.popover under it. (PolyKit 4.4) */
  readonly element: HTMLElement;
  /** Hides (true) or shows (false) the button. You decide when it shows; PolyKit never does. */
  setHidden(on: boolean): void;
  isHidden(): boolean;
  update(next: TopbarButtonUpdate): void;
  remove(): void;
}

interface PopoverOptions {
  /** What it opens under: an element, or a box on screen ({ left, top, right, bottom }), like the "at" of an action on selected words. */
  anchor: HTMLElement | { left: number; top: number; right: number; bottom: number };
  /** What the panel is, for screen readers. */
  label: string;
  html?: string;
  onClose?: () => void;
}

interface SheetButton {
  label: string;
  /** What the sheet gives back when this button is pressed. A function runs first, may be async, and keeps the sheet open by returning undefined (a field is still empty). */
  value?: unknown | (() => unknown);
  primary?: boolean;
  danger?: boolean;
}
interface SheetOptions {
  title?: string;
  text?: string;
  /** Your own markup under the text. Give the elements you need an id or class of your own and read them in a button's value function. */
  html?: string;
  /** Left out, the sheet has one Close button. */
  buttons?: SheetButton[];
  wide?: boolean;
}

/** An account of any kind: a course site, a cloud drive, a club's website. */
interface AccountDef {
  id?: string;
  label?: string;
  description?: string;
  isConnected?: () => boolean;
  statusLabel?: () => string;
  openConnect?: () => void | Promise<unknown>;
  signOut?: () => void | Promise<void>;
  getUser?: () => { fullname?: string; displayName?: string; name?: string; username?: string; avatarUrl?: string; siteUrl?: string } | null;
  /** Whether this account brings the person's courses. Today then asks to connect it while no course account is, and its name is the one shown first. Left out, it is true when your addon calls api.coursework.registerProvider. (PolyKit 4.4) */
  courses?: boolean;
}

interface SurfaceActionDef {
  /** One of api.surfaces.list(). */
  surface: string;
  id: string;
  label?: string;
  title?: string;
  icon?: string;
  tone?: 'neutral' | 'primary' | 'accent';
  /** Lower comes first (default 100). A crowded place shows the first few and keeps the rest in a menu. */
  order?: number;
  when?: () => boolean;
  run: () => void | Promise<void>;
}

/** Kip's level now. */
interface KipProgress {
  level: number;
  rankTitle: string;
  /** All of Kip's XP. */
  xp: number;
  /** XP into this level, and the XP this level spans. */
  levelXp: number;
  nextLevelXp: number;
}

/** How Kip looks, as chosen in his wardrobe. */
interface KipAppearance {
  /** The colour of his glass: 'amber', 'mint', 'coral', 'ice', 'paper', ... */
  phosphorTheme: string;
  /** What he wears: { glasses: true, headphones: false, grad_cap: false, ... }. */
  accessories: { [id: string]: boolean };
  /** 'auto' or a window backdrop id. */
  windowScene: string;
  /** The colour of his shell: 'terracotta', 'seafoam', 'midnight', ... Since 4.3. */
  shell: string;
  /** Where he lives: 'studio', 'train', 'roof', 'sub' or 'orbit'. Since 4.3. */
  place: string;
  /** The tape in his player: 'lofi', 'synth', ... Since 4.3. */
  tape: string;
}

/** A reward on the Levels shelf of Kip's wardrobe. */
interface KipUnlockDef {
  id: string;
  /** 2 to 50. */
  level: number;
  name: string;
  description?: string;
}

/** A choice in Kip's wardrobe. */
interface KipChoiceDef {
  id: string;
  /** Which shelf it is on: 'wardrobe' is Wear, 'studio' is Room. Default 'studio'. */
  tab?: 'wardrobe' | 'studio';
  title: string;
  /** 2 to 12 options. Above Kip's level they show locked. line is what Kip says when it is picked. */
  options: { id: string; label: string; level?: number; line?: string }[];
  /** The option chosen now. */
  value: () => string;
  /** Saves a choice (keep it in api.storage). */
  choose: (optionId: string) => void;
}

/** A badge pill added to a course on Today's timetable. */
interface CourseBadge {
  label: string;
  tone?: 'ok' | 'warning' | 'critical' | 'submitted' | 'neutral' | 'upcoming';
  title?: string;
}

/** Sidebar account metadata from a connected addon. */
/** A figure in the Stat Cards row. */
interface StatDef {
  /** kebab-case, unique within your addon. */
  id: string;
  /** Up to 40 characters. */
  label: string;
  /** Runs on every Today redraw. Return a short string, or '' / null for a dash. */
  value: (ctx: { schedule: Schedule | null; stats: { [key: string]: unknown } }) => string | number | null | undefined;
}

/** A button under the next class on the Up Next card. */
interface UpNextActionDef {
  id: string;
  label: string;
  /** Tooltip. */
  title?: string;
  /** A view id to open. */
  view?: string;
  /** Or a function that gets a copy of the class shown. */
  run?: (nextClass: unknown) => void;
}

interface CalendarItem {
  title: string;
  /** A Date, an ISO time, or 'YYYY-MM-DD' for all day. */
  start: Date | string;
  end?: Date | string;
  allDay?: boolean;
  sub?: string;
  location?: string;
  /** https:// only. */
  url?: string;
  /** A view id: adds an Open button. */
  view?: string;
  /** One of your coursework provider's own items: Open calls its openItem({ providerId, kind, id }). PolyKit 4.2.0. */
  coursework?: { kind: 'assignments' | 'assessments' | string; id: string | number; providerId?: string };
  /** Already done or handed in: drawn struck through. PolyKit 4.2.0. */
  completed?: boolean;
}

interface CalendarLayerDef {
  id: string;
  label: string;
  /** '#rrggbb', 'var(--accent)', rgb()/hsl(). Anything else becomes var(--accent). */
  color?: string;
  items: (start: Date, end: Date) => CalendarItem[];
}

/** A task as PolyKit keeps it (todos.json). */
/** At a moment ('YYYY-MM-DDTHH:MM', local time), or some days before the due date. PolyKit 4.4.0. */
type TaskReminder = { at: string } | { daysBefore: number; time: string };

/** A note page, a web address, or a file. PolyKit 4.4.0. */
type TaskLink = { kind: 'page'; id: string; title: string } | { kind: 'web'; url: string; title: string } | { kind: 'attachment' | 'remote'; name: string; [key: string]: unknown };

interface Task {
  id: string;
  title: string;
  notes: string;
  /** 'YYYY-MM-DD' in the person's local time, or '' for no due date. */
  dueDate: string;
  /** 'HH:MM' (24-hour), or '' for none. */
  dueTime: string;
  /** Upper case course code, or ''. */
  courseCode: string;
  priority: 'low' | 'normal' | 'high';
  completed: boolean;
  isExam: boolean;
  /** Set when the task came from a Moodle assignment. */
  assignmentId: number | null;
  /** The day the person means to do it, 'YYYY-MM-DD'; the due date stays apart. This and the next four: PolyKit 4.4.0, absent when empty. */
  planDate?: string;
  reminders?: TaskReminder[];
  links?: TaskLink[];
  /** The assignment or quiz it stands for. PolyKit makes such a task by itself when the person adds something to one, and keeps its due date and status in step. */
  coursework?: { provider: string; kind: 'assignments' | 'assessments'; id: string; title: string; due: number; status: string; account?: string; asOf?: number };
  /** When it was finished (ISO). */
  completedAt?: string;
  /** The moment of the last reminder PolyKit gave for it, 'YYYY-MM-DDTHH:MM'. */
  reminded?: string;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}

interface TaskActionDef {
  id: string;
  label: string;
  title?: string;
  when?: (task: Task) => boolean;
  run: (task: Task) => void | Promise<void>;
}

interface HelpBlockList extends Array<unknown> {}

interface HelpPage {
  /** Unique: start it with your addon id. */
  id: string;
  title: string;
  /** Default 'addons'. Or start, day, study, notebooks, coursework, power, trust, developers. */
  group?: string;
  /** Place the page next to an existing page id, in that page's group. */
  after?: string;
  before?: string;
  kicker?: string;
  /** A Help icon name (see references/help-format.md). */
  icon?: string;
  summary?: string;
  guide?: string;
  keywords?: string[];
  hero?: { showcase: string; caption?: string };
  open?: { view: string; section?: string; label?: string };
  sections: Array<{ id: string; title: string; blocks: HelpBlockList[] }>;
  related?: string[];
}

interface SettingsRowOptions {
  /** 'own' is your page from api.settings.addPage (PolyKit 4.4). */
  section?: 'accounts' | 'addons' | 'calendar' | 'appearance' | 'general' | 'notifications' | 'study' | 'data' | 'about' | 'own';
  title: string;
  description?: string;
  html?: string;
  /** Beside a named card or row of PolyKit's (PolyKit 4.4; an earlier one ignores it). */
  before?: SettingsPlace;
  after?: SettingsPlace;
}

/** The cards and rows of Settings an addon can stand next to. */
type SettingsPlace = ${Object.keys(SETTINGS_PLACES).map((name) => `'${name}'`).join(' | ')};

interface ThemeDef {
  id: string;
  label: string;
  base: 'light' | 'dark';
  /** CSS variables only (names starting with --). Values cannot load anything (no url()). */
  vars: { [cssVar: string]: string };
  swatch?: { background: string; text: string };
}

interface QuestionRenderContext {
  stage: HTMLElement;
  /** The card. Your own fields are in card.data. */
  card: { id: string; type: string; prompt?: string; answerText?: string; explanation?: string; data: any; [key: string]: unknown };
  type: string;
  mode: 'practice' | 'exam' | 'review';
  isPractice: boolean;
  isExam: boolean;
  isReview: boolean;
  /** PolyKit's card header. Put it first in q.stage. */
  headerHtml: string;
  /**
   * Exam Mode: the answers so far, a Map keyed by card id (null outside Exam Mode). Save the person's answer with
   * q.examAnswers.set(q.card.id, value), then call q.updateExamProgress(). PolyKit later passes that value to
   * isAnswered(card, value) and grade(card, value). Read it back with q.examAnswers.get(q.card.id) to redraw.
   */
  examAnswers: Map<string, unknown> | null;
  updateExamProgress: (() => void) | null;
  /** Review (an exam's results): the value that was saved for this card. Draw it read-only. */
  userAns?: unknown;
  /**
   * Practice: PolyKit never calls grade here, so check the answer yourself. When the person checks an answer, call
   * helpers.recordSessionAccuracy(right) once, then helpers.revealPracticeCard(card, right ? 3 : 1) to show the rating
   * bar (3 suggests Good, 1 suggests Again). For "show answer" without checking, call revealPracticeCard(card, 3) only.
   * With several parts, pass { score } (0 to 1) as well: where a question is asked by api.study.mountQuestion, a partly
   * right answer then counts for its share (PolyKit 4.3.1 and later).
   */
  helpers: { recordSessionAccuracy?: (correct: boolean) => void; revealPracticeCard?: (card: any, suggestedRating: 1 | 3, detail?: { score?: number }) => void; [key: string]: unknown };
  [key: string]: unknown;
}

interface QuestionDeps {
  /** Escapes text for HTML. */
  esc: (s: unknown) => string;
  /** Loads card images inside an element. Call it after drawing if your HTML has PolyKit card images. */
  hydrateMedia: (el: HTMLElement) => void;
  /** PolyKit's short-answer match: trims, then exact match (case-insensitive unless caseSensitive). */
  checkTextMatch: (input: string, accepted: string[], caseSensitive?: boolean) => boolean;
  checkNumericInput: (input: string, expected: number, tolerance: number, unit?: string) => { ok: boolean; [key: string]: unknown };
  evaluateFormula: (formula: string, vars?: { [name: string]: number }) => number;
}

interface QuestionTypeDef {
  /** Lower-case letters, digits and dashes. The type id becomes "<addon id>:<name>". */
  name: string;
  label: string;
  /** Draw the question into q.stage for q.mode (practice, exam or review). Must return true. */
  render: (q: QuestionRenderContext, deps: QuestionDeps) => boolean;
  /** Exam Mode: whether the value saved in q.examAnswers counts as answered (for the progress count). */
  isAnswered?: (card: any, answer: unknown) => boolean;
  /** Exam Mode: grades the value saved in q.examAnswers. selfGrade is the person's own right/wrong mark, if any. Must be synchronous. */
  grade?: (card: any, answer: unknown, selfGrade?: unknown) => { kind: 'correct' | 'wrong' | 'ungraded'; userText?: string; correctText?: string };
  /**
   * What a printed deck shows for this card: the question's blocks and the answer key's. Without it the card prints
   * as a flashcard. Block kinds: { kind: 'note' | 'text', text }, { kind: 'lines', count }, { kind: 'options',
   * items: [{ mark, text }] }, { kind: 'rows', rows: [[cell]] }, { kind: 'bank', title, items }, { kind: 'code',
   * title, text }, { kind: 'drawing', svg } (shown as an image on white paper: put any <style> inside the SVG) and
   * { kind: 'picture', src: 'data:image/…', zones?: [{ x, y, w?, h?, label }] } (in percent; a zone with w
   * and h is a box that hides that part of the picture).
   */
  print?: (card: any) => { blocks: Array<{ kind: string; [key: string]: unknown }>; answer?: Array<{ kind: string; [key: string]: unknown }> };
  editor?: {
    render: (host: HTMLElement, deps: { [key: string]: unknown }) => void;
    populate: (card: any) => void;
    /** Return the card with your data in card.data (up to 512 KB as JSON), or { error } to keep the editor open. */
    collect: (card: any) => any | { error: string };
  };
  /** true keeps PolyKit's plain Answer box (card.answerText) in the card editor above your editor fields. */
  answerBox?: boolean;
}

/** A Study Hub deck, as api.study.decks() / opts.study.decks() give it. */
interface DeckSummary {
  id: string;
  title: string;
  /** Upper case course code, or 'GENERAL'. */
  courseCode: string;
  description: string;
  tags: string[];
  priority: 'exam' | 'studying' | 'maintaining' | 'paused';
  cardCount: number;
  dueCount: number;
  newCount: number;
  learningCount: number;
  masteredCount: number;
  /** Number of cards per type, e.g. { flashcard: 12, "my-addon:typed": 3 }. */
  typeCounts: { [type: string]: number };
  createdAt: string;
  updatedAt: string;
}

/** One deck with its cards, as api.study.deck(id) / opts.study.deck(id) give it (scheduling data left out). */
interface Deck {
  id: string;
  title: string;
  courseCode: string;
  description: string;
  tags: string[];
  priority: DeckSummary['priority'];
  cards: Array<{ id: string; type: string; prompt: string; answerText: string; explanation: string; acceptedAnswers?: string[]; options?: string[]; correctIndices?: number[]; data?: any; [key: string]: unknown }>;
}

interface StudyQueueOptions {
  /** Only these decks. Leave it out for every deck that is not paused. */
  deckIds?: string[];
  /** Only these question types, like ['mcq', 'shortanswer']. */
  types?: string[];
  /** false: every card of the decks, due or not (default true). */
  due?: boolean;
  /** 1 to 500 cards (default 100). */
  limit?: number;
}

/** What to ask now, as api.study.queue() gives it: which cards, never when they are scheduled. */
interface StudyQueue {
  cards: Array<{ deckId: string; deckTitle: string; courseCode: string; cardId: string; type: string; status: 'new' | 'learning' | 'due' | 'scheduled'; marking: 'auto' | 'self' | 'addon' }>;
  /** Cards the queue has, before limit. */
  available: number;
  /** Cards that match deckIds and types, due or not. */
  total: number;
  due: number;
  new: number;
  /** What the person's daily limits still allow today. */
  left: { new: number; reviews: number };
}

interface QuestionResult {
  type: string;
  /** Who marked it: PolyKit ('auto') or the person ('self'). Treat self-marked answers as what they are: the person's word. */
  marking: 'auto' | 'self';
  /** false when the person only had the answer shown. */
  answered: boolean;
  /** 0 to 1. null in onAnswer while only the person can say. */
  score: number | null;
  /** true only when all of it is right. */
  correct: boolean | null;
  /** The parts behind the score: blanks, rows, zones, steps, or right and wrong picks. null when there are none. */
  parts: { right: number; wrong: number; total: number } | null;
  /** '' when right. typo: one letter off, and the person said so. scale: right digits, wrong power of ten (often a unit slip). order: right steps, wrong order. */
  tag: '' | 'skipped' | 'missed' | 'partly' | 'typo' | 'scale' | 'order';
}

interface QuestionPanel {
  readonly element: HTMLElement;
  /** The result so far, or null before the answer is shown. */
  result(): QuestionResult | null;
  /** Puts the keyboard in the question: its first field, or the panel. */
  focus(): void;
  /** Removes the panel. A card that was not rated is not reviewed. */
  close(): void;
}

interface SpotlightResult { label: string; sub?: string; badge?: string; searchText?: string; action: () => void }

interface BrandOptions {
  name?: string;
  sub?: string;
  footer?: string;
  title?: string;
}

interface StatusChip {
  id: string;
  label: string | ((online: boolean) => string);
  isOnline: () => boolean;
  title?: string;
  onClick?: () => void;
}

interface StudyCard { type: string; prompt: string; answerText?: string; data?: Json; [key: string]: unknown }

/** What an addon action is told it was chosen for. */
interface ActionContext { kind: 'page' | 'notebook' | 'deck' | 'card' | 'task' | 'selection'; ids: string[]; text?: string; at?: { left: number; top: number; right: number; bottom: number } }

/** One block on paper: { kind: 'text' | 'note', text } | { kind: 'lines', count } | { kind: 'options', items } | { kind: 'rows', rows } | { kind: 'bank', title, items } | { kind: 'code', title, text } | { kind: 'drawing', svg } | { kind: 'picture', src, zones }. */
interface PrintBlock { kind: string; [key: string]: unknown }
${CONTENT_TYPES}`;

const ENTRY = {
  main: {
    title: 'Main module (Node.js, main process)',
    file: 'The file named by "main" in addon.json',
    root: 'api',
    entry: "exports.activate = async (api) => { ... };  exports.deactivate = async () => { ... }; // optional",
    notes: [
      'CommonJS. Loaded once at start-up, in alphabetical order of addon id, before any window opens. activate(api) is awaited, so start slow work without awaiting it.',
      'If activate throws or takes longer than 8 seconds, the addon is marked "Could not start", what it registered is undone, its app scripts are not loaded, and any api call its code still makes throws.',
      'You may require Node built-ins, Electron (through api.electron), and other files in your addon. npm packages work only if you pack them (see SKILL.md, "Dependencies").',
    ],
    guide: 'guide/addon-main-api.md',
  },
  app: {
    title: 'App scripts (the PolyKit window)',
    file: 'Every file in renderer.scripts',
    root: 'api',
    entry: "PolyKitAddons.register('<your addon id>', async (api) => { ... });",
    notes: [
      'Scripts load in manifest order as classic <script> tags (no import/require). Exactly one call to PolyKitAddons.register with your exact manifest id; init gets 8 seconds.',
      'init runs after the core features start and before the Today board is first drawn.',
      'Content security policy: inline <script> and on*="..." attributes in your HTML never run. Attach listeners in code. The window cannot fetch the internet: call your main module with api.invoke.',
      'Prefix every element id and CSS class with your addon id.',
      'The api object is frozen: you cannot add properties to it.',
    ],
    guide: 'guide/addon-app-api.md',
  },
  window: {
    title: 'Window scripts (desktop Kip "kipPet" and Kip panel "kipPanel")',
    file: 'windows.kipPet.scripts / windows.kipPanel.scripts',
    root: 'api',
    entry: "PolyKitAddonWindow.register('<your addon id>', (api) => { ... });",
    notes: ['Only for changing Kip in his own windows. Most addons need nothing here.'],
    guide: 'guide/addon-windows.md',
  },
  mcp: {
    title: 'MCP module (AI tools, PolyKit MCP server)',
    file: 'The file named by "mcp" in addon.json',
    root: 'opts',
    entry: 'exports.register = ({ server, z, addon, data, html, tasks, study, sharedData, registerTool, describeActions, annotations }) => { ... };',
    notes: [
      'Runs inside PolyKit\'s MCP server, which may be a separate process started by an AI app. It shares no variables with your main module: share data by saving it from your main module (api.sharedData.update or api.data) and reading it here (opts.sharedData.read() or opts.data.readJson).',
      'Name every tool with your addon id as a prefix (use _ instead of -). A register() that throws is skipped; the rest of the server keeps working.',
    ],
    guide: 'guide/addon-mcp.md',
  },
};

const M = (path, ts, summary, more = {}) => ({ path, ts, summary, stability: 'stable', since: '3.1.0', ...more });

const MAIN = [
  M('api.id', 'readonly id: string;', 'Your addon id (manifest.id).'),
  M('api.manifest', 'readonly manifest: Manifest;', 'A copy of your checked addon.json.'),
  M('api.dir', 'readonly dir: string;', 'The folder your addon runs from.', { details: 'Read-only: it is replaced on every update. When the addon is linked for development, it is your source folder.' }),
  M('api.dataDir', 'readonly dataDir: string;', 'A folder for your own files, kept across updates: <PolyKit data>/addon-data/<id>.', { details: 'It is NOT created for you: fs.mkdirSync(api.dataDir, { recursive: true }) before writing.' }),
  M('api.appVersion', 'readonly appVersion: string;', 'The running PolyKit version, like "3.0.0".'),
  M('api.log.info', 'info(...args: unknown[]): void;', "Writes to PolyKit's log file, tagged with your id."),
  M('api.log.warn', 'warn(...args: unknown[]): void;', "Writes a warning to PolyKit's log file."),
  M('api.log.error', 'error(...args: unknown[]): void;', "Writes an error to PolyKit's log file."),
  M('api.ipc.handle', 'handle(name: string, fn: (...args: any[]) => unknown | Promise<unknown>): void;', 'Makes fn callable from your app and window scripts as api.invoke(name, ...args).', {
    details: 'name matches /^[a-zA-Z][a-zA-Z0-9:._-]{0,63}$/ (use "area:verb", like "files:list"). Registering the same name again replaces the handler. Arguments and the return value cross processes: plain JSON only. If fn throws, api.invoke resolves { success: false, message } instead of rejecting. Return { success, message?, ... } objects so callers need one check.',
    throws: 'ipc.handle(<name>): bad name or handler',
  }),
  M('api.emit', 'emit(name: string, payload?: Json): void;', 'Sends an event to your scripts in every open PolyKit window; they receive it with api.on(name, fn).', { details: 'Fire-and-forget. Windows that are closed miss it.' }),
  M('api.settings.get', 'get(): { [key: string]: Json };', "Your plain JSON settings (PolyKit's config.json, under your id). {} at first."),
  M('api.settings.set', 'set(value: { [key: string]: Json }): { [key: string]: Json };', 'Replaces ALL your settings and returns them.', { details: 'Merge yourself: api.settings.set({ ...api.settings.get(), key: value }). Throws if serialized settings exceed 256 KB (use api.data.writeJson for larger files). Never store passwords or tokens here: use api.secrets.' }),
  M('api.data.readJson', 'readJson<T = Json>(file: string, fallback?: T): T;', 'Reads a JSON file inside api.dataDir, returning fallback when missing or unreadable.', { details: 'Relative paths only; paths escaping api.dataDir are rejected.' }),
  M('api.data.writeJson', 'writeJson(file: string, value: Json): boolean;', 'Atomically writes JSON to a file inside api.dataDir (temp + fsync + retry rename, mode 0o600).', { details: 'Creates parent folders inside api.dataDir automatically. Relative paths only.' }),
  M('api.data.onArrive', "onArrive(fn: (what: { files: string[]; settings: string[]; storage: string[] }) => void | false | (() => void | Promise<void>) | Promise<void | false | (() => void | Promise<void>)>): () => void;", 'Runs fn before saved data from another computer takes the place of yours while your addon runs.', { since: '4.4.0', details: 'Return false when now is a bad moment (a game is being played): it is tried again later. Return a function to read the new data once it is in place. Without onArrive nothing is lost: PolyKit stops your addon for a moment, or waits until the window next loads.', throws: 'data.onArrive needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.data.newest', 'newest(options?: { within?: number }): Promise<boolean>;', "Asks for the newest saved data from the person's other computers, before you read yours. True when it was in time.", { since: '4.4.0', details: 'within: how many milliseconds to wait at most (2000). Without internet, or with nothing that syncs, it goes on with what is here. What comes later goes to onArrive.', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.data.deleteFile', 'deleteFile(file: string): boolean;', 'Deletes a file inside api.dataDir if it exists.'),
  M('api.cache.dir', 'readonly dir: string;', 'A folder for what you can fetch or work out again: <PolyKit data>/addon-cache/<id>.', { since: '4.4.0', details: 'It stays on this computer: no backup and no other computer gets it. Removing the addon deletes it. It is not created for you.', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.cache.readJson', 'readJson<T = Json>(file: string, fallback?: T): T;', 'Reads a JSON file inside api.cache.dir, returning fallback when missing or unreadable.', { since: '4.4.0', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.cache.writeJson', 'writeJson(file: string, value: Json): boolean;', 'Atomically writes JSON to a file inside api.cache.dir.', { since: '4.4.0', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.cache.deleteFile', 'deleteFile(file: string): boolean;', 'Deletes a file inside api.cache.dir if it exists.', { since: '4.4.0', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.html.parse', 'parse(html: string): any;', "Parses an HTML string with PolyKit's bundled cheerio and returns a $ selector function.", { details: 'Use this instead of bundling cheerio or probing internal paths.' }),
  M('api.onSignOut', 'onSignOut(fn: () => void | Promise<void>): void;', 'Runs fn when the person chooses Clear All Credentials, after your secrets are wiped.', { details: 'Clear the rest of a sign-in there: user names in settings, cookie sessions (session.fromPartition(...).clearStorageData()), cached account data.', throws: 'onSignOut needs a function' }),
  M('api.updates.status', 'status(): UpdateStatus | null;', "PolyKit's update checker state (read-only)."),
  M('api.updates.check', 'check(): Promise<UpdateStatus | null>;', 'Looks for a new PolyKit version now.'),
  M('api.updates.onStatus', 'onStatus(fn: (status: UpdateStatus) => void): () => void;', 'Calls fn on every update state change. Returns a function that stops it.', { throws: 'onStatus needs a function' }),
  M('api.secrets.get', 'get(key: string): string;', "A secret you saved, decrypted, or '' when there is none."),
  M('api.secrets.set', "set(key: string, value: string | null): void;", 'Saves a secret, encrypted with the OS keychain when available. An empty value deletes it.'),
  M('api.secrets.clear', 'clear(): void;', 'Deletes all your secrets.'),
  M('api.study.typeId', 'typeId(name: string): string;', 'The full id of one of your question types: "<addon id>:<name>".', { throws: 'A question type name must be lower-case letters, digits and dashes' }),
  M('api.study.decks', 'decks(): DeckSummary[];', "Summaries of the person's Study Hub decks, read fresh from PolyKit's decks file. Read-only.", { details: 'Change decks and cards from the Study Hub, not from addons. App scripts can ask for these through your own main handler (api.invoke).' }),
  M('api.study.deck', 'deck(deckId: string): Deck | null;', 'One deck with its cards (without scheduling data), or null.'),
  M('api.sharedData.read', 'read(): { schedule?: Schedule; [section: string]: unknown } | null;', 'A copy of the shared data snapshot (shared_data.json).', { details: 'Changing the copy changes nothing in PolyKit: save with api.sharedData.update.' }),
  M('api.sharedData.update', 'update(section: string, data: Json): boolean;', 'Saves one namespaced section (or "schedule"). Returns true on success.', {
    details: "'schedule' is the shared timetable: it is saved in the Schedule shape (other fields are dropped, so keep extra data in your own section), takes the place of a timetable the person typed (PolyKit keeps that one aside and brings it back when you clear yours or the addon is removed), and returns false when another addon owns it. Every other section must be prefixed with '<addon id>:' (for example '<addon id>:attendance'). Passing null or undefined delegates to clear(). The whole file is limited to 8 MB. PolyKit records <section>Source = your id.",
    throws: 'sharedData section "<section>" must be "schedule" or start with "<addon id>:"',
    guide: 'guide/addon-main-api.md#shared-data',
  }),
  M('api.sharedData.clear', 'clear(section: string): boolean;', 'Removes your own namespaced section (or "schedule" only when your addon owns it, which brings back a timetable the person typed).', {
    throws: 'sharedData section "<section>" must be "schedule" or start with "<addon id>:" | Cannot clear "schedule": it belongs to "<owner>", not "<addon id>".',
  }),
  M('api.notify', "notify(title: string, body?: string, opts?: { category?: string; once?: string }): boolean;", 'Shows a desktop notification. Returns false when it was not shown.', {
    more: 'notify(title: string, body?: string, opts?: { category?: string; once?: string; onClick?: () => void }): boolean;',
    details: 'category: an id from addon.json `notifications`. The alert then follows its switch in Settings → Notifications and PolyKit\'s own "Desktop alerts" switch (false when either is off). once: a key you choose, like "low-balance:2026-12"; PolyKit shows each key only once, even after a restart, so a background check can run often without repeating itself. onClick (PolyKit 4.4) runs in your main module when the person clicks the alert, after PolyKit came to the front: tell your app script where to go with api.emit.',
    throws: '"<category>" is not in this addon\'s manifest notifications',
    guide: 'guide/addon-places.md#notifications',
  }),
  M('api.menu.add', "add(item: { label: string; view?: string; url?: string; where?: 'tray' | 'view' | 'both'; after?: string }): () => void;", 'Adds an item to the menu bar menu (tray), the View menu (view) or both. Returns a function that removes it.', {
    details: 'Needs a label and either a view id or an https:// url. after: a built-in page id (calendar, study, ...) for the View menu position. Label is cut at 60 characters.',
    throws: 'menu.add needs a label and a view id or an https:// link',
  }),
  M('api.electron', 'readonly electron: { app: any; BrowserWindow: any; session: any; shell: any; Notification: any; dialog: any; [key: string]: any };', "Electron's app, BrowserWindow, session, shell, Notification and dialog.", { details: 'For sign-in windows (use session.fromPartition("<your id>-...") and sandbox: true), file pickers and opening links. Do not require("electron") yourself.' }),
  M('api.backup.create', "create(name?: string): Promise<{ file: string; bytes: number }>;", "Writes a copy of the person's content (notes, decks, review history, tasks; no settings or sign-ins) into your data folder.", { details: 'The file is an ordinary .pkbackup. name is relative to api.dataDir (backup.pkbackup when left out). PolyKit also keeps its own copy before your first change of each day.' }),
  M('api.backup.stage', 'stage(name: string): Promise<{ staged: boolean }>;', 'Offers a backup from your data folder to the person, who sees what it holds and chooses whether to restore it.', { details: 'Only content is restored, whatever the file holds. Encrypted files cannot be offered. Restoring restarts PolyKit, and change cursors expire.' }),
  M('api.backup.saveAll', 'saveAll(): Promise<{ id: string }>;', 'Keeps a copy of everything but the addons themselves, for before your addon replaces much at once.', { since: '4.4.0', details: "Notes, decks, tasks, Today, the timetable, settings and what addons saved; no sign-ins. It stays in PolyKit's data folder, the newest 3 of your addon." }),
  M('api.backup.restoreAll', 'restoreAll(id: string): Promise<{ staged: boolean }>;', 'Offers a copy made with saveAll to the person, who chooses whether everything goes back to it.', { since: '4.4.0', details: 'Restoring restarts PolyKit, and change cursors expire. Sign-ins on this computer stay.', throws: 'That backup is gone | A restore is already waiting in PolyKit' }),
  M('api.tasks.list', 'list(): Task[];', "Copies of the person's tasks, read from PolyKit's tasks file. Read-only: change tasks from app scripts.", { details: 'dueDate is YYYY-MM-DD (local) or empty; dueTime is HH:MM or empty. A task added in the app shows up here once PolyKit has saved it (right away).' }),
  M('api.store.getUserDataDir', 'getUserDataDir(): string;', "PolyKit's data folder."),
  M('api.store.legacyConfig', 'legacyConfig(key: string): any;', 'A copy of a top-level config.json key PolyKit itself does not use, or null.', {
    details: 'For moving settings that an older build, a fork or another tool kept in config.json into your own api.settings / api.secrets. Read-only and best-effort: PolyKit drops keys it does not know the next time it saves its own settings, so read them in activate() and treat null as "nothing to move".',
    throws: '"<key>" is not a legacy config key',
  }),
  M('api.store.clearLegacyConfig', 'clearLegacyConfig(keys: string[]): string[];', "Removes the named top-level keys from config.json through PolyKit's own store. Returns the keys it removed.", {
    details: 'Name only the keys you moved, so another tool\'s keys stay. Call it once you have moved what you need, so a leftover plain-text password does not stay on disk. The write is locked, atomic and owner-only: never write config.json yourself.',
    throws: '"<key>" is not a legacy config key',
  }),
];

const APP = [
  M('api.id', 'readonly id: string;', 'Your addon id.'),
  M('api.name', 'readonly name: string;', 'Your addon name.'),
  M('api.version', 'readonly version: string;', 'Your addon version.'),
  M('api.toast', 'toast(text: string): void;', 'Shows a short message at the bottom of the window.'),
  M('api.ui.confirm', 'confirm(opts: ConfirmOptions): Promise<boolean>;', "Opens PolyKit's themed confirmation sheet and resolves true if confirmed, false if cancelled."),
  M('api.storage.get', 'get<T = Json>(key: string, fallback?: T): T;', 'A value you saved with api.storage.set, or fallback (null) when there is none.', {
    details: "api.storage is your addon's own small JSON storage in PolyKit's windows. The app window and your Kip window scripts see the same values. Removing the addon wipes it at the next start, so keep a page's lists and choices here, not in localStorage under a key you made up. Synchronous. Keys are 1 to 100 characters.",
    guide: 'guide/addon-app-api.md#storage',
  }),
  M('api.storage.set', 'set(key: string, value: Json): boolean;', 'Saves a JSON value under key; null or undefined removes it. Returns true when saved.', {
    details: 'One value can be 512 KB of JSON and all your values 2 MB together. Bigger data belongs in a file in your main module (api.data.writeJson), which is also wiped on removal.',
    throws: 'api.storage keys are 1 to 100 characters | api.storage.set("<key>"): the value must be JSON | api.storage.set("<key>"): the value is <n> characters of JSON; one value can be 524288 | api.storage.set("<key>"): your addon\'s storage would pass 2097152 characters',
  }),
  M('api.storage.remove', 'remove(key: string): boolean;', 'Removes key. Returns true when it was there.'),
  M('api.storage.keys', 'keys(): string[];', 'Your saved keys, sorted.'),
  M('api.storage.clear', 'clear(): void;', 'Removes all your keys.'),
  M('api.storage.onArrive', 'onArrive(fn: (keys: string[]) => void): () => void;', 'Runs fn after values from another computer took the place of yours. With it they need not wait for the window to load again.', { since: '4.4.0', details: 'Read them with get, and read a value again before you change it.', throws: 'storage.onArrive needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  M('api.invoke', 'invoke(name: string, ...args: Json[]): Promise<any>;', 'Calls the handler your main module registered with api.ipc.handle(name, fn).', { details: "Resolves with the handler's return value. If the handler throws, or there is no handler with that name, it resolves { success: false, message } (it does not reject)." }),
  M('api.on', 'on(name: string, fn: (payload: any) => void): () => void;', 'Listens for api.emit(name, payload) from your main module. Returns a function that stops listening.'),
  M('api.views.add', 'add(def: ViewDef): HTMLElement;', 'Adds a page with a button in the sidebar, after PolyKit\'s own pages. People can move or remove it in Today\'s Customize mode. Returns its <section> element.', {
    details: 'Pass onShow, onHide, and lazyLoad directly in def to hook page lifecycle without reaching into internal view registries.',
    throws: 'View id must be lower-case letters, digits and dashes | A view called "<id>" already exists (you added it twice)',
    guide: 'guide/addon-app-api.md#views',
  }),
  M('api.views.show', 'show(viewId: string): void;', "Opens any page: yours or PolyKit's (dashboard, tasks, calendar, study, ide, settings, help)."),
  M('api.shortcuts.on', 'on(name: string, fn: () => void): () => void;', 'Runs fn when the keys of one of YOUR manifest shortcuts are pressed.', {
    details: 'The shortcut must be listed in addon.json "shortcuts" (name). A shortcut with "view" opens that view by itself; on() is for shortcuts without a view.',
    throws: '"<name>" is not in this addon\'s manifest shortcuts',
    guide: 'guide/addon-fit.md#shortcuts',
  }),
  M('api.shortcuts.keys', 'keys(name: string): string;', "The keys as stored ('Mod+Shift+K'), or '' when unbound."),
  M('api.shortcuts.label', 'label(name: string): string;', "The keys as this person reads them ('Ctrl+Shift+K' or '⇧⌘K'), or 'Not set'."),
  M('api.shortcuts.onChange', 'onChange(fn: () => void): () => void;', 'Runs fn when any shortcut keys change.'),
  M('api.calendar.addLayer', 'addLayer(def: CalendarLayerDef): () => void;', 'Adds a layer with its own on/off pill to the Calendar. items(start, end) runs on every draw. Returns a function that removes it.', { throws: 'calendar.addLayer needs items(start, end)', guide: 'guide/addon-places.md#calendar' }),
  M('api.calendar.refresh', 'refresh(): void;', 'Draws the Calendar again (after your data changed).'),
  M('api.tasks.addAction', 'addAction(def: TaskActionDef): () => void;', 'Adds an entry to the menu of each task. run(task) gets a copy. Returns a function that removes it.', { throws: 'tasks.addAction needs run(task)', guide: 'guide/addon-places.md#tasks' }),
  M('api.tasks.list', 'list(): Task[];', 'Copies of all tasks.'),
  M('api.tasks.open', "open(ref: string | { kind: 'assignments' | 'assessments'; id: string | number; provider?: string }): boolean;", 'Shows a task beside the page the person is on: by its id, or the one that stands for an assignment or quiz of yours. There the person plans a day, sets reminders, adds a checklist, notes and links. False when there is none.', {
    since: '4.4.0',
    details: 'Coursework from your provider is in Tasks and the Calendar by itself, so do not copy it there. provider is only needed when your addon registered more than one.',
    throws: 'tasks.open needs a task id or { kind, id }',
    guide: 'guide/addon-places.md#tasks',
  }),
  M('api.overlays.add', 'add(html: string): HTMLElement;', 'Adds markup (sheets, drawers, menus) at the end of the page. Returns its container.'),
  M('api.stage.open', 'open(def: StageDef): StageHandle;', 'Opens a stage: one layer over the whole window, over a dimmed page or filling the screen. For a game, a focus mode or a slideshow.', {
    details: "Only one stage is open at a time: opening another closes the first (onClose('replaced')). While it is open PolyKit's keyboard shortcuts wait, so your keys never open a page underneath; a system-wide PolyKit shortcut closes it. Escape and a click beside it close it unless onDismiss returns false. fullScreen: true (or setFullScreen(true)) fills the screen and puts the window in full screen; the stage takes the window out again when it closes. Keep focus inside your markup and give every control a label. Disabling or removing the addon closes it, and so does closing PolyKit's window, though PolyKit stays in the tray (onClose('window')): stop your sounds and save there.",
    throws: 'This PolyKit has no stage | stage.open needs a label (what the stage is, for screen readers)',
    guide: 'guide/addon-places.md#stage',
  }),
  M('api.stage.isOpen', 'isOpen(): boolean;', 'True while any stage is open (yours or another addon\'s).'),
  M('api.pomodoro.state', 'state(): PomodoroState;', 'A copy of the Pomodoro timer: phase, running, paused, time left, round, sessions today, and whether this break follows a finished focus session.'),
  M('api.pomodoro.onChange', 'onChange(fn: (state: PomodoroState, previous: PomodoroState) => void): () => void;', 'Runs fn when the timer starts, pauses, stops or changes phase (not every second). Returns a function that stops listening.', {
    details: "A break ended when previous.phase is a break and state.phase is 'focus'. A focus session was finished (not skipped) when state.focusCompleted turns true.",
    throws: 'pomodoro.onChange needs a function',
    guide: 'guide/addon-places.md#pomodoro',
  }),
  M('api.pomodoro.addAction', 'addAction(def: PomodoroActionDef): string;', "Adds a button to the Pomodoro sheet and Today's Pomodoro card (a game, a stretch, a breathing exercise). Returns its key \"<addon id>:<id>\".", {
    details: "It shows while when(state) returns true; without when, in every break. when gets the same copy as pomodoro.state(), so { phase, focusCompleted } tell whether a finished focus session started this break. Every addon's actions are listed, in the order addons load. run() is called after the Pomodoro sheet closes. For a button in the top bar, use api.topbar.addButton and show it from pomodoro.onChange.",
    throws: 'pomodoro.addAction needs run() | pomodoro.addAction needs a label | pomodoro.addAction: when must be a function | pomodoro.addAction: icon must be svg markup (up to 4000 characters) | Pomodoro action id must be lower-case letters, digits and dashes | Pomodoro already has an action called "<key>"',
    guide: 'guide/addon-places.md#pomodoro',
  }),
  M('api.topbar.addButton', 'addButton(def: TopbarButtonDef): TopbarButtonHandle;', 'Adds your own button to the top bar, beside Search, Pomodoro and Sync. It looks and hovers like the built-in buttons.', {
    details: "after places it right after a built-in control ('search', 'pomodoro' or 'sync', the default); several buttons after the same control keep the order they were added in. You decide when it shows: start it hidden and call setHidden(false) when it applies (for example from pomodoro.onChange during a break). In a narrow window it drops its text and keeps its icon, and it goes before the built-in controls do. Disabling or removing the addon removes it.",
    throws: 'topbar.addButton needs onClick() | topbar.addButton needs a label (what the button does, for its hover card and screen readers) | Topbar button id must be lower-case letters, digits and dashes | topbar.addButton: after must be one of search, pomodoro, sync | topbar.addButton: tone must be one of neutral, accent, green | topbar.addButton: badge must be one of busy, attention | topbar.addButton: icon must be svg markup (up to 4000 characters) | topbar.addButton: "<name>" is not one of this addon\'s shortcuts in addon.json | The top bar already has a button called "<key>"',
    guide: 'guide/addon-places.md#topbar',
  }),
  M('api.widgets.register', 'register(spec: WidgetSpec, opts?: { autoAdd?: boolean | { x: number; y: number; shareWith?: string }; formerIds?: string[] }): unknown;', 'Adds a Today card.', {
    details: 'autoAdd: true places it in the first free spot the first time the addon runs; { x, y } asks for a spot (12 columns, rows of 40 px). shareWith: the id of a card whose space to share; your card takes the top of that card\'s space, wherever the person moved it, or the first free spot when there is no room to share. A card is always drawn at its saved size, also with nothing to show. After that the person decides where it lives. spec.category and spec.preview choose the shelf group and the little picture on its shelf tile. formerIds: up to 5 ids this card had in earlier versions of your addon; a card saved on Today under one of them moves to the new id and keeps its place and size.',
    throws: 'registerWidget: id must be kebab-case | "<id>" already registered | title required | invalid size',
    guide: 'guide/addon-app-api.md#widgets',
  }),
  M('api.widgets.addStat', 'addStat(def: StatDef): () => void;', "Adds a figure to the Stat Cards row on Today, after PolyKit's own. Returns a function that removes it.", {
    details: 'value(ctx) runs on every Today redraw with copies of { schedule, stats }; return a short string (cut at 24 characters) or empty for a dash. Stat Cards is not on Today by default: people add it from the shelf.',
    throws: 'widgets.addStat needs value(ctx) | widgets.addStat needs a label | Today already has a stat card called "<key>"',
    guide: 'guide/addon-places.md#today',
  }),
  M('api.widgets.addUpNextAction', 'addUpNextAction(def: UpNextActionDef): () => void;', 'Adds a button under the next class on the Up Next card. Returns a function that removes it.', {
    details: 'Give view (a view id to open) or run(nextClass), which gets a copy of the class shown. Buttons only show while a class is next.',
    throws: 'widgets.addUpNextAction needs view or run(nextClass) | Up Next already has a button called "<key>"',
    guide: 'guide/addon-places.md#today',
  }),
  M('api.widgets.registerScope', 'registerScope(def: WidgetScopeDef): string;', 'Exposes a read-only data scope ("<addon id>:<name>") to AI-built Today widgets.', {
    details: 'Personal by default (requires user consent before combining with external domains). Returns the full scope name.',
    throws: 'widgets.registerScope needs read() | AI widgets already have a scope called "<name>"',
  }),
  M('api.help.addPages', 'addPages(pages: HelpPage[]): void;', 'Adds Help pages in the same format as PolyKit\'s own.', { details: 'Format: references/help-format.md. Page ids must be unique: prefix them with your addon id.', guide: 'guide/addon-fit.md#help' }),
  M('api.help.addSections', 'addSections(pageId: string, sections: HelpPage["sections"], opts?: { after?: string }): void;', 'Adds sections to an existing Help page (yours or PolyKit\'s).'),
  M('api.help.addShowMe', 'addShowMe(name: string, target: { view?: string | null; section?: string | null; selector: string; label?: string }): string;', 'Adds a "Show me" target. Returns its full id "<addon id>:<name>" for [\'showme\', id, label] blocks.'),
  M('api.help.registerShowcase', 'registerShowcase(name: string, factory: (host: HTMLElement, ctx: any) => any): string;', 'Registers an animated Help showcase demo for [\'showcase\', id] blocks. Returns its full id "<addon id>:<name>".', {
    throws: 'help.registerShowcase needs a factory function',
  }),
  M('api.help.open', 'open(pageId: string, sectionId?: string | null): void;', 'Opens the in-app Help view directly to a documentation page (and optional section).', {
    since: '4.0.0',
    throws: 'help.open needs a pageId',
  }),
  M('api.updates.status', 'status(): Promise<UpdateStatus | null>;', "PolyKit's update checker state."),
  M('api.updates.check', 'check(): Promise<UpdateStatus | null>;', 'Looks for a new PolyKit version now.'),
  M('api.updates.onStatus', 'onStatus(fn: (status: UpdateStatus) => void): () => void;', 'Calls fn on every update state change. Returns an unsubscribe function.'),
  M('api.settings.addRow', 'addRow(opts: SettingsRowOptions): HTMLElement;', "Adds a row inside one of PolyKit's own Settings sections, laid out like its neighbours. Returns the row.", {
    details: "section: accounts, addons (default), calendar, appearance, general, notifications, study, data or about. before or after puts it beside a named card or row (since 4.4.0, see the guide) instead of at the end; it is a wish: with an unknown name it goes to the end of the section and the console says so. Addons at one spot stand in the order of their ids. A checkbox toggle: <input type=\"checkbox\" class=\"toggle-switch\" id=\"<id>-x\" aria-label=\"...\" />.",
    throws: 'Settings has no section "<name>". Use one of: ...',
    guide: 'guide/addon-fit.md#settings',
  }),
  M('api.settings.addSection', "addSection(opts: { title: string; html: string; section?: SettingsRowOptions['section']; position?: 'start' | 'end'; before?: SettingsPlace; after?: SettingsPlace }): HTMLElement;", 'Adds a card to Settings > Addons (or another section, at start or end, or beside one of its cards). Returns the card.', { details: 'before and after work as in api.settings.addRow; beside a row means beside the group the row is in. Give section too when your addon also runs on PolyKit before 4.4, which only knows that.', guide: 'guide/addon-fit.md#settings' }),
  M('api.settings.addPage', 'addPage(opts?: { title?: string; html?: string }): HTMLElement;', 'Gives your addon an entry of its own in the list of Settings and returns its page.', { since: '4.4.0', details: "For an addon with more to set than one card holds; most need only addRow or addSection. One page each. title is your addon's name when left out. The pages of all addons stand in one group under PolyKit's sections, sorted by title. Fill it with html, or with addRow and addSection and section: 'own'. Search finds what is on it, api.settings.reveal(page) opens it, and it goes when the addon goes.", throws: 'This addon has its page in Settings already', guide: 'guide/addon-fit.md#settings' }),
  M('api.settings.reveal', 'reveal(element: HTMLElement): void;', 'Opens Settings at a card or row you added: switches to its section, opens collapsed blocks around it and scrolls there.'),
  M('api.settings.onShow', 'onShow(fn: () => void | Promise<void>): void;', 'Runs fn whenever Settings opens or refreshes.', { throws: 'settings.onShow needs a function' }),
  M('api.themes.register', 'register(def: ThemeDef): string;', 'Adds a theme card to Settings > Appearance. Returns the theme id "<addon id>:<id>".', { details: "ThemeDef: id (unique in your addon), label (the card's name), base ('light' or 'dark'), vars (CSS variables only, names starting with --, no url()) and an optional swatch { background, text } for the card. A theme sits on one base mode, so register two themes for a light and a dark version; vars layer over that base theme's own values, so set only the ones you change. Picking Light, Dark or System in Settings switches the addon theme off. Reaches every PolyKit window.", guide: 'guide/addon-fit.md#settings' }),
  M('api.themes.use', 'use(themeId: string | null): void;', "Switches to a theme; null goes back to PolyKit's own."),
  M('api.themes.current', 'current(): string | null;', 'The theme in use.'),
  M('api.notice', 'notice(text: string): void;', 'Shows a note under your addon in Settings > Addons (for example, a setting to look at).'),
  M('api.study.typeId', 'typeId(name: string): string;', 'The full id of one of your question types: "<addon id>:<name>".'),
  M('api.study.registerQuestionType', 'registerQuestionType(def: QuestionTypeDef): string;', 'Adds a question type to every part of the Study Hub. Returns its id "<addon id>:<name>".', {
    details: 'render draws all three modes: practice (check the answer yourself and call q.helpers.revealPracticeCard), exam (save the answer with q.examAnswers.set(q.card.id, value) and call q.updateExamProgress()) and review (show q.userAns read-only). isAnswered and grade are Exam Mode only and get that saved value; without them the type is graded like a flashcard. grade must return synchronously; if it throws the card is left ungraded. Test every mode with h.app.question(type, { mode }).',
    throws: 'registerQuestionType needs render(q, deps) | Question type "<id>" already exists | The Study Hub is not available',
    guide: 'guide/addon-fit.md#questions',
  }),
  M('api.spotlight.addProvider', 'addProvider(fn: (query: string, ctx: { scope?: string }) => SpotlightResult[]): () => void;', 'Adds Spotlight results. Returns a function that removes it.', { details: 'Called on every keystroke: return [] fast when the query is not for you. Must be synchronous.' }),
  M('api.brand.set', 'set(opts: BrandOptions): void;', 'Changes the sidebar title and subtitle, the Today footer, and the window title.'),
  M('api.links.add', 'add(link: { label: string; url: string; title?: string }): HTMLElement;', 'Adds a link under Web Links in the sidebar; it opens in the browser.', { throws: 'links.add needs an http(s) url', details: 'The Web Links section hides itself when empty. Users can edit, reorder, or remove addon links in Today Customize mode (removed addon links stay hidden across reloads until restored via Add -> From installed addons).' }),
  M('api.status.add', 'add(chip: StatusChip): () => void;', 'Adds a connection chip to the sidebar account card. Returns a function that removes it.'),
  M('api.status.refresh', 'refresh(): void;', 'Redraws every status chip.'),
  M('api.sync.register', "register(fn: (opts: { force: boolean; reason: 'start' | 'auto' | 'manual' | 'addon'; render: () => void }) => void | Promise<void>): () => void;", 'Runs fn with every PolyKit sync: start-up, about hourly, and Refresh. Returns a function that removes it.', { details: "reason: 'start' when PolyKit opens, 'auto' for hourly syncs and after a change in Settings, 'manual' when the person presses Refresh, 'addon' after sync.run. Hooks from different addons run side by side; one error never stops the others. Throw with a message the person can read when your sync failed: after Refresh, PolyKit 4.2.0 shows it instead of 'Everything synced'.", guide: 'guide/addon-app-api.md#sync' }),
  M('api.sync.onHydrate', 'onHydrate(fn: () => void | Promise<void>): () => void;', 'Runs fn once per sync before anything goes online, to show saved data at once. Returns a function that removes it.'),
  M('api.sync.run', 'run(force?: boolean): Promise<unknown>;', 'Starts a full sync (default force = true).'),
  M('api.kip.addLines', 'addLines(bank: string, lines: string[]): void;', "Appends speech lines to one of Kip's message banks in the main window (e.g. 'mug', 'weekend', 'chill', 'notes')."),
  M('api.kip.addSignal', 'addSignal(def: KipSignalDef): unknown;', "Adds a context-aware mood/alert signal and speech lines to Kip's rotation on Today.", {
    throws: 'kip.addSignal needs when() | Kip already has a signal called "<key>"',
  }),
  M('api.kip.expressions', 'expressions(): string[];', 'Every face Kip can make, for addSignal and sceneSvg.'),
  M('api.kip.sceneOptions', 'sceneOptions(): { moods: string[]; vibes: string[]; weathers: string[] };', 'The values sceneSvg accepts.'),
  M('api.kip.progress', 'progress(): KipProgress;', "Kip's level, rank title and XP now.", { details: 'Use it to unlock things in your addon at a Kip level (list them with kip.addUnlocks so they show on his Levels shelf).', guide: 'guide/addon-places.md#kip' }),
  M('api.kip.sceneSvg', "sceneSvg(opts?: { mood?: string; vibe?: string; weather?: string; lampOn?: boolean; speakerOn?: boolean }): string;", "Kip at his desk as SVG markup, with his level and look. A drawing, not the live room on Today. '' if PolyKit cannot draw him.", {
    throws: 'kip.sceneSvg: unknown <name> "<value>". Use one of: ...',
    details: "mood, vibe and weather come from kip.sceneOptions(): a mood such as 'due_study' or 'pomodoro_done', a vibe such as 'study' or 'lofi', and weather, a window backdrop such as 'stars' or 'rain' (his own pick in the wardrobe wins). Each drawing has its own SVG ids, so several can show at once. Put it in your own element and size it with CSS.",
  }),
  M('api.kip.appearance', 'appearance(): KipAppearance;', 'How Kip looks now, as chosen in his wardrobe: his glass, his shell, what he wears, where he lives, his window and his tape.', { details: 'Draw Kip the same way in your own pages so he looks like himself.' }),
  M('api.kip.awardXp', 'awardXp(points: number, opts?: { reason?: string }): number;', "Gives Kip 1 to 1000 XP for something done in your addon. Returns the XP your addon has given in all.", {
    details: "It counts toward Kip's level like PolyKit's own XP (a level-up celebrates on Today) and is removed with the addon. With a reason, a short message says so (\"+20 Kip XP: Coffee Drop\"). Give XP for real effort, such as a finished break, not for every click.",
    throws: 'kip.awardXp takes 1 to 1000 points',
    guide: 'guide/addon-places.md#kip',
  }),
  M('api.kip.say', 'say(text: string, opts?: { seconds?: number }): void;', 'Kip says this now, on his Today card or on the desktop, for 2 to 15 seconds (default 7).', { details: 'Up to 220 characters; dashes are turned into commas, as in all of his lines. Start with a face in brackets to pick one, as in "[proud] Done!". Nothing happens while nobody can see him, or while PolyKit is not in focus.' }),
  M('api.kip.addUnlocks', 'addUnlocks(list: KipUnlockDef[]): () => void;', "Adds rewards to the Levels shelf of Kip's wardrobe and to his level-up lines. Returns a function that removes it.", {
    details: 'Up to 30. They are listed with his own rewards in level order. Unlock what they name yourself, with kip.progress().level.',
    throws: 'kip.addUnlocks needs a list of rewards | A Kip reward needs a level from 2 to 50 | A Kip reward needs a name | Kip already has a reward called "<key>"',
    guide: 'guide/addon-places.md#kip',
  }),
  M('api.kip.addChoice', 'addChoice(def: KipChoiceDef): () => void;', "Adds a choice to Kip's wardrobe, on the Wear or the Room shelf. Returns a function that removes it.", {
    details: "Options above Kip's level show locked with their level. Save the choice yourself in choose() (api.storage) and return it from value().",
    throws: 'kip.addChoice needs value() and choose(id) | kip.addChoice: tab must be \'wardrobe\' or \'studio\' | kip.addChoice needs at least two options | Choice id must be lower-case letters, digits and dashes | Kip\'s Customize already has a choice called "<key>"',
    guide: 'guide/addon-places.md#kip',
  }),
  M('api.kip.addCosmetics', 'addCosmetics(list: KipCosmeticDef[]): KipCosmetics;', "Adds things to Kip's wardrobe: hats, ears and glasses he wears, and things for his desk and garlands for his room.", {
    since: '4.3.2',
    details: "Up to 24 from one addon. Each has a picture in the wardrobe, can be tried on before it is earned, and new ones wait there as presents. What he wears is on him on the desktop too; room pieces are only in his room on Today. Pictures are data, so PolyKit paints them; there is no drawing code. With the addon off Kip takes its things off, and puts them back on when it returns.",
    throws: 'kip.addCosmetics needs a list of pieces | An addon can add 24 Kip cosmetics at most | Kip already has a piece called "<addon>:<id>" | Kip cosmetic "<id>": <what is wrong with it> | Kip has no cosmetic "<id>" from this call',
    guide: 'guide/addon-places.md#kip',
  }),
  M('api.mcp.addToolCard', 'addToolCard(def: { name: string; description?: string }): unknown;', 'Lists one of your addon\'s MCP tools on the AI Integration & MCP page.', {
    throws: 'mcp.addToolCard needs a snake_case tool name',
  }),
  M('api.schedule.get', 'get(): Schedule | null;', 'The timetable the window shows.'),
  M('api.schedule.set', 'set(data: Schedule | null): boolean;', "Replaces the timetable the window shows and redraws Today. Returns false while another addon's timetable is showing.", { details: 'Stored in the Schedule shape (other fields are dropped). This does not save it: save from your main module with api.sharedData.update("schedule", data).' }),
  M('api.schedule.decorateCourse', 'decorateCourse(fn: (course: any) => CourseBadge | CourseBadge[] | null): () => void;', 'Adds small status badges to courses on Today\'s weekly timetable. Returns a function that removes it.', {
    throws: 'schedule.decorateCourse needs a function',
  }),
  M('api.render', 'render(): void;', 'Redraws Today, the menu bar summary and the status chips after you changed state.'),
];

const WINDOW = [
  M('api.id', 'readonly id: string;', 'Your addon id.'),
  M('api.window', "readonly window: 'kipPet' | 'kipPanel';", 'Which window this is.'),
  M('api.invoke', 'invoke(name: string, ...args: Json[]): Promise<any>;', 'Calls your main module (api.ipc.handle), as in the app window.'),
  M('api.on', 'on(name: string, fn: (payload: any) => void): () => void;', 'Hears api.emit from your main module.'),
  M('api.storage', 'readonly storage: AddonStorage;', 'Your api.storage: the same get, set, remove, keys and clear, and the same values your app scripts see.'),
  M('api.themes', 'readonly themes: any;', 'The theme registry (the same PolyKitThemes the app page has).'),
  M('api.kip.addLines', 'addLines(bank: string, lines: string[]): void;', "Adds lines to one of Kip's message banks, by dotted path ('mug', 'pomodoroBreak')."),
];

const MCP = [
  M('opts.server', 'server: any;', 'The MCP server (McpServer from @modelcontextprotocol/sdk). Prefer registerTool.'),
  M('opts.z', 'z: any;', 'The zod library, for input fields: z.string(), z.number().int().optional(), ...'),
  M('opts.addon', 'addon: { id: string; name: string };', 'Your addon id and name.'),
  M('opts.data.dir', 'readonly dir: string;', 'Your addon\'s own data directory (<userData>/addon-data/<id>).'),
  M('opts.data.readJson', 'readJson<T = Json>(file: string, fallback?: T): T;', 'Reads a JSON file from your addon\'s data directory, returning fallback when missing or unreadable.'),
  M('opts.data.writeJson', 'writeJson(file: string, value: Json): boolean;', "Atomically writes JSON to a file in your addon's data directory (the same folder and rules as api.data.writeJson in main).", { details: 'Relative paths only. Removing the addon deletes the folder.' }),
  M('opts.data.deleteFile', 'deleteFile(file: string): boolean;', "Deletes a file in your addon's data directory if it exists."),
  M('opts.cache', 'cache: { readonly dir: string; readJson<T = Json>(file: string, fallback?: T): T; writeJson(file: string, value: Json): boolean; deleteFile(file: string): boolean };', "The same folder as api.cache in main, for what can be fetched again.", { since: '4.4.0' }),
  M('opts.polykit.list', 'list(): string[];', "The names of PolyKit's own MCP tools (polykit_notes_write, polykit_study_decks, ...).", { details: 'The same list as builtins.json mcpTools. Other addons\' tools are not in it: addons stand alone.' }),
  M('opts.polykit.call', 'call(name: string, args?: { [key: string]: Json }): Promise<any>;', "Runs one of PolyKit's own MCP tools with the same checks and result an AI client gets, so your tools can do anything PolyKit's tools do.", {
    details: "Resolves with the tool's JSON result (the object the AI would read). A refused call (bad arguments, a tool error) rejects with an Error whose message is the tool's own. The tool descriptions in PolyKit (or polykit_schema_guide) say which arguments each takes. When your tool changes things through call(), give it WRITE_ANNOTATIONS or DESTRUCTIVE_WRITE_ANNOTATIONS so the AI client asks the person as it would for PolyKit's own tool.",
    throws: 'PolyKit has no tool "<name>". Its tools: ...',
    guide: 'guide/addon-mcp.md',
  }),
  M('opts.html.parse', 'parse(html: string): any;', "Parses an HTML string with PolyKit's bundled cheerio, available even in the stand-alone stdio MCP server where main activate() never ran."),
  M('opts.sharedData.read', 'read(): { schedule?: Schedule; [section: string]: unknown } | null;', 'A copy of the shared data snapshot (the timetable and every addon\'s sections), read fresh on each call (works while the app is closed).', { details: 'Addon sections are keyed by their full name, like snap["myuni:attendance"]. Changing the copy changes nothing: write from your main module with api.sharedData.update. Keep what only your tools need in opts.data.' }),
  M('opts.tasks.list', 'list(): Task[];', "Copies of the person's tasks, read fresh from PolyKit's tasks file on each call (works while the app is closed).", { details: 'dueDate is YYYY-MM-DD (local) or empty; dueTime is HH:MM or empty.' }),
  M('opts.study.decks', 'decks(): DeckSummary[];', "Summaries of the person's Study Hub decks, read fresh on each call (works while the app is closed)."),
  M('opts.study.deck', 'deck(deckId: string): Deck | null;', 'One deck with its cards (without scheduling data), or null.'),
  M('opts.registerTool', 'registerTool(server: any, def: { name: string; description: string; shape: { [field: string]: any }; annotations: any; actions?: { [action: string]: { required?: string[]; optional?: string[]; oneOf?: string[]; atLeastOneOf?: string[]; note?: string } }; run: (args: any) => unknown | Promise<unknown> }): void;', 'Adds a tool with strict input checking.', {
    details: "shape: zod fields (unknown keys are rejected). With actions, an 'action' enum field is added and each action's parameters are checked. run returns a JSON-able object; a thrown error or { error } reaches the AI as JSON.",
  }),
  M('opts.describeActions', 'describeActions(actions: { [action: string]: unknown }): string;', 'One line per action, for tool descriptions.'),
  M('opts.annotations', 'annotations: { READ_ONLY_ANNOTATIONS: any; WRITE_ANNOTATIONS: any; DESTRUCTIVE_WRITE_ANNOTATIONS: any };', 'The MCP annotation presets PolyKit uses. Prefer READ_ONLY_ANNOTATIONS.'),
];

const NEW = (path, ts, summary, more = {}) => M(path, ts, summary, { guide: 'guide/addon-extend.md', ...more });

MAIN.push(
  NEW('api.content.addImporter', "addImporter(def: { id: string; label: string; for: 'deck' | 'note'; extensions: string[]; folder?: boolean; run: (request: { files: Array<{ name: string; path: string; bytes: Uint8Array }>; target: { notebookId: string | null } }) => Promise<{ success?: boolean; message?: string } | void> | { success?: boolean; message?: string } | void }): () => void;", "Adds an entry to the Study Hub's or Notes' Import menu. PolyKit opens the dialog; you get the chosen files and create things with api.decks or api.notes.", { details: "The person may choose several files. With folder: true they choose a folder, and you get every file in it (and its folders) with one of your extensions; path is relative to that folder, with /. At most 2,000 files and 100 MB together. target.notebookId is the notebook the person was in, or null.", throws: 'content.addImporter needs extensions, like ["csv"] | content.addImporter: for is \'deck\' or \'note\'' }),
  NEW('api.links.handle', 'handle(fn: (request: { path: string; query: { [key: string]: string } }) => void | Promise<void>): () => void;', 'Runs fn for links polykit://addon/<your id>/<path>?<query>, once the person agrees (or said to always allow your links).', { details: 'Treat path and query as untrusted text from anywhere. polykit://open/<kind>/<id> links go to a note, deck, card or task by themselves.', throws: 'links.handle needs a function' }),
  NEW('api.addons.installed', 'installed(): InstalledAddon[];', "The addons on this computer, yours included.", { since: '4.4.0', details: "repository is 'official', the https address of the repository's list, or '' for one installed from a file. on is false when the person switched it off; error says why one could not start.", guide: 'guide/addon-extend.md#other-addons' }),
  NEW('api.addons.find', "find(id: string, repository?: string): Promise<{ id: string; name: string; version: string; summary: string; logo: string } | null>;", 'The newest version of an addon that runs on this PolyKit, or null when its repository has none.', { since: '4.4.0', details: "repository as installed() gives it; 'official' when left out. It may ask the internet, and rejects when the list cannot be loaded.", throws: 'addons.find needs an addon id', guide: 'guide/addon-extend.md#other-addons' }),
  NEW('api.addons.show', 'show(id: string, repository?: string): boolean;', 'Opens the Addon Store at an addon. A repository the person does not have is shown first, for them to add or not.', { since: '4.4.0', details: 'Nothing is installed by it: the person presses Get. An addon cannot install, switch or remove another.', throws: 'addons.show needs an addon id', guide: 'guide/addon-extend.md#other-addons' }),
  NEW('api.addons.putData', "putData(id: string, change: { files?: { [path: string]: { bytes: Uint8Array | null; was: string | null; mark?: string } }; settings?: { [key: string]: { value: any; was: any; mark?: string } }; storage?: { [key: string]: { value: any; was: any; mark?: string } } }): Promise<'now' | 'later' | 'busy'>;", "Puts saved data in place of another addon's, at a moment when that addon does not write its own.", { since: '4.4.0', details: "was says what it replaces: a file's SHA-1 (hex) or null, or the old value. A part that is something else by then stays as it is. 'later': it goes in place when the window next loads. 'busy': the addon asked to wait; nothing was kept, so try again. Reading needs no API: <PolyKit data>/addon-data/<id>. Saved sign-ins cannot be written.", throws: 'addons.putData needs an addon id | addons.putData: "<id>" is not installed here | addons.putData: saved sign-ins stay on their computer', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.placed', "placed(fn: (list: Array<{ id: string; part: 'files' | 'settings' | 'storage'; name: string; mark: string }>) => void): void;", "Tells fn at once which marked parts of putData are in place since you last asked, also when that was at PolyKit's start.", { since: '4.4.0', details: "Give a part a mark in putData, such as a hash, and it comes back here. The addon may have saved something newer on top by then: what is there now was made from yours. fn is not called when there is nothing; the list is forgotten once fn is through.", throws: 'addons.placed needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.joinData', "joinData(id: string, items: Array<{ part: 'files' | 'settings' | 'storage'; name: string; base: any; older: any; newer: any }>): Promise<Array<{ value?: any; rule?: 'newer' | 'keys'; about?: [string, string]; failed?: string }>>;", 'Makes one version out of two of what an addon saved, the way that addon says in its join.js.', { since: '4.4.0', details: "One answer for each item: value when it was joined, with rule when the addon named a ready-made one; otherwise about, a few words of the addon's on the older and the newer one ('' when it has none). failed says why its join did not work. Values are plain JSON.", throws: 'addons.joinData needs an addon id | addons.joinData: "<id>" is not installed here | addons.joinData needs { part, name, base, older, newer }', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.inUse', 'inUse(id: string): boolean;', 'Whether something of an addon fills the window now, such as a game (api.stage).', { since: '4.4.0', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.onUse', 'onUse(fn: (use: { id: string; open: boolean }) => void): () => void;', 'Runs fn when that begins and when it ends.', { since: '4.4.0', throws: 'addons.onUse needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.onWanted', 'onWanted(fn: (id: string) => void | Promise<void>): () => void;', 'Runs fn when an addon asks for the newest saved data (api.data.newest), for whoever can bring it. The addon waits a moment for the promise.', { since: '4.4.0', throws: 'addons.onWanted needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.loadData', 'loadData(): boolean;', 'Loads the window again when putData left data waiting for that. The person comes back to where they were, or is offered a restart when only that helps.', { since: '4.4.0', details: 'False when nothing waits or no window is open. During a practice exam the person is told to finish it first. Without it, the data goes in place when the window is closed to the tray or PolyKit starts again.', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.beforeFirstStart', 'beforeFirstStart(fn: (id: string) => void | Promise<void>): () => void;', 'Runs fn after an addon was installed and before it starts for the first time, for data it should find there (addons.putData). PolyKit waits up to 20 seconds.', { since: '4.4.0', throws: 'addons.beforeFirstStart needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.preferences.read', 'read(): { ready: boolean; values: { [name: string]: any } };', "The person's own choices in PolyKit: theme, shortcuts, study, timer and reminder settings, and how pages are set up. null is one they never changed.", { since: '4.4.0', details: 'What belongs to one computer is not there: start at sign-in, the tray, updates, folders, AI access, zoom. theme is { base, look }, look being the id of an addon\'s theme or "". shortcuts is { [action]: { keys, everywhere } }: everywhere says whether the keys work on Mac, Windows and Linux alike. ready is false until the window has been open once.', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.preferences.write', 'write(values: { [name: string]: any }): Promise<void>;', 'Sets some of them, by name; null puts one back to how PolyKit comes. They show at once.', { since: '4.4.0', details: 'shortcuts takes { [action]: keys | null } and changes only those. A theme whose addon is not here waits for it.', throws: 'There is no preference "<name>" | preferences.write needs { name: value }', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.preferences.onChange', 'onChange(fn: () => void): () => void;', 'Runs fn after one of them changed.', { since: '4.4.0', throws: 'onChange needs a function', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.kip.read', 'read(): { earned: any; look: { [field: string]: any } | null };', 'What Kip has earned, as a table that can be added to another computer\'s, and how he looks.', { since: '4.4.0', details: 'Joining two tables is the highest of each number in them and all names of both, in any order and as often as you like. earned is null until the window has been open once. look.at says when it was picked.', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.kip.write', 'write(change: { earned?: any; look?: { [field: string]: any } }, options?: { replace?: boolean }): Promise<{ success: true }>;', "Adds a table to what Kip has earned, which never takes XP away or counts any twice, and puts on a look.", { since: '4.4.0', details: 'replace puts the table in the place of everything earned here.', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.kip.renew', 'renew(): Promise<{ success: true }>;', 'For a copy of a data folder that goes on beside the one it came from: what each earns from then on adds up.', { since: '4.4.0', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.kip.onChange', 'onChange(fn: (change: ChangeRecord) => void): () => void;', 'Runs fn after Kip earned something (every few minutes at most) or got another look.', { since: '4.4.0', guide: 'guide/addon-extend.md#two-computers' }),
  NEW('api.addons.onChange', 'onChange(fn: () => void): () => void;', 'Runs fn after an addon was installed, updated, switched or removed.', { since: '4.4.0', throws: 'addons.onChange needs a function', guide: 'guide/addon-extend.md#other-addons' }),
  NEW('api.content.addExporter', "addExporter(def: { id: string; label: string; for: 'deck' | 'note'; extension: string; run: (request: { ids: string[] }) => Promise<{ name: string; bytes: Uint8Array | string; message?: string }> | { name: string; bytes: Uint8Array | string; message?: string } }): () => void;", "Adds an entry to the Export menu of decks or notes. ids are the chosen deck or note ids; return the file and PolyKit asks where to save it."),
  NEW('api.log.redact', 'redact(secret: string): void;', 'Registers a literal secret value (6+ chars) with PolyKit\'s rotating log redactor so it never appears in main.log.'),
  NEW('api.study.addImportSource', 'addImportSource(def: { id: string; label?: string; description?: string; listCourses?: () => Promise<any[]>; listAssessments?: (courseId: string) => Promise<any[]>; importSelection: (payload: any) => Promise<any> }): () => void;', 'Registers a generic assessment/question-bank importer for Study Hub.'),
  NEW('api.study.registerQuestionParser', 'registerQuestionParser(format: string, qtype: string, parser: (ctx: any) => any): () => void;', 'Registers a question parser for any import format (such as moodle, qti or canvas).'),
  NEW('api.study.queue', 'queue(opts?: StudyQueueOptions): StudyQueue;', 'The Study Hub cards to ask now, in the order PolyKit\'s scheduler wants them.', { since: '4.3.1', details: "The scheduler decides which cards and in what order, within the person's daily limits: ask them in that order, so a hard card cannot be avoided. marking says who marks the answer: 'auto' (PolyKit), 'self' (the person, as with flashcards and essays) or 'addon' (the addon the question type belongs to). available counts the cards behind limit; left is what the daily limits still allow. due: false gives every card of the decks, for practice when nothing is due. Without deckIds, paused decks are left out.", throws: 'study.queue: deckIds is a list of at least one id; leave it out for all of them | study.queue: limit is a whole number from 1 to 500', guide: 'guide/addon-extend.md#ask' }),
  NEW('api.study.getQuestionParser', 'getQuestionParser(format: string, qtype: string): ((ctx: any) => any) | null;', 'Returns the parser an addon registered with registerQuestionParser for this format and question type, or null. An LMS importer asks before parsing a question itself.'),
  NEW('api.fileSources.register', 'register(def: { id?: string; label?: string; isAuthenticated?: () => boolean; matchesUrl?: (url: string) => boolean; normalizeUrl?: (url: string) => string; allowedOrigin?: () => string; listCourses?: () => Promise<any[]>; listCourseFiles?: (courseId: string, opts?: any) => Promise<any[]>; buildDownloadRequest: (fileRef: any) => any; fetchDataUrl?: (fileRef: any) => Promise<any> }): () => void;', 'Registers a remote course-file source backing OfflineVault, DownloadManager and note materials.'),
  NEW('api.fileSources.list', 'list(): Array<{ id: string; addonId: string; label: string }>;', 'Lists active remote course-file sources.'),
  NEW('api.net.addHeaderRule', 'addHeaderRule(def: { urls: string[]; setHeaders: { Referer?: string } | ((ctx: { url: string; headers: any }) => { Referer?: string }) }): () => void;', 'Adds a scoped https Referer header rule for embedded media frames.'),
  NEW('api.notifier.addSource', 'addSource(def: { id: string; check: (ctx: { now: Date; nowSec: number; thresholdsHours: number[] }) => Promise<Array<{ key: string; title: string; body?: string }>> }): () => void;', 'Lets PolyKit ask your addon for alerts in the background, also while its window is closed.', { details: "id is one of addon.json \u0060notifications\u0060, whose switch in Settings then rules these alerts. PolyKit asks every 15 to 45 minutes and shows each key once. For an alert at an exact time, keep your own timer in main and call api.notify. thresholdsHours are the hours before a deadline the person chose. An alert may have onClick: () => void (PolyKit 4.4).", throws: '"<id>" is not in this addon\'s manifest notifications | notifier.addSource needs check(ctx)' }),
  NEW('api.capabilities.provide', 'provide(name: string, impl: any): () => void;', 'Exposes a named capability object in the main process for clean addon-to-addon composition.'),
  NEW('api.capabilities.get', 'get(name: string): any;', 'Reads a named capability registered by another addon in the main process, or null.'),
  NEW('api.capabilities.list', 'list(): Array<{ name: string; addonId: string }>;', 'Lists active main-process capabilities.'),
  NEW('api.capabilities.when', 'when(name: string, fn: (impl: any, provider: { addonId: string }) => void): () => void;', 'Runs fn for every addon that provides the name in the main process, those there now and those that come later. Use it for anything optional.', { since: '4.1.0', throws: 'capabilities.when needs a function' }),
  NEW('api.html.parseFragment', 'parseFragment(html: string): any;', "Parses an HTML fragment with PolyKit's bundled cheerio (isDocument=false) so fragments are not wrapped in html/body."),
  NEW('api.downloads.available', 'available(): boolean;', 'Whether PolyKit DownloadManager is available for confined course-file downloads.'),
  NEW('api.downloads.toAssetUrl', 'toAssetUrl(localPath: string): string | null;', 'Converts a confined local path into a CSP-safe polykit-asset:// URL, or null if outside allowed roots.'),
  NEW('api.downloads.fetchToCache', 'fetchToCache(opts: { sourceId?: string; fileUrl?: string; url?: string; filename?: string; courseId?: any; timemodified?: number; filesize?: number; timeoutMs?: number; stallTimeoutMs?: number; bypassCache?: boolean }): Promise<any>;', 'Downloads a remote file through DownloadManager into the confined preview cache and returns { localPath, assetUrl, ... }.'),
  NEW('api.downloads.downloadToPath', 'downloadToPath(opts: { sourceId?: string; fileUrl?: string; url?: string; destPath: string; timeoutMs?: number; stallTimeoutMs?: number }): Promise<any>;', 'Downloads a remote file through DownloadManager to an explicit destination path.'),
  NEW('api.downloads.saveWithDialog', 'saveWithDialog(opts: { sourceId?: string; fileUrl?: string; url?: string; defaultFilename?: string; timeoutMs?: number; stallTimeoutMs?: number }): Promise<any>;', 'Prompts with a native Save dialog and downloads the file through DownloadManager.'),
  NEW('api.downloads.offlineVaultAvailable', 'offlineVaultAvailable(): boolean;', 'Whether core OfflineVault is available.'),
);

APP.push(
  NEW('api.content.addBlock', 'addBlock(def: { lang: string; label?: string; template?: string; render: (el: HTMLElement, source: string) => void | (() => void); print?: (source: string) => PrintBlock[] | null }): () => void;', 'Draws a \u0060\u0060\u0060<your addon id>:<lang> code block in notes, under its text. The note stays plain Markdown.', { details: 'render may return a cleanup function. It draws again when the text changes. print returns paper blocks for Export to PDF (the same kinds as question printing); without it the code is printed as text. The block also appears in the / menu.', throws: 'content.addBlock needs render(el, source)' }),
  NEW('api.content.addAction', "addAction(def: { id: string; label: string; on: Array<'page' | 'notebook' | 'deck' | 'card' | 'task' | 'selection'>; when?: (context: ActionContext) => boolean; run: (context: ActionContext) => void | Promise<void> }): () => void;", 'Adds an entry to the menus of notes, notebooks, decks, the open question, task rows, or selected note text.', { details: 'ids are the ids of what was chosen (several decks at once are possible); for selection, ids is the note, text the selected words and at where they are on screen (PolyKit 4.4), which api.ui.popover takes as its anchor.', throws: 'content.addAction: on is one or more of page, notebook, deck, card, task, selection' }),
  NEW('api.editor.addSuggestion', 'addSuggestion(def: { id?: string; char: string; label?: string; items: (query: string) => Array<{ label: string; text: string }> | Promise<Array<{ label: string; text: string }>> }): () => void;', "A typing menu in notes, opened by char. Picking an item inserts its text.", { details: "char is 1 to 3 characters and cannot be one of PolyKit's own (/, [[, @, #). At most 12 items are shown.", throws: 'editor.addSuggestion: char is 1 to 3 characters without spaces | editor.addSuggestion needs items(query)' }),
  NEW('api.editor.addExtension', 'addExtension(factory: (Kit: any) => any): () => void;', 'Adds a raw TipTap extension to note editors: return Kit.Extension.create(...). Kit is PolyKit\'s editor bundle.', { stability: 'unstable', details: 'Nodes, marks and addExtensions are refused: the note is saved as Markdown, which would drop them. Kit follows the TipTap version PolyKit ships and can change in any release.' }),
  NEW('api.views.addViewer', 'addViewer(def: { extensions: string[]; label?: string; open: (el: HTMLElement, file: { url: string; name: string; ext: string }) => void }): () => void;', 'Shows file types PolyKit has no preview for (not PDF, pictures or text) in the file preview.', { details: 'url is a polykit-asset: address of the cached file. With several viewers for one type, the addon loaded first wins.' }),
  NEW('api.documents.canOpen', 'canOpen(file: { name: string; mimetype?: string }): boolean;', "Whether PolyKit's document reader shows this file: PDF, Word, PowerPoint, OpenDocument or text.", { since: '4.1.0' }),
  NEW('api.documents.open', 'open(file: DocumentFile): Promise<boolean>;', "Opens a course file in PolyKit's document reader, where the person can highlight it and cite it in their notes. False when it is not a document or could not be opened.", { since: '4.1.0', details: 'The file comes through your file source (api.fileSources.register in main): from the offline vault or the download cache when it is there, else downloaded. sourceId defaults to your addon id. beside: true shows it next to the open note, false over the whole window; left out, PolyKit chooses. Check that api.documents exists if your addon supports older versions.', throws: "documents.open needs name, the file's name | documents.open needs fileurl, the file's http or https address" }),
  NEW('api.navigate.open', "open(target: { kind: 'page' | 'journal' | 'notebook' | 'deck' | 'card' | 'task' | 'view'; id: string; anchor?: string }): Promise<boolean>;", 'Goes to a note, day, notebook, deck, card, task or page. False when there is no such thing.', { details: 'journal: id is the date. card: id is the deck id and anchor the card id. page: anchor is a block id.' }),
  NEW('api.study.onSession', "onSession(event: 'start' | 'end', fn: (session: { mode: 'practice' | 'exam'; scope: string; deckId: string | null; cards: number; startedAt: string; endedAt?: string }) => void): () => void;", 'Runs fn when a study session starts, and when it ends (another starts, the person leaves the Study Hub, or PolyKit closes).'),
  NEW('api.study.queue', 'queue(opts?: StudyQueueOptions): Promise<StudyQueue>;', 'The Study Hub cards to ask now, in the order PolyKit\'s scheduler wants them.', { since: '4.3.1', details: "The scheduler decides which cards and in what order, within the person's daily limits: ask them in that order, so a hard card cannot be avoided. marking says who marks the answer: 'auto' (PolyKit), 'self' (the person, as with flashcards and essays) or 'addon' (the addon the question type belongs to). available counts the cards behind limit; left is what the daily limits still allow. due: false gives every card of the decks, for practice when nothing is due. Without deckIds, paused decks are left out.", throws: 'study.queue: deckIds is a list of at least one id; leave it out for all of them | study.queue: limit is a whole number from 1 to 500', guide: 'guide/addon-extend.md#ask' }),
  NEW('api.study.mountQuestion', 'mountQuestion(host: HTMLElement, opts: { deckId: string; cardId: string; onAnswer?: (result: QuestionResult) => void; onRated?: (result: QuestionResult & { rating: 1 | 2 | 3 | 4 }) => void }): Promise<QuestionPanel>;', 'Asks one card inside your own element with PolyKit\'s question panel, for every question type.', { since: '4.3.1', details: "PolyKit draws the question, marks the answer and shows the rating bar. onAnswer runs when the answer is on screen, onRated once after the person rated the card and PolyKit saved the review. Let onRated decide anything that counts: a flashcard has no score before it. While the panel has the focus it keeps plain keys (Space shows the answer, 1 to 4 and Enter rate), so a game behind it gets none; Escape still reaches api.stage. Never put a clock on it, and close it with close() when your page closes.", throws: 'study.mountQuestion needs the element to show the question in | study.mountQuestion needs { deckId, cardId }, as api.study.queue gives them | study.mountQuestion: there is no card "<cardId>" in deck "<deckId>"', guide: 'guide/addon-extend.md#ask' }),
  NEW('api.study.extendType', 'extendType(type: string, def: { render?: (el: HTMLElement, card: any, context: { mode: \'practice\' | \'exam\' | \'review\' }) => void; editor?: { render: (el: HTMLElement) => void; populate?: (card: any | null) => void; collect: () => { ext: Json } | { error: string } }; print?: (card: any) => PrintBlock[] | null }): () => void;', "Adds to one of PolyKit's own question types: a panel under the question, fields in the editor saved in card.ext, and blocks on paper. It never changes grading or what PolyKit draws.", { throws: 'study.extendType: "<type>" is not one of PolyKit\'s question types' }),
  NEW('api.study.addImportSource', 'addImportSource(def: { id: string; label?: string; description?: string; open: (ctx?: any) => void | Promise<void> }): () => void;', 'Registers an assessment/question-bank importer entry in Study Hub.'),
  NEW('api.app.on', "on(event: 'ready' | 'quit', fn: () => void): () => void;", 'ready: every addon has started (runs at once if they already have). quit: the window is closing.'),
  NEW('api.ui.sheet', 'sheet(opts: { title?: string; text?: string; html?: string; buttons?: any[]; wide?: boolean }): Promise<unknown>;', 'Opens a sheet over the page with your text, markup and buttons, and gives back the value of the button pressed, or null when it was closed.', { more: 'sheet(opts: SheetOptions): Promise<any>;', guide: 'guide/addon-extend.md#ask-something' }),
  NEW('api.ui.popover', 'popover(opts: PopoverOptions): { readonly root: HTMLElement; close(): void } | null;', 'Opens a small panel under a button, a card or selected words.', { since: '4.4.0', details: 'PolyKit places it inside the window and closes it on Escape, a press outside or when your addon goes. Only one is open at a time. Calling it again for the element it is already open under closes it and gives null, so a button needs no state of its own. root is the panel, with your html inside.', throws: 'ui.popover needs an anchor: an element, or { left, top, right, bottom } | ui.popover needs a label (what the panel is, for screen readers)', guide: 'guide/addon-extend.md#ask-something' }),
  NEW('api.ui.confirmSubmission', 'confirmSubmission(opts: { title?: string; summary?: string; warning?: string; confirmLabel?: string }): Promise<boolean>;', 'Opens a guarded confirmation sheet requiring an explicit checkbox and click.'),
  NEW('api.ui.openDocumentViewer', 'openDocumentViewer(opts: { title?: string; subtitle?: string; html?: string }): Promise<unknown>;', 'Opens a sanitized in-app HTML reader sheet.'),
  NEW('api.surfaces.list', 'list(): string[];', 'The places in PolyKit that take a button of yours.'),
  NEW('api.surfaces.addAction', "addAction(def: { surface: string; id: string; label?: string; title?: string; icon?: string; tone?: 'neutral' | 'primary' | 'accent'; order?: number; when?: (ctx?: any) => boolean; run: (ctx?: any) => void | Promise<void> }): () => void;", 'Adds a button to one of the places in api.surfaces.list(), like the toolbar of Tasks or Today.', { more: 'addAction(def: SurfaceActionDef): () => void;', details: 'study.sidebar.create: under Create in the Study Hub sidebar. study.overview.empty and study.decks.empty: while there is nothing there yet. study.ribbon.study: the Study tab of the ribbon. dashboard.toolbar and tasks.toolbar: beside the buttons on top of Today and Tasks (PolyKit 4.4). run() and when() get nothing: read what you need with the api.', guide: 'guide/addon-places.md#surfaces', throws: 'Unknown surface "<name>" | surfaces.addAction needs run()' }),
  NEW('api.hub.addTab', 'addTab(def: { id: string; label?: string; after?: string; html?: string; onShow?: (panel: HTMLElement) => void; onHide?: (panel: HTMLElement) => void }): HTMLElement;', 'Adds a tab to the generic Coursework Hub shared across LMS and campus addons.'),
  NEW('api.hub.show', 'show(tab: string): void;', 'Opens a signed-in Coursework Hub at the given tab. For a tab this addon added, pass the id it was added with.'),
  NEW('api.coursework.registerProvider', 'registerProvider(def: { id?: string; label?: string; capabilities?: string[]; getData: (kind: string, ctx?: any) => any[]; openItem?: (item: any) => void }): () => void;', 'Registers a normalized LMS/coursework data provider namespaced by providerId.', { more: 'registerProvider(def: { id?: string; label?: string; capabilities?: string[]; getData: (kind: string, ctx?: any) => any[]; openItem?: (item: any) => void; account?: () => { site: string; user: string | number } | null; syncedAt?: () => string | number }): () => void;', details: "From PolyKit 4.4.0, account() says whose work getData gives: the site's address and the person's id there, or null when nobody is signed in. PolyKit keeps only a short code made from them with a task, so a task that comes from the person's other computer, with another account or at another school, is never mistaken for the work here. syncedAt() is when your data was read (ISO, or epoch): older data then never undoes what another computer heard since. Older versions ignore both. Assignments take status: 'pending' | 'draft' | 'submitted' | 'graded' | 'overdue' | 'unknown', and so do assessments (quizzes) from PolyKit 4.2.0. One that is submitted or graded leaves Up next, Upcoming Deadlines, the exam radar and Kip's reminders." }),
  NEW('api.coursework.providers', 'providers(): Array<{ id: string; addonId: string; label: string; capabilities: string[] }>;', 'Lists active coursework data providers.'),
  NEW('api.coursework.list', 'list(kind: string, ctx?: any): any[];', 'Aggregates normalized coursework items across all active providers for a given kind.'),
  NEW('api.accounts.register', 'register(def: { id?: string; label?: string; description?: string; isConnected?: () => boolean; statusLabel?: () => string; openConnect?: () => void; signOut?: () => void | Promise<void> }): () => void;', 'Adds an account of any kind (a course site, a club, a cloud drive) to Settings → Accounts.', { more: 'register(def: AccountDef): () => void;', details: 'getUser populates the sidebar Account card, the Today greeting and the Settings account card (name, username and site). openConnect is also the card\'s Manage button while connected; return a promise that settles when your dialog closes and the card is drawn again.' }),
  NEW('api.accounts.list', 'list(): Array<{ key: string; addonId: string; id: string; label: string; description: string; connected?: boolean }>;', 'Lists registered account providers.', { details: 'connected (PolyKit 4.4.0) says whether the person is signed in there.' }),
  NEW('api.accounts.open', 'open(key: string): Promise<boolean>;', "Opens an account's own sign-in, as its button in Settings → Accounts does. Resolves once it has closed.", { since: '4.4.0', details: 'key as accounts.list gives it. False when that account has no sign-in to open.' }),
  NEW('api.addons.get', "get(list: Array<{ id: string; name?: string; repository: string }>, options?: { reason?: string }): Promise<{ [id: string]: 'ready' | 'restart' | 'have' | 'failed' | 'left' } | null>;", 'Offers several addons at once: PolyKit shows them with a tick each, and the person chooses and presses Get.', { since: '4.4.0', details: "repository as the main module's addons.installed() gives it; '' for one from a file, which the person then picks. reason is one line about why you ask. A repository they do not have is named and added on their yes. Resolves once the person closes the list; null when PolyKit could not ask, as during a practice exam. Nothing is installed without that yes.", throws: 'addons.get needs [{ id, repository }]', guide: 'guide/addon-extend.md#other-addons' }),
  NEW('api.spotlight.open', 'open(query?: string): void;', 'Opens Spotlight, with query already typed.', { since: '4.2.0', details: "Use it for a search button: api.spotlight.open('in:PHY101 files: '). Check that api.spotlight.open exists if your addon supports older versions." }),
  NEW('api.spotlight.addScope', 'addScope(def: { id: string; aliases?: string[]; label?: string; description?: string; search: (query: string, ctx?: any) => any[] }): () => void;', 'Registers a named Spotlight filter scope prefix.'),
  NEW('api.spotlight.addCourseProvider', 'addCourseProvider(fn: () => Array<{ code: string; title?: string; id?: string }>): () => void;', 'Supplies course codes/titles for natural-language Spotlight parsing.'),
  NEW('api.capabilities.provide', 'provide(name: string, impl: any): () => void;', 'Exposes a named capability object in the renderer for clean addon-to-addon composition.'),
  NEW('api.capabilities.get', 'get(name: string): any;', 'Reads a named renderer capability registered by another addon, or null.'),
  NEW('api.capabilities.list', 'list(name: string): Array<{ addonId: string; impl: any }>;', 'Lists all renderer providers registered under a capability name.'),
  NEW('api.capabilities.when', 'when(name: string, fn: (impl: any, provider: { addonId: string }) => void): () => void;', 'Runs fn for every addon that provides the name in the app window, those there now and those that come later. Use it for anything optional.', { since: '4.1.0', throws: 'capabilities.when needs a function' }),
  NEW('api.ui.wireSplitSidebar', 'wireSplitSidebar(opts: { sidebar: HTMLElement; resizer?: HTMLElement; collapseBtn?: HTMLElement; expandBtn?: HTMLElement; syncGroup?: string; keys?: any; defaultWidth?: number; minWidth?: number; maxWidth?: number }): any;', 'Wires a shared resizable, collapsible split-view sidebar matching Study Hub and the Coursework Hub.'),
);

MAIN.push(...contentEntries('main', M));
APP.push(...contentEntries('app', M));
MCP.push(
  NEW('opts.downloadManager', 'readonly downloadManager: any;', 'Core DownloadManager instance for polite rate-limited downloads and caching.', { stability: 'unstable' }),
  NEW('opts.offlineVault', 'readonly offlineVault: any;', 'Core OfflineVault instance for cached course-file lookup.', { stability: 'unstable' }),
);
MCP.push(...contentEntries('mcp', M));

for (const member of [MAIN, APP, WINDOW, MCP].flat()) member.since = EARLIER_SINCE.get(member.path) || member.since;

module.exports = { TYPES, ENTRY, CONTEXTS: { main: MAIN, app: APP, window: WINDOW, mcp: MCP } };
