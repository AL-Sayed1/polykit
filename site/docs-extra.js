'use strict';

// What the website's docs say and the app's own Help does not: Help in the app never names an addon. The builder adds
// this to the pages of the release it shows, so it goes live with a push to main and stays through later releases.
//
//   sections: added to a page, after the section `after` names (at the end when that one is gone)
//   notes: added to the end of one section (left out when that one is gone)

const GOOGLE_POLICY = 'https://developers.google.com/terms/api-services-user-data-policy';

/** The privacy policy Google asks PolyKit Sync for. Its address is in the Google project: docs/privacy.html stays. */
const POLYKIT_SYNC = {
  id: 'polykit-sync',
  title: 'PolyKit Sync and your Google account',
  blocks: [
    ['p', 'PolyKit Sync is an optional addon. If you sign in with Google, it keeps a copy of your notes, flashcards, study progress, practice exam results, tasks, starred assignments, Today page, imported calendars, documents you read with their highlights, and Kip\'s level and looks, with the pictures and files in them, in a hidden folder in your own Google Drive that no other app can use. PolyKit Sync can\'t see your other files. If a school or company runs your Google account, it may be able to see what is in it.'],
    ['p', 'You choose what syncs in PolyKit Sync\'s settings, with a switch for each. Your PolyKit settings, theme and shortcuts are copied only if you switch that on. What was copied before you switched something off stays in the copy until you delete it.'],
    ['p', 'An imported calendar is copied with its address. If that address is a private one, anyone who has it can read the calendar, so treat it like a key. Documents are copied as whole files, and stay in the copy until you delete it.'],
    ['p', 'If you switch on Addons, the copy also holds which addons you have, which of them you are signed in to, their settings and what they saved on your computer. Depending on the addon, that can include grades, a username or other people\'s names. You can switch off any addon you want to leave out. Passwords and other saved sign-ins are never copied.'],
    ['p', 'It also reads your account\'s email address, to show which account is connected, and saves each computer\'s name, so you can tell them apart.'],
    ['p', 'PolyKit has no server, so your data goes only between your computers and your Google Drive. We never see it, sell it, share it, or use it for ads or to train AI. Google stores the copy under [its own privacy policy](https://policies.google.com/privacy).'],
    ['p', 'Your Google sign-in stays on your computer. Passwords and other saved sign-ins are never synced.'],
    ['p', 'The copy stays in your Drive until you delete it. Things you delete in PolyKit are cleared from the copy after 30 days, the next time it syncs. In the addon you can disconnect a computer or delete the whole copy at any time, and what\'s on your computers stays there. Removing PolyKit Sync under **Manage apps** in Google Drive\'s settings deletes the copy too.'],
    ['p', `PolyKit Sync follows the [Google API Services User Data Policy](${GOOGLE_POLICY}), including its Limited Use rules. Questions? [Open an issue on GitHub](https://github.com/AL-Sayed1/polykit/issues).`],
  ],
};

module.exports = {
  sections: [{ page: 'privacy', after: 'sign-ins', section: POLYKIT_SYNC }],
  notes: [{
    page: 'privacy',
    section: 'local',
    block: ['note', 'The optional PolyKit Sync addon keeps a copy in your own Google Drive, only if you sign in to it. See [[privacy#polykit-sync|PolyKit Sync and your Google account]].', 'If you choose to sync'],
  }],
};
