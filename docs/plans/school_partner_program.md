# School Partner Program — plan (Kyle, 2026-12-11)

Goal: stop relying on TrackWrestling. Build relationships with every school and give them free scoring and tracking
under their own control. Reach 300+ schools / 500+ programs (boys + girls) as fast as possible.

## Order of work
1. **School Contacts** (Admin Settings, universal: boys, girls, later youth). One row per school with an active
   program. Combined slot for co-ops: the co-op's coach is listed for every member school, and each member school's
   AD gets reached on their own. Columns: AD, AD email, AD phone, address, county, boys/girls coach + email,
   Media Contact on/off. *(building first, 2026-12-11)*
2. **Data pull by AI:** NJSIAA Member Information pages (AD name + phone per school), school staff directories for
   emails. Every value gets a source mark (AI found / staff sourced / confirmed).
3. **Kyle's guys** source whatever is still missing.
4. **Outreach email from Kyle's personal Gmail:** sent through his Gmail with an App Password, so emails sit in his
   Sent folder and replies come to him. About 500 a day, so it sends in timed batches. One email per school: To the
   AD, Cc the coaches, a sign-up link for each program, and a request to add Mat Whizzer as a media contact.
5. **Sign-up only for designated emails:** the invite is tied to one email + one program, and a one-time code to
   that email proves it. An AD's link opens both programs; a coach's link opens their own.
6. **School portal:** Edit Profile (logo, banner, colors), Message from the Coach tab, roster, scores, history,
   best lineups. The portal has to exist before the first email goes out.
7. **Scoring:** manual entry, file download/import, live scoring; schools add parent scorers.
8. **Later:** user (fan) scoring; youth programs.

## User levels (Admin Profiles → "User Profiles")
- **Admin:** Kyle and his team (as today).
- **School:** admin-level, but for their own school only. Never passes the /admin gate; school tools live in their
  own area with a per-school check on every call.
- **User:** fan accounts (app_users.role 'fan'); scoring later, a lighter profile.
- Parent scorers: added by a school; can score that school's matches only.

## Architecture rules
- Access is tied to a **program**: school + 'M' / 'F', with **'Y' (youth) reserved**. Youth programs won't be
  schools, so don't hard-wire school_id as the only owner key in new access tables.
- Every score records who entered it (track / school / parent / user / admin), so school scores can outrank
  Track and user scores stay separate until checked.
- **Official Whizzer Partner** shows above the Follow button when Media Contact is on or the school controls its
  profile (public layout change → mock first).
- None of this goes live until Kyle says so.

## Data on hand, 2026-12-11
Boys coach emails 6 of 314 programs; girls 0 of 205; AD emails 3 of 318 schools; addresses 319 and counties 330 of
355 NJ schools. NJSIAA member pages list AD name + phone (no email); their contacts page is restricted to ADs.

## Progress
- 2026-12-11: School Contacts live (Admin Settings): spreadsheet, AI pull (AD name/phone 326 of 327, AD email 88),
  Google links on empty cells, ✉ opens a Gmail draft from Kyle's Gmail (coach / AD templates), emailed log.
- 2026-12-11: User Profiles (was Admin Profiles): Admins / Schools / Users / Messages. School level = role 'school' +
  school_access; set by hand only (no sign-up yet). Message center pop-ups are admin-only until MESSAGES_LIVE.
- 2026-12-11: Coach area at /coach (invite only; one school + one program; admins preview any school). Built: frame,
  School page (logo upload, colors, names, links; NJSIAA fields locked), Coaches Corner (posts + pin, public/team,
  approved fans, pop-ups to followers/team), invite a coach (User Profiles → Schools). Next: Roster, Schedule (with
  dispute), Score (schedule → match card → live scorer for coaches), Results (edits marked "edited later"), then
  trophy case / all-time lineup / history editing, and Coaches Corner on the public page (mock first).
