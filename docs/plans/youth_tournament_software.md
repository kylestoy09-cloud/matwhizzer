# Youth tournament software: design (draft 1, 2026-12-12)

For Kyle to mark up. Nothing is built. It goes in the Aesthetic Tool as a mock first. Research behind it:
`docs/research/youth_tournament_software.md`.

**Decided (Kyle, 2026-12-12):**
- Youth programs only; never touches high school data. A free tool for partner schools' youth programs.
- No money: "i will not be handling the finance side, we just provide the free tool." The director can mark a team
  paid; that's all.
- Youth results live in their own area, built so a kid's youth record can be linked to their high school profile later.
  Nothing shows on the high school side until Kyle decides.
- Tables score with a **mat code**: no account needed.

## Who uses it

| Person | Gets in with | Does |
|---|---|---|
| Director (host club) | their school / club account | sets up and runs the event |
| Team coach | an invite link | turns in a roster, scratches kids, follows their team |
| Table worker | a mat code | scores the bouts on one mat |
| Parent / fan | the public link | finds their kid, sees mat and next bout, results |

## The steps

### 1. Create the tournament
Name, date, gym, number of mats, entry deadline, invite-only or open. Then pick **divisions**. Each division has:
- who's in it (an age or grade range; boys, girls or mixed; novice / open if the host wants)
- **fixed weights or grouped by actual weight** (Madison, the youth default)
- **pools or bracket** (pools are the default: every kid gets several matches)
- period length (youth periods differ by age)
Presets fill all of this in one click; the director changes what they want.

### 2. Invite teams, import rosters
- The director adds teams (or opens sign-up) and sends each coach a link.
- The coach turns in a roster: type it, paste it, or upload any spreadsheet. We recognize the common layouts
  (TrackWrestling's `weight, last, first, team, grade, wins, losses`, USA Wrestling's export, a plain name list) and show
  the columns for a fix if we guessed wrong. One kid per line: name, birth date or grade, weight, experience.
- Close team names ask, never fail ("Is 'Collingswood Youth' the same team as 'Collingswood Panthers'?").
- The director sees a checklist: who's turned a roster in, how many kids, who's paid (a checkbox).
- Walk-ups and late adds: the director adds a kid in seconds, any time before that kid's group is published.

### 3. Weigh-ins
A weigh-in sheet per team (print or on a phone). Enter each kid's actual weight; mark no-shows. Scratches come off.
For grouped-by-weight divisions, this is what makes the groups.

### 4. Groups and seeding
- **Grouping (Madison):** in each division, kids sorted by weight and split into pools of 4 (3 to 5 allowed). Rules,
  in order: stay inside the weight-spread limit (about 10% for the lightest kids up to 15% for the heaviest); keep
  ages close; keep teammates apart when it costs little; never leave a kid alone. Two kids left over wrestle best 2 of 3.
- The director sees every pool with its weight spread, and drags a kid to another pool. Anything outside the limits shows
  a warning, and they can keep it anyway.
- **Brackets:** seeded by the director (drag to order) or drawn at random, teammates split to opposite halves.
- Nothing is public until **Publish**. After that, changes are still possible for bouts that haven't started.

### 5. Bout numbers and the plan
- Every bout gets a number at Publish that never changes. Mats are **not** fixed in advance.
- The plan orders bouts round by round across all divisions, so every pool moves along together and kids rest between.
- The director can keep a division on certain mats (the small mats for the little kids).
- A practice button runs the whole day with made-up results, then clears it.

### 6. Running it: the queue
- **One shared line.** When a table saves a result, that mat takes the next *ready* bout.
- A bout is ready when: both kids are known, neither is on a mat or already called, and both have had their rest
  (set per event; 10 minutes to start).
- Each mat shows 3 bouts: on the mat, on deck, in the hole. So a fast mat (pins) just takes more bouts and a slow mat
  (overtimes) takes fewer: no one rebalances anything.
- The director's board: every mat, its 3 bouts, how long the current one has run; pause a mat (lunch, blood time, a ref
  short); drag a bout to another mat or to the front; hold a bout (kid missing) so the line goes around it.
- A time estimate for every bout ("about 25 minutes"), learned from how long this event's bouts are actually taking.
- The gym screen (a TV or projector): each mat's on the mat / on deck / in the hole, plus recent results.

### 7. Scoring at the table
- The table opens a page on a phone or tablet and types the mat code. It shows that mat's bout: two names, two colors.
- Default is the simplest scoring: tap the winner, pick how (decision, major, tech, pin, forfeit), enter the score
  or pin time, Save. Point-by-point with a clock is there for tables that want it (the scorer we already have).
- Undo for the last saved result; the director can fix any result later.
- **If the Wi-Fi drops:** the table keeps scoring the bouts it already has; results are kept on the device and sent when
  it's back. Paper bout sheets print for any mat as a fallback.

### 8. Parents and fans
- One public link, no sign-in, no paywall. "Find my kid": type a name → their pool or bracket, mat, how many bouts
  until they're up, a time estimate, their results. Star a kid to keep them at the top.
- Team view for coaches: all their kids, who's up next, in order.
- Public pages show name, team and division only. Birth dates and contact details are never public.

### 9. When it's over
Placers by pool / bracket, an awards list for the medal table, optional team scores, print or export everything, and
a results link that stays up. Each kid's results are saved to their youth record.

## Rules to settle (my proposals)

- **Pool tiebreakers:** record, then head-to-head, then most pins, techs, majors, then fewest points given up.
- **Bigger groups:** 6 to 8 kids → two pools, winners wrestle for 1st, seconds for 3rd. 9+ → a bracket with
  wrestle-backs.
- **A kid in two divisions:** allowed if the director turns it on; the queue never calls them twice at once and gives
  them their rest.
- **Rest:** 10 minutes default, the director sets it.

## What's not in the first version
Payments (decided), text-message alerts (the page updates live instead), video, team dual tournaments, rankings.

## Mock build order (Aesthetic Tool)
1. Create a tournament + divisions (with presets).
2. Teams and roster import (paste a sample, see it matched).
3. Weigh-ins → groups, with drag-and-drop and warnings.
4. **The live run:** sample mats where you press "pin" or "overtime" and watch the queue feed the mats.
5. The table's phone screen (mat code).
6. The parent's "find my kid" page and the gym screen.
7. Results and printouts.

## Answered (Kyle, 2026-12-12)
1. **Age groups:** offer both; default to ages (6U, 8U, 10U, 12U, 14U); grades (K-2, 3-4, 5-6, 7-8) as the other preset.
2. **Who can create one:** "we will try to link youth programs to high school, but we are open to letting any youth club
   in need use it." A club is tied to its high school when there is one; a club without one can still ask for access.
3. **Novice / open:** the director's option, per division.
4. **Team scores:** a yes / no question when the tournament is created (Kyle: "team scores should just be a question in creation").
6. **Period lengths:** the director picks per division at creation; defaults 1:00 (6U, 8U, 10U) and 1:30 (12U, 14U). Kyle isn't sure what NJ uses.
7. **Settings page:** everything chosen at creation can be changed there later (Kyle: "create a settings page where tournament directors can modify all of this").
5. **Pool size:** 4 by default; the director can change it (3 to 6).
