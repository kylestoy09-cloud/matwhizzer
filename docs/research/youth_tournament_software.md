# Youth tournament software: research (2026-12-12)

Kyle: "i need to build out software to run tournaments next ... purely live in the aesthetic tool to start ... find out how flo
runs their tournament software ... wrestler import, by team or by weight, seeding, how they order bouts and keep that flowing,
how do they adjust the flow if one mat is racking up pins but the next mat is racking up ot matches ... find out the things
people hate about current tournament software." Youth programs only (never high school data); a gift to partner schools for
their youth programs.

## 1. What "Flo's tournament software" is now

- **FloArena is gone.** Flo shut it down (accounts differ on the date, 2023 to 2025). Flo owns TrackWrestling, so Flo
  events now run on **TrackWrestling**, and the fan side (brackets, mat schedule, alerts) is moving into the FloWrestling
  site and app (Mar 2025 announcement: "real-time tournament brackets," "FREE text and email notifications" with a free
  account, a redesigned event hub with mat schedules).
- So "how Flo runs a tournament" = **TrackWrestling Tournament Operations** for the director, FloWrestling for fans.

## 2. TrackWrestling, top to bottom (from its help center)

1. **Setup:** event, divisions / groups (youth: date-of-birth ranges, fees, match lengths per group), mats, sessions.
   Setup > Settings has **Minimum Rest Time** (also called "Minimum Break Time" under bout-sheet settings).
2. **Entry:** preregistration with data fields; **Import a Spreadsheet of Wrestlers**; team entry by coaches.
3. **Weigh-ins:** one-day or multi-day; weight allowance; weigh-in sheets. Track's advice: don't make brackets public or
   build them before weigh-ins finish.
4. **Brackets:**
   - **Predefined weights:** wrestlers go into fixed weight classes, then seeded.
   - **Madison / Block bracketing** (youth): pick a group, set the **Grouping Number** (wrestlers per bracket) and a
     **Weight Difference Tolerance**; it proposes weight groups, you review them, then **Create Brackets**. Repeat for
     each division.
   - **Seeding:** three required seeding criteria, then Seed and Build with the TrackWrestling Seeding System.
     Pigtails / rattails and split rounds exist.
5. **Mats:** assign weight classes / brackets to mats (Bracketing > Mats > Assign Mats), or don't (call-to-mat).
6. **Bout numbers ("number schemes"):** one scheme per mat (Mat 1 starts at 101, Mat 2 at 201 ...), or one call-to-mat
   scheme across all weights and rounds (optionally skipping byes).
7. **Test:** "Copy To Testing," simulate bouts, reset.
8. **Run:** **Load Mats** "assigns the first set of electronic bouts based on the mat assignment scheme." After that bouts
   feed the mats automatically. A director overrides with Operating > Bout Detail (move one or several bouts to a mat),
   or unloads / reloads mats.
9. **Show it:** the **Mat Assignment Display** (a gym TV): green = on the mat, yellow = on deck, white = assigned but
   not up yet; results drop off. Matside Controller for live scoring on the mat. Fans see the mat schedule in the event
   hub and can get on-deck alerts.
10. **Backups (Track's own best practices):** save a PDF of the brackets after each round, print paper brackets, print
    blank bout sheets before the event, have stopwatches and flip charts for power or clock failures.

**What Track's pages don't explain:** how later bouts are chosen for a mat, how rest time is enforced, or any automatic
rebalancing. The only mat-imbalance tool documented is moving bouts by hand.

## 3. How bouts flow to mats: the two models

**A. Bouts tied to mats in advance** (Track's mat number schemes, most paper events). Each weight / bracket lives on a
mat; bout 101, 102 ... run in order. Simple for the table and for parents (your kid's weight is on Mat 3), but a mat full
of overtimes falls behind while a mat full of pins sits empty. The fix is a person moving bouts by hand, and the moved
bouts keep the old mat's numbers.

**B. A shared queue: the next ready bout goes to the next open mat** (Snapdown documents this best; Track's call-to-mat
works this way). From Snapdown's help:
- "A queue sends its next ready bout to whichever of its mats frees up first."
- A mat takes its next bout only when the table submits the result.
- **Queue depth** (1 to 8, or all) sets how many bouts each mat holds ahead: "Depth of 2 or 3 suits most events."
  Deeper calls kids earlier; shallower keeps them free longer.
- Scheduling choices: "By Round, by Mat" (default), "Bracket Clusters, by Mat," "Tournament Queue (Pull On Demand)."
- Director controls per mat: Pause (stop filling), Load, Reload, Unload waiting.
- Publishing a change "never moves or renumbers a bout that has started or finished."

**The pins-vs-overtime answer:** with a pull queue the fast mat simply takes more bouts, and there's nothing to
rebalance. With fixed mats, someone watches and moves bouts. A youth club guide's rule of thumb: plan 3 to 5 minutes a
bout, and if a mat falls more than two bouts behind, move bouts from it to a faster mat.

**Rest time:** youth rules commonly require it (Texas-USA youth: 15 minutes between a wrestler's bouts unless both sides
waive it; not for a kid entered in two divisions; 5 minutes to report once the bout is posted). A pull queue has to skip
a bout whose wrestler hasn't had their rest, or who is still on another mat, and take the next ready one.

**Calling kids:** call two bouts ahead (on deck, in the hole); more than one bracket per mat so kids get rest.

## 4. Youth grouping (Madison / pools)

- Madison = no fixed weight classes: after weigh-ins, sort by weight (and age) into small groups.
- Common pool sizes: 4 (3 to 5 acceptable); ORWAY in Oregon uses 5-kid pools for 5-6 year olds and 6 otherwise;
  2-kid groups wrestle best 2 of 3.
- Bracketman (open source) is the clearest public rule set: priority Division > Weight > Age > Skill > Team; weight
  spread limits that grow with weight (under 50 lb up to 10%, 50-75 up to 11%, 75-105 up to 12%, 105-135 up to 13.5%,
  135+ up to 15%; girls +2%); split teammates; optional blending of beginners and advanced kids (flagged); round-robin
  tiebreakers (record, head to head, falls, techs, majors, points).
- After pools, Snapdown lets each weight keep going when its own pools finish, or break after all pools; medal bouts
  "wrestle when ready" or "hold for the end."

## 5. What people hate (and like)

Honest note: first-hand complaints were hard to reach. Reddit and the big forums refuse automated reading, and the app
stores didn't come up. What we have is a few forum threads (some old), blogs and competitors' pages, so this is a list of
recurring themes, not a count. Kyle and his directors will know these firsthand; worth asking a few.

- **Event-day failures:** crashes and lag during tournaments ("crashes all the time during tournaments," California
  Wrestler forum, Dec 2024); internet dependence in gyms; Track's own advice is paper backups for power and clock failures.
- **Late starts and long days:** a Kansas qualifier "started 1 1/2 hours late"; youth days drag when mats sit idle or
  one mat backs up.
- **Too few matches for kids:** "complaints all day long about the brackets and the fact that most kids got very few
  matches" (youth event, Kansas forum). The case for pools / round robins over single elimination at youth events.
- **Can't find my kid:** brackets hidden until the morning of, settings that hide entries, wrestlers missing from team
  bout schedules after scratches, "refresh the page if no bracket shows up."
- **Hard for directors:** "not intuitive ... hard to navigate" (Track, 2024); setup is a long chain of menus (schemes,
  mats, seeding criteria) with little explanation.
- **Cost and paywalls:** per-event and per-wrestler fees that small clubs feel (a competitor lists Flo at $140-375 an
  event plus $2.50-3 a wrestler; unverified); paid subscriptions for alerts (Flo has since made alerts free); fears of
  free features going behind paywalls.
- **Changing platforms:** FloArena's shutdown left directors and parents frustrated and moving to other tools.
- **Printing and exporting:** "the inability to print/save data really sucks" (about FloArena).
- **Liked:** live brackets and results, mat displays, Track's bracket power ("the best wrestling software on the
  market," 2008), free fan alerts, working offline (Bracketman's pitch: "Works 100% Offline").

## 6. What this suggests for ours (to talk through, nothing built)

- A pull queue with rest-time and "still on another mat" checks, so pins vs overtimes sorts itself out; per-mat pause.
- Pools by default for youth (Madison grouping with weight-spread limits and teammate splitting), brackets optional.
- Free for parents: live mat assignments, on-deck alerts, every bout and result; no paywall.
- Built for phones at the table; keeps working if the gym internet drops, then catches up.
- A setup that walks a club volunteer through it in order, with a practice run.
- Printing and export of everything.

## Sources

- TrackWrestling help: Event Management index https://support.trackwrestling.com/en/category/7ee28b ;
  Madison / Block https://support.trackwrestling.com/en/article/4262d8-build-brackets-with-madison-block-bracketing ;
  number schemes https://support.trackwrestling.com/en/article/da20f7-set-up-number-schemes-assign-brackets-to-mats and
  https://support.trackwrestling.com/en/article/c0a4cd-number-scheme-setup-call-to-mat ;
  rest time https://support.trackwrestling.com/en/article/e0e327-set-time-between-matches ;
  Load Mats https://support.trackwrestling.com/en/article/d27f87-assign-the-first-set-of-electronic-bouts-to-the-mats-with-a-call-to-mat-system ;
  manual mat moves https://support.trackwrestling.com/en/article/ea9c75-manually-assign-bouts-to-mats-using-the-electronic-bout-system ;
  Mat Assignment Display https://support.trackwrestling.com/en/article/adc6ef-mat-assignment-display ;
  best practices https://support.trackwrestling.com/en/article/12be15-tournament-director-best-practices ;
  Madison videos https://support.trackwrestling.com/en/article/573a7f-madison-block-bracket-tournament-videos ;
  new FloWrestling experience https://support.trackwrestling.com/en/article/cc85e9-new-flowrestling-experience-overview
- Flo announcement (Mar 2025): https://www.flowrestling.org/articles/13914304-the-future-of-wrestling-is-coming-soon-on-flowrestling
- Snapdown help: https://snapdown.com/support/run-event/mat-control-center/ ,
  https://snapdown.com/support/competition/plan-your-tournament-schedule/ ,
  https://snapdown.com/support/competition/use-automatic-scheduling/ ,
  https://snapdown.com/support/competition/change-a-schedule-after-it-runs/ ,
  https://snapdown.com/support/competition/how-matches-get-onto-the-mats/ ,
  https://snapdown.com/support/competition/schedule-pool-brackets/
- TournamentSR FAQ: https://www.smartrunsys.com/TournamentSR/faq.html
- Bracketman: https://github.com/sengelbert/bracketman
- Youth rules (Texas-USA): https://txusaw.com/wp-content/uploads/2025/09/TXUSAW-Youth-Rules-2025-2026-v2.pdf
- Club planning guide: https://tidyhq.com/blog/wrestling-game-day-planning-guide-us
- Madison overview: https://en.wikipedia.org/wiki/Wrestling_weight_classes ; ORWAY https://www.orwaywrestling.com/my-events
- Complaints: https://www.thecaliforniawrestler.com/forum/coaches-corner/general-wrestling-discussions/4204-boutboard-or-trackwrestling ;
  https://www.usawks.net/ubbthreads.php?ubb=showflat&Number=115737 ;
  https://intermatwrestle.com/forums/topic/2297-floarena-date-of-execution-september-1st/ ;
  https://tamaracamerablog.com/floarena-shutdown-wrestling-software-exit/ ;
  https://smartwrestlertracker.com/compare/flowrestling-vs-smart-wrestler ;
  https://tjwrestling.com/using-track-wrestling/

## 7. Roster import formats (2026-12-12)

There's no single "Flo format": TrackWrestling takes comma-delimited text with **no header row**, and the director maps
each column with drop-downs. The layouts people actually use:
- **Teams** (Teams > Upload Teams): `Team Name, Team Abbr, State Abbr` (e.g. `Buckeye,BUCK,OH`).
- **Wrestlers, predefined / dual** (Setup > Wrestlers > More > Upload Wrestlers): `Weight Class, Last Name, First Name,
  Team, Grade, Wins, Losses` (+ one "extra field"). Teams and weight classes must already exist and match exactly.
- **Wrestlers, open** (Registration > Upload > Wrestlers in Delimited Format): any fields, mapped by drop-down; division,
  weight class and team names must match exactly.
- **USA Wrestling's "Export for TrackWrestling"** (youth / USAW events): First name, Last name, Team, Group, Weight class,
  DOB, Card #, Club, State, Email, Phone, rank, Actual weight.
- Not found: a coach-side roster export from TrackWrestling.
Takeaway: accept any CSV / Excel / paste, recognize these layouts automatically, and let the user fix the column match;
fuzzy-match team names instead of demanding exact spelling (the #1 import headache in these guides).
Sources: https://support.trackwrestling.com/en/article/51ef45-import-a-spreadsheet-of-wrestlers-into-a-dual-team-tournament ,
https://support.trackwrestling.com/en/article/1d4dff , https://support.trackwrestling.com/en/article/8a50d3 ,
https://usaw-public.s3.us-east-2.amazonaws.com/pairer_docs/import+from+USAW+membership+to+trackwrestling.pdf ,
https://www.baumspage.com/cwp/mgr/TrackWrestlingandBaumspage.pdf

## 8. Scoring apps: what users praise and complain about

- **MatBoss** (App Store 3.9 from 67 ratings): praised for stats and analytics ("a major part of my team's growth").
  Complaints: the new version took "more clicks" and was "glitchy when adding a match" (a coach went back to the old
  one); "no button to start or stop the clock"; can't delete kids who quit; can't watch full screen or sideways; slow
  uploads; app opens to a black screen.
- **Takedown Scoring and Stats** (LevelChanger, iPad): praised for time-saving roster and stats and its clock; scores
  go to Takedown LIVE, a free fan site and app. Users ask for an iPhone version; the maker says the phone screen is too
  small.
- Lessons: as few taps as possible per point; a big, reliable clock; works on a phone; never make an update slower than
  the last version; free live scores for fans.
Sources: https://apps.apple.com/us/app/matboss/id6464912996?see-all=reviews&platform=iphone ,
https://apps.apple.com/us/app/id536064569 , https://apps.apple.com/us/app/takedown-live/id936265803 ,
https://wrestlecorner.com/best-wrestling-apps-for-teams
