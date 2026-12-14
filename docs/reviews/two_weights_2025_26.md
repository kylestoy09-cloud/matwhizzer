# 2025-26: one wrestler at two weights in one tournament

Built 2026-12-14 from the bouts on file.

**Done 2026-12-14 (Kyle: "we don't want two people sharing 1 profile"):** the nine "Two people" cases below were split.
Each second name now has a profile of their own (five new: Malik Abuhadba, Cade Campbell, Anthony Gomez, Ilya
Kaninskiy, Jay Singer, Karina Hill; three already had one: Charles Cannizzaro, Brendan Binns, Joseph Brienza). Backup:
`docs/migrations/backups/20261214_shared_profile_splits_2025_26.json`.

**Weight labels:** nothing was rewritten. A tournament keeps the weight its own brackets used; everything that uses a
weight reads it as its NJ class through `src/lib/njWeight.ts` (113 and 114 are both 113).

- **Two people**: two different names on one profile. One of them needs a profile of their own.
- **Weight label**: the same name at two weights a pound or two apart, at least one of them not an NJ weight (113 and 114). The tournament used other weights; the bouts need one NJ weight.
- **Same name, two real weights**: the same name at two NJ weights. A namesake at the school, a bracket filed at the wrong weight, or a match-list event where he did wrestle both.

## Boys (52)

### Two people (8)

| Date | Tournament | School | On one profile |
|---|---|---|---|
| 2025-12-13 | Caldwell Tournament | Passaic Tech | Muhammad Abuhadba at 126 (3 bouts) · Malik Abuhadba at 138 (3 bouts) |
| 2025-12-19 | Beast of the East | Nazareth Area (PA) | Jack Campbell at 144 (4 bouts) · Cade Campbell at 157 (7 bouts) |
| 2025-12-20 | Mustang Invitational | Becton-Wood-Ridge | Jack Cannizzaro at 190 (3 bouts) · Charles Cannizzaro at 285 (1 bout) |
| 2025-12-29 | Overbrook Holiday Tournament | Burlington Township | Brendan Binns at 165 (1 bout) · Aiden Binns at 190 (3 bouts) |
| 2025-12-30 | East Brunswick Bear Invitational | South Brunswick | Joseph Brienza at 120 (3 bouts) · John Brienza at 165 (3 bouts) |
| 2025-12-30 | Tim Groves Holiday Tournament | Asbury Park | Antoni Gomez at 126 (3 bouts) · Anthony Gomez at 285 (2 bouts) |
| 2025-12-30 | East Brunswick Bear Invitational | South Brunswick | Ilya Kaninskiy at 132 (3 bouts) · Michael Kaninskiy at 157 (2 bouts) |
| 2026-01-09 | Doc Buchanan | Faith Christian Academy (PA) | Nick Singer at 178 (4 bouts) · Jay Singer at 193 (3 bouts) |

### Weight label (17)

| Date | Tournament | School | On one profile |
|---|---|---|---|
| 2026-01-17 | Escape the Rock (match list) | Lacey | Killian Coluccio at 113 (3 bouts) · Killian Coluccio at 114 (2 bouts) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Robert Duffy at 144 (5 bouts) · Robert Duffy at 145 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Delsea | Anthony Depaul at 144 (1 bout) · Anthony Depaul at 145 (5 bouts) |
| 2026-01-17 | Escape the Rock (match list) | Father Ryan (TN) | Braxton Eason at 132 (1 bout) · Braxton Eason at 133 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Paul Kenny at 126 (5 bouts) · Paul Kenny at 127 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Camden Catholic | Lazarus Joyce at 126 (1 bout) · Lazarus Joyce at 127 (2 bouts) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Cael Dutton at 138 (2 bouts) · Cael Dutton at 139 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Council Rock North (PA) | AJ Kane at 113 (1 bout) · AJ Kane at 114 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Jarred ONeill at 189 (1 bout) · Jarred ONeill at 190 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Delsea | Adam Froehlich at 106 (1 bout) · Adam Froehlich at 107 (2 bouts) |
| 2026-01-17 | Escape the Rock (match list) | Mount Olive | Nahki Hernandez at 138 (1 bout) · Nahki Hernandez at 139 (4 bouts) |
| 2026-01-17 | Escape the Rock (match list) | Washington Township | Christian Hoopes at 126 (1 bout) · Christian Hoopes at 127 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Germantown Academy (PA) | Shai Sabag at 132 (1 bout) · Shai Sabag at 133 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Connellsville Area (PA) | Dylan Lytle at 189 (1 bout) · Dylan Lytle at 190 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Santino Edgar at 106 (2 bouts) · Santino Edgar at 107 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Lower Cape May | Dominick Marrero at 144 (1 bout) · Dominick Marrero at 145 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Delone Catholic (PA) | Jax Fuhrman at 126 (1 bout) · Jax Fuhrman at 127 (1 bout) |

### Same name, two real weights (27)

| Date | Tournament | School | On one profile |
|---|---|---|---|
| 2025-12-13 | Irvington Holiday Tournament (match list) | Newark Collegiate | Kaleb McLean at 138 (2 bouts) · Kaleb McLean at 285 (1 bout) |
| 2025-12-13 | Irvington Holiday Tournament (match list) | Newark East Side | Maykel Inzacua at 138 (1 bout) · Maykel Inzacua at 285 (1 bout) |
| 2025-12-20 | Morris Knolls Tournament (match list) | Seton Hall Prep | David Lopes at 157 (1 bout) · David Lopes at 165 (4 bouts) |
| 2025-12-20 | Ron Mazzola Memorial Tournament (match list) | Kingsway | Jayden Watson at 144 (1 bout) · Jayden Watson at 150 (4 bouts) |
| 2025-12-20 | Ron Mazzola Memorial Tournament (match list) | Southern Regional | Ryan Lee at 144 (1 bout) · Ryan Lee at 150 (3 bouts) |
| 2025-12-20 | Morris Knolls Tournament (match list) | Sayreville War Memorial | Shayne Newbury at 157 (2 bouts) · Shayne Newbury at 165 (2 bouts) |
| 2025-12-20 | Morris Knolls Tournament (match list) | Hackettstown | Ernesto Milla at 157 (1 bout) · Ernesto Milla at 165 (3 bouts) |
| 2025-12-20 | Ron Mazzola Memorial Tournament (match list) | Paulsboro | Julian Sosa at 144 (2 bouts) · Julian Sosa at 150 (2 bouts) |
| 2025-12-27 | Palmyra Panther Tournament (match list) | Middle Township | Angel Garcia at 175 (4 bouts) · Angel Garcia at 190 (1 bout) |
| 2025-12-27 | Palmyra Panther Tournament (match list) | Nottingham | Eric Borican at 175 (2 bouts) · Eric Borican at 190 (1 bout) |
| 2025-12-27 | Dan Allen Clipper Classic (match list) | Penns Grove | Zaviyon Veney at 215 (2 bouts) · Zaviyon Veney at 285 (1 bout) |
| 2025-12-27 | Hunterdon Central Invitational (match list) | Shawnee | Matt Hart at 106 (2 bouts) · Matt Hart at 138 (1 bout) |
| 2025-12-30 | Elmwood Park Crusader Classic (match list) | Elmwood Park | James Perez at 190 (1 bout) · James Perez at 215 (1 bout) |
| 2026-01-10 | Battle at the Brook (match list) | Passaic | Juan Flores at 138 (4 bouts) · Juan Flores at 175 (1 bout) |
| 2026-01-10 | Battle at the Brook (match list) | Hillside | Tahir Graves at 144 (1 bout) · Tahir Graves at 285 (2 bouts) |
| 2026-01-10 | Battle at the Brook (match list) | Passaic | Leonardo Perez at 106 (1 bout) · Leonardo Perez at 126 (3 bouts) |
| 2026-01-10 | Battle at the Brook (match list) | Dwight Morrow | Jason Pena at 106 (1 bout) · Jason Pena at 126 (1 bout) |
| 2026-01-10 | Battle at the Brook (match list) | Newark Academy | Corey Hobbs at 144 (1 bout) · Corey Hobbs at 285 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Grassfield (VA) | Moore Nick at 160 (1 bout) · Moore Nick at 165 (1 bout) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Brock Oizerowitz at 172 (1 bout) · Brock Oizerowitz at 175 (4 bouts) |
| 2026-01-17 | Escape the Rock (match list) | Christian Brothers | Colton Quinn at 160 (1 bout) · Colton Quinn at 165 (1 bout) |
| 2026-02-14 | Escape Gloucester County Cell Block (match list) | Howell | Shane Maghan at 120 (1 bout) · Shane Maghan at 126 (3 bouts) |
| 2026-02-14 | Escape Gloucester County Cell Block (match list) | Kingsway | Luke Gilliland at 120 (3 bouts) · Luke Gilliland at 126 (1 bout) |
| 2026-02-14 | Escape Gloucester County Cell Block (match list) | Gloucester | RJ Curran at 144 (3 bouts) · RJ Curran at 150 (1 bout) |
| 2026-02-14 | Escape Gloucester County Cell Block (match list) | Howell | Julian Del Prete at 190 (2 bouts) · Julian Del Prete at 215 (1 bout) |
| 2026-02-14 | Escape Gloucester County Cell Block (match list) | Gloucester | David Rangel at 165 (2 bouts) · David Rangel at 175 (1 bout) |
| 2026-02-14 | Escape Gloucester County Cell Block (match list) | Gloucester | William Carr at 106 (1 bout) · William Carr at 113 (1 bout) |

## Girls (18)

### Two people (1)

| Date | Tournament | School | On one profile |
|---|---|---|---|
| 2025-12-18 | Beast of the East | St. Georges (DE) | Karina Hill at 100 (2 bouts) · Addison Hill at 120 (2 bouts) |

### Weight label (0)

None.

### Same name, two real weights (17)

| Date | Tournament | School | On one profile |
|---|---|---|---|
| 2025-12-20 | Ron Mazzola Memorial Tournament (match list) | Hunterdon Central | Sara Damon at 165 (1 bout) · Sara Damon at 185 (1 bout) |
| 2025-12-29 | Lady Cutter Classic (match list) | Pascack Valley | Jolie Kim at 100 (5 bouts) · Jolie Kim at 120 (1 bout) |
| 2025-12-29 | Lady Cutter Classic (match list) | Lakeland | Gabriella Jaquez at 107 (1 bout) · Gabriella Jaquez at 114 (6 bouts) |
| 2025-12-29 | Lady Cutter Classic (match list) | Lodi/Saddle Brook | Gabby Hunt at 120 (1 bout) · Gabby Hunt at 126 (2 bouts) |
| 2025-12-29 | Lady Cutter Classic (match list) | Teaneck | Ella Southerland at 120 (1 bout) · Ella Southerland at 126 (1 bout) |
| 2026-01-19 | Cherokee Tournament (match list) | Washington Township | Mackenzi Cerchiaro at 152 (1 bout) · Mackenzi Cerchiaro at 165 (3 bouts) |
| 2026-01-19 | Cherokee Tournament (match list) | Maple Shade | Lola Ritter at 132 (1 bout) · Lola Ritter at 145 (1 bout) |
| 2026-01-19 | Cherokee Tournament (match list) | Cherry Hill East | Sara Espinosa-Bautista at 152 (1 bout) · Sara Espinosa-Bautista at 165 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | West Milford | Madelyn Hammett at 132 (1 bout) · Madelyn Hammett at 138 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Butler | Giulliana Battista at 107 (2 bouts) · Giulliana Battista at 114 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Belvidere | Nina Merunka at 107 (1 bout) · Nina Merunka at 114 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Wayne Valley | Rubie Cheswick at 152 (2 bouts) · Rubie Cheswick at 165 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Morristown | Gyssell Andrade at 185 (2 bouts) · Gyssell Andrade at 235 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Montclair | Diana Kowal at 126 (1 bout) · Diana Kowal at 132 (2 bouts) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Teaneck | Ella Southerland at 120 (1 bout) · Ella Southerland at 126 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Pascack Valley | Jolie Kim at 100 (2 bouts) · Jolie Kim at 107 (1 bout) |
| 2026-02-15 | Queen of the Mat Classic (match list) | Emerson-Park Ridge | Emily Mitnik at 120 (1 bout) · Emily Mitnik at 126 (2 bouts) |

