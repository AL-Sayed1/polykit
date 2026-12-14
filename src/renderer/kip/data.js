// Kip data tables: vibes/weathers, progression + unlock data, expression catalog, message banks, customize dialogues.
// Moved verbatim from deskCompanion.js (Stage R4, move only). Strictly ZERO em dashes or en dashes in text.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'polykit_companion_ui_v1';
  const KIP_CUSTOM_STORAGE_KEY = 'polykit_kip_custom_v1';
  const KIP_CELEBRATED_LEVEL_KEY = 'polykit_kip_celebrated_level_v1';

  const BASE_VIBES = ['study', 'lofi', 'caffeine'];
  const VIBES = ['study', 'lofi', 'caffeine', 'synth', 'brew'];
  const BASE_WEATHERS = ['rain', 'stars', 'sunset'];
  const WEATHERS = ['rain', 'stars', 'sunset', 'shooting_stars', 'skyline_lights'];
  const POKE_FACES = ['wink', 'surprised', 'glitch', 'love', 'flustered', 'dizzy_poke', 'smug_coder'];

  const VIBE_LABELS = {
    study: 'Study',
    lofi: 'Lo-Fi',
    caffeine: 'Caffeine',
    synth: 'Midnight Synth',
    brew: 'Artisan Brew',
  };

  const PROGRESSION_TITLES = [
    { minLevel: 1, title: 'Hatchling' },
    { minLevel: 2, title: 'Warm-Up' },
    { minLevel: 3, title: 'Night Scholar' },
    { minLevel: 4, title: 'Caffeine Sage' },
    { minLevel: 5, title: 'Desk Alchemist' },
    { minLevel: 6, title: 'CRT Virtuoso' },
    { minLevel: 7, title: 'Signal Architect' },
    { minLevel: 8, title: 'Lab Legend' },
    { minLevel: 9, title: 'Honors Luminary' },
    { minLevel: 10, title: 'Studio Laureate' },
    { minLevel: 11, title: 'Campus Maestro' },
    { minLevel: 12, title: 'Timeless Beacon' },
    { minLevel: 13, title: 'Pixel Scholar' },
    { minLevel: 14, title: 'Brew Master' },
    { minLevel: 15, title: 'CRT Artisan' },
    { minLevel: 16, title: 'Honors Fellow' },
    { minLevel: 17, title: 'Campus Luminary' },
    { minLevel: 18, title: 'Campus Icon' },
  ];

  // Level table: something new at every level from 2 to 18; the two mini-games get a level to themselves.
  //   2 succulent   3 mint        4 LO-FI TAPPER   5 glasses      6 string lights  7 SIGNAL PUZZLE
  //   8 meteors     9 coral+keys  10 mint frame    11 headphones+plant             12 synth dial
  //   13 ice+gold mug             14 skyline       15 gold frame+polaroids         16 paper+bloom
  //   17 cap+brew   18 trophy+starlight
  const LEVEL_UNLOCKS = [
    { level: 1, category: 'theme', id: 'amber', name: 'Warm Amber Phosphor', desc: 'Signature Warm-Studio CRT screen glow.' },
    { level: 2, category: 'prop', id: 'succulent_1', name: 'Potted Desk Succulent', desc: 'A tiny terracotta sprout appears beside Kip.' },
    { level: 3, category: 'theme', id: 'mint', name: 'Mint Green Phosphor', desc: 'Unlock Mint Green CRT screen color in Customize.' },
    { level: 4, category: 'game', id: 'lofi_tapper', name: 'Lo-Fi Beat Tapper', desc: 'New break mini-game: tap along to the lo-fi tape.' },
    { level: 5, category: 'accessory', id: 'glasses', name: 'Round Study Glasses', desc: 'Toggleable brass-rimmed spectacles for Kip.' },
    { level: 6, category: 'prop', id: 'string_lights', name: 'Twinkling String Lights', desc: 'Warm fairy bulbs draped across the evening window.' },
    { level: 7, category: 'game', id: 'signal_untangle', name: "Untangle Kip's Signal", desc: 'New break mini-game: rewire the circuit before the clock runs out.' },
    { level: 8, category: 'scene', id: 'shooting_stars', name: 'Shooting Stars Window', desc: 'Meteors streak silently across Kip night window.' },
    { level: 9, category: 'theme', id: 'coral', name: 'Warm Coral Phosphor', desc: 'Unlock Warm Coral CRT screen color in Customize.' },
    { level: 9, category: 'prop', id: 'desk_mat_accent', name: 'Artisan Desk Mat & Keys', desc: 'Mini low-profile studio keyboard accent on the mat.' },
    { level: 10, category: 'arcade', id: 'phosphor_mint', name: 'Arcade Mint Phosphor Flair', desc: 'Cosmetic mint CRT frame & glow in Break Arcade.' },
    { level: 11, category: 'accessory', id: 'headphones', name: 'Lo-Fi Studio Headphones', desc: 'Toggleable analog headphones resting on Kip.' },
    { level: 11, category: 'prop', id: 'succulent_2', name: 'Flourishing Succulent', desc: 'Your desk succulent grows full dual rosettes.' },
    { level: 12, category: 'vibe', id: 'synth', name: 'Midnight Synth Dial Mode', desc: 'Adds Midnight Synth frequency to Kip brass dial.' },
    { level: 13, category: 'theme', id: 'ice', name: 'Ice Blue Phosphor', desc: 'Unlock crisp Ice Blue CRT phosphor in Customize.' },
    { level: 13, category: 'prop', id: 'golden_mug', name: 'Golden Artisan Espresso Mug', desc: 'Upgrades the stoneware cup into brushed gold.' },
    { level: 14, category: 'scene', id: 'skyline_lights', name: 'City Skyline Window', desc: 'Glowing evening cityscape outside the study room.' },
    { level: 15, category: 'arcade', id: 'sunset_gold', name: 'Arcade Sunset Gold Flair', desc: 'Cosmetic golden warm-studio bezel in Break Arcade.' },
    { level: 15, category: 'prop', id: 'polaroids', name: 'Campus Desk Polaroids', desc: 'Two warm memory Polaroids pinned beside the window.' },
    { level: 16, category: 'theme', id: 'paper', name: 'Paper White Phosphor', desc: 'Unlock high-clarity Paper White monochrome display.' },
    { level: 16, category: 'prop', id: 'succulent_3', name: 'Blooming Desk Succulent', desc: 'Crown bloom opens on the potted desk plant.' },
    { level: 17, category: 'accessory', id: 'grad_cap', name: 'Mini Graduation Cap', desc: 'Wearable mini grad cap paired with golden tassel.' },
    { level: 17, category: 'vibe', id: 'brew', name: 'Artisan Brew Dial Mode', desc: 'Adds Artisan Brew telemetry preset to the brass dial.' },
    { level: 18, category: 'prop', id: 'shelf_trophy', name: 'Campus Shelf Trophy', desc: 'Golden desk shelf cup honoring dedicated study hours.' },
    { level: 18, category: 'arcade', id: 'starlight', name: 'Arcade Starlight Flair', desc: 'Cosmetic starlight cabinet shimmer in Break Arcade.' },
  ];

  const unlockLevelOf = (id) => LEVEL_UNLOCKS.find((u) => u.id === id)?.level || 1;

  const PHOSPHOR_THEMES = {
    amber: { id: 'amber', name: 'Warm Amber', unlockLevel: 1, primary: '#FFBE55', glow: '#E09132', secondary: '#FFF3D1', screenTop: '#2D1D10', screenMid: '#1C120A', screenBot: '#120B06' },
    mint: { id: 'mint', name: 'Mint Green', unlockLevel: unlockLevelOf('mint'), primary: '#7CF2B8', glow: '#3EC987', secondary: '#E0FFF0', screenTop: '#0E291D', screenMid: '#0A1C14', screenBot: '#06110C' },
    coral: { id: 'coral', name: 'Warm Coral', unlockLevel: unlockLevelOf('coral'), primary: '#FF9678', glow: '#E05A40', secondary: '#FFE5DD', screenTop: '#2E1510', screenMid: '#1D0D0A', screenBot: '#130705' },
    ice: { id: 'ice', name: 'Ice Blue', unlockLevel: unlockLevelOf('ice'), primary: '#84D9FF', glow: '#4BA3DC', secondary: '#E5F7FF', screenTop: '#0E2233', screenMid: '#091622', screenBot: '#050C14' },
    paper: { id: 'paper', name: 'Paper White', unlockLevel: unlockLevelOf('paper'), primary: '#F5EFE4', glow: '#C4B9A9', secondary: '#FFFFFF', screenTop: '#27231E', screenMid: '#1A1713', screenBot: '#100E0B' },
  };

  const KIP_ACCESSORIES = {
    glasses: { id: 'glasses', name: 'Round Study Glasses', unlockLevel: unlockLevelOf('glasses'), desc: 'Wireframe study frames perched on Kip.' },
    headphones: { id: 'headphones', name: 'Lo-Fi Headphones', unlockLevel: unlockLevelOf('headphones'), desc: 'Cushioned warm-studio cans over the CRT bezel.' },
    grad_cap: { id: 'grad_cap', name: 'Mini Grad Cap', unlockLevel: unlockLevelOf('grad_cap'), desc: 'Tiny scholar cap worn proudly atop the shell.' },
  };

  const WINDOW_SCENES = {
    auto: { id: 'auto', name: 'Manual Weather Click', unlockLevel: 1 },
    shooting_stars: { id: 'shooting_stars', name: 'Shooting Stars Window', unlockLevel: unlockLevelOf('shooting_stars') },
    skyline_lights: { id: 'skyline_lights', name: 'City Skyline Lights', unlockLevel: unlockLevelOf('skyline_lights') },
  };

  const ARCADE_FLAIRS = {
    classic: { id: 'classic', name: 'Classic Amber CRT', unlockLevel: 1 },
    phosphor_mint: { id: 'phosphor_mint', name: 'Mint Phosphor Frame', unlockLevel: unlockLevelOf('phosphor_mint') },
    sunset_gold: { id: 'sunset_gold', name: 'Sunset Gold Frame', unlockLevel: unlockLevelOf('sunset_gold') },
    starlight: { id: 'starlight', name: 'Starlight Arcade Trim', unlockLevel: unlockLevelOf('starlight') },
  };

  const CELEBRATION_ANIMATIONS = [
    'confetti_burst',
    'victory_hop_tassel',
    'window_fireworks',
    'spotlight_fanfare',
  ];

  const EXPRESSION_CATALOG = [
    // Existing 11 faces
    'due_study',
    'chill_headphones',
    'exam_coffee',
    'urgent_sweat',
    'attendance_warn',
    'late_sleep',
    'wink',
    'surprised',
    'glitch',
    'love',
    'flustered',
    // 24 context-aware expressions
    'pomodoro_focus',
    'pomodoro_break',
    'pomodoro_done',
    'exam_crunch',
    'streak_fire',
    'victory_stars',
    'morning_yawn',
    'morning_bright',
    'afternoon_tea',
    'weekend_shades',
    'in_class_notes',
    'class_soon',
    'attendance_critical',
    'attendance_perfect',
    'gpa_honor',
    'caffeine_wired',
    'inbox_mail',
    'rainy_cozy',
    'starry_dream',
    'sunset_glow',
    'lamp_dark_glow',
    'deep_think',
    'dizzy_poke',
    'smug_coder',
    // 5 extra rare / celebration expressions (40 total)
    'level_up_party',
    'starry_eyed',
    'artisan_sip',
    'scholar_wink',
    'vibing_beats',
  ];

  function noDashes(str) {
    return String(str || '').replace(/[\u2014\u2013]/g, ', ');
  }

  function fillTemplate(tpl, vars = {}) {
    const out = String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => {
      const val = vars[k];
      return val !== undefined && val !== null && val !== '' ? String(val) : '';
    });
    return noDashes(out);
  }

  // Over 450 context-aware and interactive templates. Strictly ZERO em dashes or en dashes.
  const MESSAGE_BANK = {
    exam: [
      '{examTitle} is {examTag} away. Phosphor set to full exam focus.',
      '{examCourse} countdown: {examTag} left. Queue up active recall cards.',
      'Coffee warm, notes stacked, {examTitle} in {examTag}. We got this.',
      '{examTag} until {examTitle}. Past-quiz practice beats rereading slides.',
      'Running exam protocol for {examCourse}. {examTag} on the clock.',
      'Tassel aligned for {examTitle}. Spend 15 minutes drilling weak spots.',
      '{examTitle} is {examTag} out. Turn those due cards green.',
      'Study dial locked for {examCourse} ({examTag} remaining).',
      'Small warning: {examTitle} approaches in {examTag}. Pull a Study Hub sprint.',
      'Scanlines crisp, espresso hot. {examTag} left for {examTitle}.',
      'Locking distractions out until {examTitle} wraps in {examTag}.',
      'Remember to test yourself without peeking. {examTitle} is in {examTag}.',
      'Exam watch active: {examCourse} checkpoint hits in {examTag}.',
      'Two quick flashcard rounds now saves an all-nighter before {examTitle}.',
      '{examTitle} in {examTag}. Keep water nearby and pace your reps.',
      'Monitoring {examCourse}: {examTag} left to polish the tough formulas.',
      'One focused Pomodoro on {examCourse} builds momentum before {examTitle}.',
      'Treat {examTitle} like an open-book drill today: test without notes first.',
      'Weakest topics first while your energy is high for {examCourse}.',
      'Quiz yourself on {examCourse} diagrams and definitions ({examTag} out).',
    ],
    examTomorrow: [
      '{examTitle} lands within 24 hours! Run a calm final pass and sleep well.',
      'Final day before {examTitle}. Review high-yield summaries, not brand new chapters.',
      'Under 24h for {examCourse}: verify exam room, ID card, and calculator tonight.',
      'Light active recall beats late-night panic before {examTitle}.',
      'Tomorrow is game day for {examCourse}. One short quiz run, then protect your sleep.',
      'Exam horizon is right here: {examTitle} in {examTag}. Trust the reps you already logged.',
      'Pack your bag for {examCourse} early so tomorrow morning runs smooth.',
      'Last-mile clarity check for {examTitle}: focus on formulas and edge cases.',
    ],
    urgent: [
      '{urgentCount} deadline{urgentPlural} under 24h! Priority queue front and center.',
      'Heads up: {urgentTitle} is due inside 24 hours. Ship early, sleep happy.',
      'Crunch sensor blinking: {urgentCount} task{urgentPlural} due within a day.',
      'Less than 24h on {urgentTitle}. Finish the draft first, polish second.',
      'Alert pixels active! Knock out {urgentTitle} before midnight hits.',
      'Skipping perfection for completion today: {urgentCount} item{urgentPlural} under 24h.',
      'Telemetry check: {urgentTitle} wants submitting soon.',
      'Twenty-four hour buzzer! Open Moodle or Tasks and clear {urgentTitle}.',
      'One focused Pomodoro puts {urgentTitle} right in the done column.',
      'Warm CRT fan spinning fast: {urgentCount} urgent deadline{urgentPlural} waiting.',
      'Take a breath, open the brief for {urgentTitle}, and write step one.',
      'Close the extra tabs. {urgentCount} item{urgentPlural} under 24 hours.',
      'No last-minute Moodle upload roulette for {urgentTitle}.',
      'Submitting {urgentTitle} early earns instant peace of mind.',
      'High priority signal: {urgentCount} deadline{urgentPlural} inside 24h.',
      'Start a 25 minute timer and aim solely at {urgentTitle}.',
      'Check the Moodle file format and rubric on {urgentTitle} before hitting submit.',
      'Draft uploaded early beats a frantic upload at 11:58 PM.',
    ],
    due: [
      '{dueCards} card{duePlural} due in Study Hub. Feed me a review session!',
      'Memory decay check: {dueCards} card{duePlural} ready for spaced recall.',
      'Hit Start Review to clear {dueCards} waiting card{duePlural} cleanly.',
      'FSRS says {dueCards} card{duePlural} hit peak review timing right now.',
      'Even 10 cards puts a real dent in your {dueCards} queued reviews.',
      '{reviewedToday} reviewed today, {dueCards} still queued in Study Hub.',
      'Trade 5 minutes of scrolling for {dueCards} Study Hub card{duePlural}.',
      '{examDeckNote}',
      'Your brain remembers what it struggles to retrieve. {dueCards} cards waiting.',
      'Deck buffer holding {dueCards} review{duePlural}. Ready when you hit Start.',
      '{streakDays} day streak alive. Clear {dueCards} card{duePlural} to lock today in.',
      'Spacebar to reveal, 1 to 4 to rate. {dueCards} cards queued up.',
      'Quick recall sprint: {dueCards} card{duePlural} across {deckCount} decks.',
      'Keep future-you relaxed by clearing today\'s {dueCards} reviews now.',
      'Hot tip: short Study Hub bursts beat three-hour cram sessions.',
      'Warm phosphor is hungry for {dueCards} fresh Study Hub cards.',
      'Each card rated honestly makes tomorrow\'s FSRS schedule smarter.',
      'Clear 15 cards now, grab water, then finish the remaining {dueCards}.',
      'Active recall turns fragile reading into exam-ready memory.',
    ],
    attendance: [
      '{skipsLeft} skip{skipPlural} left in {attCourse} before the 25% cap. No gambling!',
      'Attendance radar on {attCourse}: {attPct}% absent ({skipsLeft} margin left).',
      'Guard those remaining {skipsLeft} class{skipClassPlural} in {attCourse}.',
      '25% rule watch: {attCourse} sits at {attPct}% right now.',
      'Show up for {attCourse} next session and keep that safety buffer intact.',
      '{attCourse} margin getting cozy: {skipsLeft} skip{skipPlural} remaining.',
      'Do not let a sleepy morning cost {attCourse}. {attPct}% logged so far.',
      'Friendly nudge: {attCourse} sits near {attPct}%. Pack your bag tonight.',
      'Save emergency absences for actual emergencies in {attCourse}.',
      'Attendance dial in amber zone for {attCourse} ({skipsLeft} skips left).',
      'Keep {attCourse} under 25% so exams stay stress-free.',
      'Note on the bezel says: do not tempt fate in {attCourse}.',
      'One tapped attendance scan beats filling out absence appeals later.',
      'Careful with {attCourse}: only {skipsLeft} buffer session{skipPlural} left.',
      'Green attendance wins semesters. Keep {attCourse} on track.',
      'Alarm set? {attCourse} at {attPct}% means every lecture counts now.',
      'Protect your {attCourse} seat by arriving 5 minutes ahead of roll call.',
    ],
    attendanceSafe: [
      'Clean attendance across the board! Zero cap stress this term.',
      'Attendance meters all green. Future-you appreciates the extra buffer.',
      'Showing up consistently keeps every course comfortably under the 25% cap.',
      'Healthy attendance record logged. Plenty of peace of mind this week.',
      'No red or amber attendance warnings. Keep that steady streak rolling.',
    ],
    classNext: [
      '{classCourse} starts {classCd} in {classLoc}. Grab your charger.',
      'Next room on deck: {classCourse} at {classLoc} ({classCd}).',
      'Campus pulse: {classCourse} begins {classCd}. Room {classLoc}.',
      'Leave five minutes early for {classLoc} before {classCourse} starts.',
      '{classStatusLine}',
      'Timetable says {classCourse} in {classLoc}. Water bottle packed?',
      'Queue up notes for {classCourse} ({classLoc}, {classCd}).',
      'Quick corridor check: head toward {classLoc} soon.',
      '{classCourse} coming up {classCd} at {classLoc}.',
      'Timetable locked: {classCourse} in {classLoc}.',
      'Skim last week\'s {classCourse} slides before walking into {classLoc}.',
      'Check if {classCourse} has a lab brief open in Moodle before {classCd}.',
    ],
    classInProgress: [
      '{classCourse} is live right now in {classLoc}. Eyes on the lecture!',
      'Session active: {classCourse} in {classLoc} ({classCd}). Jot key takeaways.',
      'While {classCourse} runs in {classLoc}, flag tricky concepts for flashcards later.',
      'In class now: {classCourse} at {classLoc}. One question asked beats two hours confused.',
      'Stay locked into {classCourse} ({classLoc}). Check Pomodoro after class wraps.',
      'Lecture telemetry live for {classCourse}. Capture examples while they are fresh.',
    ],
    classDone: [
      'Classes done for today! Perfect window for a light review or rest.',
      'Timetable clear for the rest of today. Next up: {soonestLabel}.',
      'Zero classes left today. Unplug for a bit or knock out one small task.',
      'Campus lecture load finished for today. Enjoy the evening calm.',
      'All today\'s rooms cleared. Tomorrow brings {soonestLabel}.',
      'Shift complete on campus! Desk lamp on for solo study only.',
      'Today\'s classes wrapped. Check deadlines once, then breathe.',
      'Building rush behind you for today. Lo-fi studio hours unlocked.',
      'No more bells today. Ideal slot for one short Pomodoro or a walk.',
      'Campus done for the day. Review one lecture summary before it fades.',
    ],
    lateNight: [
      'Past {hourLabel}. Finish one quick card and get some proper sleep.',
      'Midnight phosphor dimmed. Sleep consolidates memory better than cramming.',
      'Way past {hourLabel}! Your brain files today\'s studying during REM sleep.',
      'Low-power screensaver mode: step away from the desk soon.',
      'Tomorrow\'s lecture hurts less if you log off before {nextHourLabel}.',
      'Even a vintage CRT needs standby time after {hourLabel}.',
      'Save drafts to Moodle, close your eyes, hit fresh tomorrow.',
      'Screensaver Zzz bouncing softly. Last sip of water, then rest.',
      'Late-night campus hours! Wrap this tab and recharge.',
      'Reminder at {hourLabel}: tired errors take twice as long to fix in daylight.',
      'Dim the lamp cord and shut down for tonight.',
      'Study tomorrow, rest tonight. Your FSRS intervals can wait until morning.',
      'Sleep debt collects interest faster than any course. Power down soon.',
      'Phosphor cooling down for {hourLabel}. Save your work and rest your eyes.',
    ],
    morningEarly: [
      'Good morning! Fresh boot on campus hours and crisp coffee vibes.',
      'Early studio session unlocked. Knock out one hard task before noon.',
      'Morning light across the desk! Quick check of Today view sets the pace.',
      'First hour of the day is gold for clear thinking and clean code.',
      'Booting morning checklist: water, timetable check, and 10 Study Hub cards.',
      'Quiet morning desk before the campus rush starts. Make it count.',
      'Top of the morning! Start with a short Pomodoro to break inertia.',
      'Sun is up over Isa Town. Smooth pace wins the whole day.',
    ],
    afternoonSlump: [
      'Afternoon cruise hours. Stand up, stretch for 30 seconds, sip some water.',
      'Midday check: switch to active practice if reading feels heavy.',
      'Post-lunch fog? A 15 minute sprint timer gets momentum moving again.',
      'Keep afternoon energy steady: small wins beat giant intimidating to-do lists.',
      'Halfway through {dayName}. Knock out one quick Moodle check and keep rolling.',
      'Change the desk vibe or window weather if afternoon focus dips.',
    ],
    weekend: [
      'Weekend pace on {dayName}! Light maintenance review keeps Monday calm.',
      'Weekend window: 20 minutes of spaced recall now saves Sunday night.',
      'Sunglasses on for {dayName}. Rest well and chip away at one small goal.',
      'Weekend studio hours: zero lecture rush, pure self-paced progress.',
      'Enjoy the {dayName} breather! Maybe organize next week\'s Tasks in 3 minutes.',
      'Chill {dayName} energy. Keep your Study Hub streak alive with 5 quick cards.',
      'Weekend check-in: clear your desk, queue a lo-fi playlist, and coast.',
    ],
    pomodoroFocus: [
      'Focus timer running ({pomoTime} left). Single-task mode on {pomoLabel}!',
      'Pomodoro Cycle {pomoCycle} of {pomoTotalCycles}: {pomoTime} remaining. Stay locked in.',
      'Red timer ticking cleanly. Ignore side quests until {pomoTime} hits zero.',
      'Deep work clock active: {pomoTime} left on {pomoLabel}. You are doing great.',
      'No tab-hopping during Cycle {pomoCycle}! Keep going for {pomoTime}.',
      'Watch the red border tick down ({pomoTime}). Break reward is waiting ahead.',
      'Laser phosphor on {pomoLabel}. {pomoTime} of pure uninterrupted focus.',
      'One minute at a time: {pomoTime} left in this study block.',
      'Phones face down, terminal amber warm. {pomoTime} left on Cycle {pomoCycle}.',
      'Stay steady with {pomoLabel}. Break unlocks automatically when {pomoTime} finishes.',
    ],
    pomodoroBreak: [
      'Green break timer active ({pomoTime} left). Step away from the screen and stretch!',
      'Break earned! Unclench your jaw, blink slowly, sip water ({pomoTime} left).',
      'Pomodoro break running ({pomoTime}). Rest your eyes on something far away.',
      'Green ring ticking gently. Breathe easy for {pomoTime} before Cycle {pomoCycle}.',
      'Great sprint! Enjoy {pomoTime} of guilt-free cooldown.',
      'Refill the mug or walk around the room. {pomoTime} break left.',
      'Recovery makes the next focus block sharper. Relax for {pomoTime}.',
      'Screen break in progress ({pomoTime}). Let your brain file what you just learned.',
    ],
    pomodoroComplete: [
      'Pomodoro sprint complete! +25 Kip XP logged for solid focus.',
      'Timer wrapped cleanly! Take a bow and log what you accomplished.',
      'Full cycle done! Consistent sprints build massive semester results.',
      'Bell rung! Your focus muscle just got noticeably stronger.',
      'Sprint finished! Check off a task or start another cycle when ready.',
    ],
    streakFire: [
      '{streakDays} day study streak blazing! Keep that chain unbroken today.',
      'Streak meter hot at {streakDays} days! Consistency outperforms cramming every time.',
      '{streakDays} days straight in Study Hub. Your future self owes you coffee.',
      'Don\'t break the {streakDays} day streak! Even 5 fast cards counts.',
      'Phosphor glowing bright for your {streakDays} day streak!',
      'Momentum check: {streakDays} consecutive study days locked into FSRS.',
    ],
    highGpa: [
      'Dean-list energy spotted ({gpa} GPA)! Keep those clean habits sharp.',
      'Strong {gpa} GPA on the board. Stay steady and enjoy the process.',
      'Honor roll vibes ({gpa} GPA)! Don\'t forget to celebrate small milestones too.',
      'Academic telemetry looking crisp at {gpa}. Keep protecting your sleep and focus.',
      'Look at that {gpa} GPA! Structured notes and early drafts clearly pay off.',
    ],
    inboxUnread: [
      '{unreadCount} unread Moodle message{unreadPlural} waiting in Inbox.',
      'Mail light blinking: {unreadCount} unread message{unreadPlural} from campus.',
      'Pop into Moodle Inbox to clear {unreadCount} unread update{unreadPlural}.',
      'Don\'t miss a teammate or lecturer note: {unreadCount} unread in Inbox.',
      'Envelope icon lit up! {unreadCount} Moodle conversation{unreadPlural} waiting.',
    ],
    allTasksDone: [
      'Tasks list is spotless! Zero pending todos on your plate.',
      'Every task checked off! That clean list feels incredible.',
      'Zero pending items in Tasks. Take a moment to enjoy the clean slate.',
      'Task queue cleared! Add tomorrow\'s top priority whenever you are ready.',
      'Completed {completedToday} task{completedPlural} already! Clean desk energy.',
    ],
    chill: [
      'Zero due tasks, zero overdue cards. Pure chill mode.',
      'Desk tidy, espresso warm, deadlines under control. Rare peace achieved.',
      'Caught up across Moodle and Study Hub! Vibe mode authorized.',
      'Clean queue, safe attendance, steady GPA. Enjoy the quiet.',
      'Nothing burning on the syllabus today. Try spinning the lo-fi dial.',
      'All caught up! Maybe pull a quick future preview or just relax.',
      'Coast mode engaged. PolyKit is keeping an eye on your portals.',
      'Smooth sailing this evening. Click around the desk props if bored.',
      'Dashboard green across the board. You earned an easy break.',
      'Zero fires on Moodle today. Rare campus unicorn moment.',
      'Phosphor humming happily with zero overdue work in sight.',
      'Free evening unlocked! Spin the cassette deck or check tomorrow\'s room.',
      'Everything synced and calm. Maybe test a quick 15m Pomodoro just for fun.',
      'Quiet telemetry today. Good moment to tidy up offline course notes.',
    ],
    screen: [
      'Stop poking the CRT glass! Scanlines bruise easily.',
      'Telemetry check: still handsome, still phosphor amber.',
      'Hey! Fingerprints mess up my clean studio aesthetics.',
      'You tap me more than you tap Moodle Refresh.',
      'Careful, poke again and I\'ll leak static across Today view.',
      'Beep! Focus energy transferred (+0.1% productivity).',
      'Why poke the monitor when Start Review is right over there?',
      'Boop registered on Pin 4. Everything inside still runs on espresso.',
      'If poking earned GPA points, you\'d have a 4.0 already.',
      'Degauss coil twitching! My eyebrows just did a backflip.',
      'Yes, I am aware I look cooler than an owl.',
      'Tap tap. Still tracking {dueCards} queued cards for you.',
      'CRT shell check: 100% terracotta, 0% clip art.',
      'I heard clicking the brass dial changes the whole mood.',
      'Wait until you pull the brass lamp chain on my left.',
      'I\'m Kip, your desktop phosphor buddy. Now go crush one task!',
      'Glass temperature: pleasantly warm. Motivation levels: rising.',
      'Did you know the top-right Pomodoro button tracks focus and breaks?',
    ],
    screenStreak: [
      'Okay, {streak} pokes in a row. Are we studying or playing rhythm games?',
      'Poke #{streak}: phosphor getting dizzy. Stop!',
      'At {streak} pokes, legally I get to assign you 5 extra flashcards.',
      'Serial glass-tapper spotted ({streak}x)! Go pet the espresso mug instead.',
      'Degausser overheating from {streak} rapid pokes! Take a breather!',
      'Whoa, {streak} taps! My CRT beam is spinning in spirals now!',
    ],
    dial_study: [
      'Dial clicked to Study Mode. Clean focus beams enabled.',
      'Brass dial snapped to Study. Zero fluff, steady pace.',
      'Deep work preset active. Let\'s clear a few cards.',
      'Study frequency tuned in. Check Next Class on the right.',
      'Crisp phosphor mode ready for problem sets.',
    ],
    dial_lofi: [
      'Dial set to Lo-Fi Groove. Chill beats mode active.',
      'Tuned to 85 BPM study radio. Shoulders drop, focus stays.',
      'Lo-Fi Groove dialed in. Warm glow + steady tape reels.',
      'Cassette warmth engaged. Easy rhythm for long readings.',
      'Groove preset active. Keep that steady pace going.',
    ],
    dial_caffeine: [
      'Dial cranked to Caffeine Boost! Maximum karak velocity.',
      'Espresso overdrive engaged. Steam levels nominal.',
      'Caffeine preset locked. Time to sprint through a Study Hub queue.',
      'Double shot telemetry online! Blink rate optional.',
      'High-octane studio dial! Remember to drink actual water too.',
    ],
    lamp_on: [
      'Desk lamp clicked on. Warm studio beam restored.',
      'Brass shade illuminated. Classic late-night desk atmosphere.',
      'Lamp pull-chain clicked! Cozy amber cone lighting the desk.',
      'Lights up! Reading glasses optional now.',
      'Warm 2700K glow restored across the cutting mat.',
    ],
    lamp_off: [
      'Lamp pulled off. Pure amber CRT glow in the dark.',
      'Lights dimmed! Just the phosphor screen and night window left.',
      'Ambient dark mode! Monitor screen shining extra bright.',
      'Lamp chain pulled off. Late-night terminal immersion activated.',
      'Cozy shadow mode engaged. Look at that window sky.',
    ],
    mug: [
      'Hot karak tea / espresso refilled. Steam rising.',
      'Tapped the stoneware mug. Fresh warmth for another 20 minutes.',
      'Caffeine fuel gauge topped off! Mind those late-evening sips.',
      'Clink! Nothing powers lab work like a hot cup.',
      'Warm spice aroma simulated across the desk pad.',
      'Sip check: stay hydrated alongside the coffee too.',
      'Mug rotated slightly. Extra steam swirl unlocked.',
      'Official campus survival gear: one trusty desk mug.',
      'Fresh cardamom and tea notes swirling from the mug.',
    ],
    speaker_on: [
      'Cassette reels spinning! Analog lo-fi warmth online.',
      'Speaker clicked on. Warm tape hiss and gentle study hum.',
      'Tape deck rolling! Zero ads, zero vocal distractions.',
      'Lo-fi deck humming nicely beside the monitor.',
      'Magnetic tape engaged. Set your Study Hub timer and coast.',
    ],
    speaker_off: [
      'Cassette deck paused. Pure quiet library mode.',
      'Speaker muted. Silent focus for dense exam reading.',
      'Reels stopped cleanly. Just rain or stars outside now.',
      'Silence mode engaged. Great for practice timed exams.',
      'Tape paused. Click again whenever you want the groove back.',
    ],
    window_rain: [
      'Window switched to evening rain. Instant lo-fi atmosphere.',
      'Soft rain streaks on the glass outside the study corner.',
      'Rare rain evening mood! Cozy indoor desk vibes maxed.',
      'Raindrops pattering outside while you knock out flashcards.',
    ],
    window_stars: [
      'Window switched to clear starry night over Isa Town.',
      'Crescent moon & constellations twinkling through the glass.',
      'Clear night sky unlocked. Quiet studio vibes.',
      'Look at those stars. Clean skies, clean Study Hub queue.',
    ],
    window_sunset: [
      'Window switched to a golden-hour horizon.',
      'Warm terracotta sunset bleeding across the desk mat.',
      'Evening dusk sky! Best hour of the day to finish tasks.',
      'Amber sunset outside matching the CRT glow inside.',
    ],
    notes: [
      'Sticky note: Use Spacebar in Study Hub to reveal, 1 to 4 to rate.',
      'Sticky note: Link an exam in Tasks to unlock smart FSRS exam pacing.',
      `Sticky note: ${root.PolyKitPlatform?.formatShortcut ? root.PolyKitPlatform.formatShortcut('Mod+K') : 'Ctrl+K'} opens Spotlight search across offline course slides!`,
      'Sticky note: Check your absence limit before skipping!',
      'Sticky note: Click diagrams in Drag-onto-Image questions to zoom in.',
      `Sticky note: You can ${root.PolyKitPlatform?.isMac?.() ? '⌘' : 'Ctrl'}+Click decks or hit Select to merge them.`,
      'Sticky note: Export decks as .polydeck bundles to share with classmates.',
      'Sticky note: 10 minutes of daily review beats 3 hours of weekend panic.',
      `Sticky note: Press ${root.PolyKitPlatform?.formatShortcut ? root.PolyKitPlatform.formatShortcut('Mod+Shift+P') : 'Ctrl+Shift+P'} (or click the tomato icon) for Pomodoro!`,
      'Sticky note: Hover the top-right refresh icon to see sync timestamps.',
      'Sticky note: Sync a course in Moodle Hub to index its slides offline.',
    ],
    tassel: [
      'Golden tassel flicked! Eye on graduation day.',
      'Careful with the tassel! Still earning those credits one week at a time.',
      'Grad cap charm swinging proudly on the bezel.',
      'Future Degree Roadmap milestone says hello!',
      'Tassel shimmer! Every completed task nudges that tassel closer.',
      'Left-to-right tassel flip dreams start in today\'s study queue.',
      'Tiny brass button keeping the graduation cap tassel anchored cleanly.',
      'One semester closer to flipping this tassel for real!',
    ],
    dial_synth: [
      'Dial tuned to Midnight Synth. Late-hour analog neon clarity engaged.',
      'Midnight Synth preset glowing smoothly. Let the study rhythms roll.',
      'Clean synth harmonics active across the studio desk!',
    ],
    dial_brew: [
      'Artisan Brew frequency locked! Golden crema energy for marathon focus.',
      'Dial set to Artisan Brew. Roasted notes and crisp concentration.',
      'Studio kettle humming at peak temperature. Artisan Brew active!',
    ],
    window_shooting_stars: [
      'Look out the window: shooting stars crossing clear Isa Town night skies!',
      'Meteor trails across the evening glass! Make a GPA wish.',
      'Bonus night window active: quiet shooting stars overhead.',
    ],
    window_skyline_lights: [
      'City skyline lights twinkling in the distance while you focus.',
      'Studio window set to glowing midnight city skyline.',
      'Distant warm towers sparkling across the night horizon.',
    ],
    levelUp: [
      'Level up! Reached Level {newLevel} ({rankTitle}). Unlocked: {unlockedText}!',
      'Firmware upgraded to Lv. {newLevel} ({rankTitle})! New studio perk: {unlockedText}.',
      'Kip sparkles at Lv. {newLevel} ({rankTitle})! Just unlocked: {unlockedText}!',
      'Celebration telemetry online: Welcome to Level {newLevel} ({rankTitle})! Added {unlockedText}.',
      'Sparkling CRT confetti! Lv. {newLevel} ({rankTitle}) brings {unlockedText} to the desk.',
      'Milestone ping: Level {newLevel} ({rankTitle}) unlocked! Check out {unlockedText}.',
      'Fresh studio shine at Level {newLevel} ({rankTitle})! Now featuring {unlockedText}.',
      'Look at the desk upgrade for Lv. {newLevel} ({rankTitle}): {unlockedText}!',
      'Power surge of progress! Level {newLevel} ({rankTitle}) unlocks {unlockedText}.',
      'Kip is doing a victory hop! Level {newLevel} ({rankTitle}) rewarded you with {unlockedText}.',
    ],
    customizeWelcome: [
      'Welcome to Kip\'s dressing room! Toggle an accessory or phosphor shade to preview live.',
      'Studio mirror calibrated, {rankTitle}! Let us pick today\'s desk fit.',
      'Wardrobe lights on! Mix CRT colors, accessories, and window views on the left.',
      'Fitting room telemetry green. Ready for a fresh phosphor glow or scholar gear?',
    ],
    customizePreviewPoke: [
      'Careful with the fresh CRT polish! Leave a smudge and you owe me an espresso.',
      'Live preview looking crisp! Ready to wear this look back on Today.',
      'Spinning in the studio mirror. Solid outfit choice, {rankTitle}.',
    ],
    customizeReset: [
      'Fresh factory Warm Amber look restored! Simple, classic, and lecture-ready.',
      'Back to Day 1 studio essentials: classic amber bezel and zero clutter.',
    ],
  };

  // Kip's second batch of lines, added to the pools above; new pools start here.
  const MORE_LINES = {
    urgent: [
      '{urgentTitle} is tapping on my screen. Let\'s answer it before it gets louder.',
      'I dimmed the drama. {urgentTitle} brought its own.',
      'Red alert, but make it cozy: {urgentTitle} needs you first.',
      'My antenna is picking up panic from {urgentTitle}. Open it, even for five minutes.',
      'Future you just sent a message. It says start {urgentTitle} now.',
      '{urgentCount} deadline{urgentPlural} on the dial. One channel at a time.',
      'Ugly first draft of {urgentTitle} beats a beautiful blank page.',
      'I would do {urgentTitle} myself, but I am a television.',
    ],
    due: [
      '{dueCards} card{duePlural} are pacing around in the lobby. Let them in.',
      'Your memory called. It wants {dueCards} quick rep{duePlural}.',
      '{dueCards} card{duePlural} due. I rehearsed them all and remember none.',
      'Flip a card, any card. I promise no magic tricks, just {dueCards} of them.',
      'The forgetting curve is sharpening its pencil. {dueCards} card{duePlural} can stop it.',
      'Snack sized mission: {dueCards} card{duePlural}. You have had longer scroll sessions.',
      'If each card were a popcorn kernel, we\'d have {dueCards} to pop.',
    ],
    exam: [
      '{examTitle} in {examTag}. I have cancelled my reruns for this.',
      'The {examCourse} season finale airs in {examTag}. Let\'s not miss your lines.',
      'Plot twist: {examTitle} is closer than it looks. {examTag} to go.',
      'I am wearing my serious face for {examCourse}. It is the same face. Still.',
      '{examTag} until {examTitle}. Explain one topic to me like I am a toaster.',
      'Past papers are spoilers for {examTitle}. Watch them all.',
    ],
    examTomorrow: [
      '{examTitle} is basically tomorrow. Pack your bag now and thank yourself later.',
      'You know more {examCourse} than the panic is letting you believe.',
      'Final episode before {examTitle}: light review, real food, actual sleep.',
      'I will keep watch tonight. You go recharge before {examTitle}.',
      'No new topics now. Polish the ones you own and walk in calm.',
    ],
    classNext: [
      'Coming up next on PolyKit TV: {classCourse}, {classCd}.',
      '{classCourse} is {classCd}. Time to find your shoes.',
      'Destination {classLoc}. Departure: very soon-ish, {classCd}.',
      '{classCourse} is warming up. Bring water and your best listening face.',
      'Do you have a pen? {classCourse} starts {classCd} and I cannot lend you one.',
    ],
    classInProgress: [
      'Shh. {classCourse} is on air. I\'m on mute.',
      'You\'re in {classCourse}. Write the part they say twice.',
      'If you\'re reading this in {classCourse}, eyes front. I\'ll be here.',
      'Live broadcast from {classLoc}. Catch the good quotes.',
    ],
    classDone: [
      'Classes wrapped. Roll the credits and find a snack.',
      'No more lectures today. Your brain may now loosen its tie.',
      'School\'s off air. Five quiet minutes before the next thing?',
      'You showed up today. That counts, and I counted it.',
    ],
    lateNight: [
      'It is {hourLabel}. Even my pixels are yawning.',
      'Late show edition. One more thing, then lights out, deal?',
      'Nothing good gets typed after {hourLabel}. Some of it gets submitted though.',
      'I switched to night voice. Whispering: go to bed.',
      'Your pillow has filed a missing person report.',
      'Owls think this is a bit much.',
      'Sleep saves your work to memory. Very high tech. Try it.',
    ],
    morningEarly: [
      'Good morning! I warmed up my tubes just for you.',
      'Early bird detected. I am the early television.',
      'Breakfast first, heroics second.',
      'The day is unwritten. Let\'s start with a short line.',
      'Stretch, sip, then one small win before the world wakes up.',
    ],
    afternoonSlump: [
      'Afternoon static detected. Stand up and shake it off.',
      'This is the sleepy hour. A short walk beats a long stare.',
      'Water, window, then one tiny task. In that order.',
      'Your focus went for a coffee. Go fetch it.',
    ],
    weekend: [
      '{dayName} programming: low stakes, high snacks.',
      'Weekend mode. I allow one productive thing and then nonsense.',
      'No alarms, just vibes and maybe three flashcards.',
      'It\'s {dayName}. Rest is on the syllabus.',
      'A tidy hour now buys a guilt free evening.',
    ],
    pomodoroFocus: [
      'Focus is on air. {pomoTime} left, no commercials.',
      'I\'m guarding the door for {pomoTime}. Your phone can wait outside.',
      'One thing, one timer, one very supportive TV.',
      'Cycle {pomoCycle} rolling. You\'re doing the thing!',
      'Don\'t look at me, look at the work. Flattering, though.',
      '{pomoTime} of quiet magic. I\'ll hum softly.',
    ],
    pomodoroBreak: [
      'Intermission! Go see something further away than this screen.',
      'Break time. Unclench your jaw, I saw that.',
      'Shoulders down, water up, eyes out the window.',
      'You earned this pause. Do not spend it on email.',
      'Stand up like a dramatic movie character.',
    ],
    pomodoroComplete: [
      'And that\'s a wrap! Standing ovation from one very small audience.',
      'Sprint complete. I\'d clap but I have no hands on this model.',
      'You finished it. Frame this moment, or just stretch.',
      'Timer done, legend status: pending one glass of water.',
    ],
    streakFire: [
      '{streakDays} days running. This show got renewed.',
      'Your streak is {streakDays} days old. It can almost walk.',
      '{streakDays} days! I\'m telling the lamp.',
      'Don\'t let the {streakDays} day streak see you looking tired. Keep it going.',
    ],
    inboxUnread: [
      'You\'ve got mail. {unreadCount} unread, zero carrier pigeons.',
      '{unreadCount} message{unreadPlural} waiting. One might say the deadline moved. Might.',
      'Someone wants you. {unreadCount} of them, possibly the same person.',
    ],
    allTasksDone: [
      'Empty list! I don\'t know what to do with my antenna.',
      'All tasks done. Please act smug for at least ten seconds.',
      'Zero left. This is the rarest broadcast I\'ve ever aired.',
      'Clean sweep. Go touch some grass, then tell me about it.',
    ],
    chill: [
      'Just me, the lamp and your excellent potential.',
      'I practiced looking busy. How did I do?',
      'Nothing urgent on any channel. Suspicious. Lovely.',
      'Fun fact: I was built without a snooze button.',
      'I like it when you drop by. The plant barely talks.',
      'My warranty expired but my enthusiasm did not.',
      'If you need me, I\'ll be buffering quietly.',
      'Today\'s forecast: scattered notes with a chance of brilliance.',
      'Small steps still move the plot forward.',
      'I tried counting my scanlines. Lost my place at twelve.',
      'You don\'t have to feel ready to start.',
      'Somewhere a future you is very grateful. Give them a reason.',
    ],
    screen: [
      'Boop received. Signal strength: affectionate.',
      'That\'s my face you\'re poking.',
      'Please don\'t adjust your set. I\'m like this.',
      'Yes? I was in the middle of being adorable.',
      'You tapped the glass. The fish left in 1987.',
      'Changing channel... it\'s still me.',
      'Fingerprint saved to my heart, not to any database.',
    ],
    screenStreak: [
      'Okay, we\'re officially playing a game now.',
      'Keep poking and I\'ll demand a contract.',
      '{streak} pokes. Is this studying? It is not.',
      'I\'m getting dizzy in standard definition.',
    ],
    mug: [
      'This mug is emotionally load bearing.',
      'Sip responsibly. I can\'t, I have a screen.',
      'Karak level: heroic.',
      'Refill check. A sip of water counts too.',
    ],
    lamp_on: [
      'Lights up! The set looks expensive now.',
      'Much better. I can see my good side.',
    ],
    lamp_off: [
      'Cinema mode. Please hold your popcorn.',
      'Dark desk, glowing me. Very mysterious.',
    ],
    window_rain: [
      'Rain on the glass, and us inside with snacks. Ideal.',
      'Perfect weather to stay in and finish one thing.',
    ],
    window_stars: [
      'The stars stayed up with us. Nice of them.',
      'Make a wish. Mine is for stronger reception.',
    ],
    window_sunset: [
      'Golden hour. Even the to-do list looks pretty.',
      'The sky is wrapping up its shift. Yours can soon.',
    ],
    monday: [
      'Monday, again. I ran a diagnostic and it\'s not your fault.',
      'New week, fresh tape. Record something good.',
      'Monday pilot episode. Start small and keep the ratings up.',
      'Pick three wins for the week. I\'ll hold them for you.',
    ],
    friday: [
      'Friday! Close one loop before the weekend swallows it.',
      'Almost weekend. Future you wants a clean desk on Sunday night.',
      'Friday energy: high hopes, low battery. Still counts.',
      'Wrap up one thing and leave the week like a pro.',
    ],
    tasksMomentum: [
      '{completedToday} task{completedPlural} ticked off. The list is getting nervous.',
      'Look at you, {completedToday} down. Next contestant, please.',
      'Checkbox count: {completedToday}. That little click never gets old.',
      'Momentum detected. Ride it before it notices.',
    ],
    reviewedGood: [
      '{reviewedToday} cards reviewed and a clear queue. Magnificent.',
      'Queue empty after {reviewedToday} reps. Your brain is glowing a bit.',
      '{reviewedToday} cards! Go brag to someone with patience.',
      'All reviews cleared. I\'d frame your {reviewedToday} if I had a wall.',
    ],
  };
  for (const [key, lines] of Object.entries(MORE_LINES)) MESSAGE_BANK[key] = [...(MESSAGE_BANK[key] || []), ...lines];

  const CUSTOMIZE_DIALOGUES = {
    theme: {
      amber: [
        'Warm Amber glow engaged! Classic cozy terminal warmth never goes out of style.',
        'Back to signature Warm Amber phosphor. Feels like home.',
      ],
      mint: [
        'Mint Green phosphor active! Clean retro mainframe vibes for sharp focus.',
        'Green tube glow looks electric! Syntax highlighting is jealous right now.',
      ],
      coral: [
        'Warm Coral CRT lit up! Like studying beside a late golden sunset.',
        'Coral beam looking bold and cozy across the bezel.',
      ],
      ice: [
        'Ice Blue phosphor active! Cool arctic clarity for intense exam prep.',
        'Switched to Ice Blue glass. Feeling calm, collected, and crystal clear.',
      ],
      paper: [
        'Paper White monochrome! High-clarity contrast like fresh lecture notes.',
        'Crisp Paper White phosphor engaged. Easy on the eyes for long sessions.',
      ],
    },
    accessory_on: {
      glasses: [
        'Round Study Glasses perched on the bezel! Focus sharpens and typos tremble.',
        'Frames on! Instantly +12% wiser during past paper reviews.',
      ],
      headphones: [
        'Lo-Fi Studio Headphones on! Campus bustle fades into warm analog beats.',
        'Cushions comfortably seated. Ready to lock into deep flow mode.',
      ],
      grad_cap: [
        'Mini Grad Cap worn proudly! Straight into future graduate scholar energy.',
        'Golden tassel adjusted cleanly atop the CRT! Finals stand no chance.',
      ],
    },
    accessory_off: {
      glasses: [
        'Glasses folded cleanly beside the mug. Resting my screen optics for a minute.',
      ],
      headphones: [
        'Headphones resting off-ear so I can catch your keyboard clicks and studio rain.',
      ],
      grad_cap: [
        'Mini Grad Cap tucked safely on the shelf. Casual desk fit activated.',
      ],
    },
    scene: {
      auto: [
        'Window returned to manual weather mode. Click the glass on Today anytime!',
      ],
      shooting_stars: [
        'Shooting Stars framed outside the glass! Make a wish for smooth grading.',
      ],
      skyline_lights: [
        'Evening campus skyline twinkling softly past the study window.',
      ],
    },
    flair: {
      classic: [
        'Break Arcade cabinet dressed in Classic Amber CRT trim.',
      ],
      phosphor_mint: [
        'Mint Phosphor frame equipped for your next Pomodoro arcade break!',
      ],
      sunset_gold: [
        'Sunset Gold arcade bezel gleaming! Almost makes me want a quick game now.',
      ],
      starlight: [
        'Starlight Arcade Trim active! Prestige sparkle locked onto every mini-game.',
      ],
    },
  };


  const api = { STORAGE_KEY, KIP_CUSTOM_STORAGE_KEY, KIP_CELEBRATED_LEVEL_KEY, BASE_VIBES, VIBES, BASE_WEATHERS, WEATHERS, POKE_FACES, VIBE_LABELS, PROGRESSION_TITLES, PHOSPHOR_THEMES, KIP_ACCESSORIES, WINDOW_SCENES, ARCADE_FLAIRS, LEVEL_UNLOCKS, unlockLevelOf, CELEBRATION_ANIMATIONS, EXPRESSION_CATALOG, noDashes, fillTemplate, MESSAGE_BANK, CUSTOMIZE_DIALOGUES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipData = api;
})(typeof window !== 'undefined' ? window : globalThis);
