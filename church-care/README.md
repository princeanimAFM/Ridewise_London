# Church Care Tracker

A separate web app for The AFM Church (not part of AFM HUB): visitor welcome, follow-up by group leaders,
group attendance, an "away" list and prayer requests, with the overseeing pastor seeing everything.

| Page | Who | What |
|---|---|---|
| `index.html` | Visitors (the QR code opens this) | AFM HUB download, web app and church website links; welcome form; prayer request form. No login. |
| `team.html` | Pastor, welcome team, group leaders | Sign in with email. Overview, visitors, groups, away list, prayer requests. Can be added to the phone's home screen. |

## Look and wording

Styled like theafmchurch.org and the AFM HUB app (Church Blue & White, Playfair Display and Montserrat, the church
wordmark and JESUS seal, the AFM HUB logo, Prophet Micah's photo). The welcome note, the prayer for new visitors and
the WhatsApp welcome message are all in `assets/messages.js`; service times, links and the theme of the year are in
`assets/config.js`.

After a visitor sends the form they see a personal welcome letter and a prayer with their name. On the team's Home
screen, "Welcome messages to send" lists every new visitor not yet welcomed: one tap opens WhatsApp with the welcome,
the prayer, the app and website links and service times, and marks them as welcomed.

## Who sees what

Enforced by the database (`supabase/schema.sql`), not just hidden in the app:

- **Pastor:** everything. Sets everything up in the app (Home → Team & groups): adds group leaders, a PA and the
  welcome team by WhatsApp number or email, renames groups and adds new ones, and can delete a person's record when they ask.
- **PA:** only the areas the pastor ticks, in any mix: *Visitors* (all visitors, giving them a leader), *Groups*
  (every group's members, attendance and Away list), *Group prayer requests*, *Prayer requests to the pastor*.
  A PA can't change the team list, so can't give themselves more access.
- **Group leader:** only their own group's visitors, members and prayer requests.
- **Member:** joins through their group's link and sees only their group (names, no phone numbers), their leader
  (with a WhatsApp button), the church's service times and links, and their own prayer requests.

**Attendance:** leaders tick who came to each service: Sunday service, Time with the Rabbi (Tuesday), Friday Miracle
Service, online prayer, group meetings and special programs (any date up to today). Members can tap "I was in church" in their app for today or the last two days;
leaders see "said they came" and can untick it. Each person shows "Came 6 of the last 8 Sundays" and "missed 2 in a row".
The Follow up tab lists who missed each of the last 4 Sundays, with a kind WhatsApp message ready, and anyone away
3+ weeks. Home shows how many came last Sunday and a 4-Sunday table by group.

**One person, more than one group:** someone in the choir and a fellowship has an entry in each group. They count as
the same person when they share a sign-in or phone number: being marked present at a service (by either leader, or by
checking in themselves) shows in all their groups, and church totals count them once. Group meetings stay with their group.

**After the service:** Home shows a summary of the last few services. The pastor (and a PA with *Groups*) sees how many
came, who checked themselves in, which groups haven't marked attendance yet, groups whose leader isn't on the app and
members not on the app. A leader sees who came from their group, who wasn't marked (and who missed 2 in a row), and
who isn't on the app yet. The **Growth** tab shows the church's growth month by month, for the whole church or a group.

**"We missed you":** a member who wasn't marked present at a Sunday service, Time with the Rabbi, the Friday Miracle
Service or a special program is asked, when they next
open the app (and by a notification at 10 AM the next day, if they turned reminders on). They can tap *I was there* (their
leader sees "said they came") or say why they couldn't come (sick, travelling, work, family, transport, other) with an
optional note. The reason goes to the leader of each of their groups (and the pastor), shows in the leader's
after-service summary and Follow up list, and leaders get an 8 PM notification listing the replies. Members can answer
for the last week. A leader marking them present clears the reason.

**Monthly reports:** from the 1st of each month a leader's Home shows "Your report is due" (and a notification at 8 AM
on the 1st). The report has the month's figures, worked out by the app (members, new members, average attendance at each
service, visitors, follow-up, reasons given, prayer requests), plus the leader's words: highlights, needs and prayer
points. The pastor (and a PA with *Groups*) opens Home → *Monthly reports* to see who has sent and read each one, and gets
a notification on the 8th saying which groups haven't sent yet.

**Phone notifications:** the pastor, PA and leaders can tap *Turn on notifications* on Home. About 2 hours after each
service they get a short update: Sunday service at 2 PM the same day; Time with the Rabbi, the Friday Miracle Service,
online prayer (if anyone was marked) and special programs at 8 AM the next morning. On iPhone the app must first be added to the home screen. Setup, once:
1. Make a key pair (`npx web-push generate-vapid-keys`). Put the public key in `assets/config.js` (`pushKey`).
2. Deploy `supabase/functions/care-after-service` with JWT checks off, with secrets `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY` and `CARE_CRON_SECRET` (any long random text).
3. In Supabase Vault add `care_cron_secret` (the same random text) and `care_project_ref`, then run `supabase/cron.sql`.

**Special programs:** the pastor (or a PA given "Special programs") adds conventions, Holy Ghost nights, thanksgiving
services and other programs: name, first and last day, time, place and a short description. Upcoming programs show on
the visitors' welcome page and in members' app; leaders mark who came, and each program shows who came by group.
The Follow up tab works for Sunday service, Time with the Rabbi and the Friday Miracle Service.

**Invite links:** the pastor taps *Invite leader* on a group (Team & groups) and sends the link. It works once: whoever
opens it and signs in becomes that group's leader. Each group also has a *join link* that the leader (or pastor) shares
in the group's WhatsApp or sends to each member; members who join show as "📱 On the app". A leader can make a new join
link at any time, which stops the old one. All invite links work for 12 hours (`care.invite_hours()`); the app shows when a
link stops working and makes a fresh one when the old one has an hour or less left (a join link is reused only while it has at
least 6 hours left).
- **Welcome team:** adds visitors and sends welcome messages. Can add a prayer request but can't read any.
- **Visitors:** can only send the two forms. They can never read anything back.

**Prayer requests:** the sender chooses who reads it. "The pastor only" stays with the pastor (and a PA he allows);
it is never passed to a leader. "My group leader" goes to the leader of the group they pick (on the prayer form), or to
whichever leader they are given (on the welcome form).

New visitors are due a first contact within 2 days of assignment; members unseen for 3 weeks show on the Away list
(both set in `assets/config.js`).

## Try it

With the Supabase settings empty, both pages run in **demo mode** with sample people, kept in that browser only.
Serve the folder (for example `python3 -m http.server`) and open `team.html`; switch "Viewing as" to see each role.

## Live setup (done 1 November 2026)

- **Address:** https://theafmchurch.org/welcome/ (visitor page; the QR code opens this) and
  https://theafmchurch.org/welcome/team.html (team and members). Hosted with the church website
  (afm-church repo, `welcome/` folder, GitHub Pages). To update, copy `index.html`, `team.html`,
  `manifest.webmanifest` and `assets/` into that folder.
- **Database:** the AFM HUB Supabase project, in its own schema `care` (`supabase/schema.sql`, safe to run again).
  `care` is added to the API's exposed schemas. AFM HUB's own tables are untouched.
- **Sign-in:** email code (sent from hello@theafmchurch.org) or Google. The magic-link email shows the code.
  `https://theafmchurch.org/welcome/**` is in the allowed redirect list.
  WhatsApp codes: set up Twilio's WhatsApp sender in Supabase (Authentication → Phone), then set
  `signIn.whatsapp: true` in `assets/config.js`.
- **First pastor:** hello@theafmchurch.org. Everyone else is invited from the app (Home → Team & groups).
- **QR code:** `welcome/qr.svg` on the website; printable card in the release notes.

## Data protection

The forms record consent with a timestamp and explain who sees the details. Records are kept while someone is part
of the church; the pastor deletes a record (with its notes and prayer requests) when someone asks.
Leaders' phone numbers are never shown publicly.

## Security fixes (20 November 2026)
`supabase/patch-2026-11-20-security.sql` (already applied; `schema.sql` has the same code): leaders can no longer link members to
other groups by typing a sign-in email or phone number (only `accept_invite` sets them), invite links expire after 30 days, headcounts
use `care.stats_key` (a phone typed by a leader is never used to share attendance or replies between groups), the growth figures no
longer carry a reversible key, lock-screen notifications carry no names or reasons, and a push address can only be taken over by the
browser that holds its secret. The web pages load their own copy of supabase-js (`assets/supabase-2.45.4.js`, the exact npm file), carry a
content-security policy, blank themselves when framed by another site (`team.html`), and sign-out also switches the phone's notifications off.
Rebuild the practice copy after changing the pages: `python3 scripts/make-practice.py church-care <afm-church>/welcome/practice`.

## Two-step sign-in (from November 2026)
`supabase/patch-2026-11-20c-two-step.sql`, narrowed by `supabase/patch-2026-11-29-two-step-pastor-pa.sql` and
`supabase/patch-2026-11-30-two-step-only-pastor-pa.sql` (`schema.sql` has the same code). The pastor and the PA use an
authenticator app (Google or Microsoft Authenticator; Supabase's free TOTP factor) as a second step after their email code or
Google sign-in, because they see prayer requests and private messages. No one else is asked for it: not group leaders or the
welcome team, even if they set it up earlier, and not members or other accounts that have an authenticator, such as AFM HUB admins
(the HUB shares these accounts and asks its admins for its own authenticator; owner's decisions, 29 and 30 November 2026; the roles
are in `care.second_step_roles()`, everyone else is `care.second_step_exempt()`). `care.me()`, which every team rule goes through,
only returns the pastor or PA once the sign-in passed the second step (`aal2`), or, until `care.second_step_from()` (28 November
2026), when they hadn't set it up yet. The pastor sees who has it on in *Team & groups* and can reset it for
someone who lost their phone (`care.reset_second_step`), which also signs them out on every phone. The pastor's own reset is done by
whoever looks after the app (Supabase dashboard → Authentication → the user → remove the MFA factor). To change the date, change
`care.second_step_from()`; to change who needs it, change `care.second_step_roles()`.
