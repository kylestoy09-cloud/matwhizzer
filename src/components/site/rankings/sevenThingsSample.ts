// A sample From Yesterday edition for the Aesthetic Tool (Kyle 2026-12-07: "could you actually show a sample of that with
// the sections and a report"): the four boys sections, built from the real Dec 7 results and Snap Shot rows (profile
// names) by scripts/.local/seven_sample.mts. Display only — nothing reads it but the mock.
import type { PublicEdition } from '@/lib/sevenThingsShared'

// season-literal-ok-start: a fixed sample day, not a season
export const SAMPLE_FROM_YESTERDAY: PublicEdition = {
 "id": "sample-from-yesterday",
 "title": "From Yesterday",
 "issue": 2,
 "date": "2026-12-08",
 "publish_at": null,
 "live": false,
 "tabs": [
  {
   "key": "section:North I",
   "label": "North I",
   "things": [
    "<b>Pompton Lakes</b> opened its season over Parsippany, <b>63–12</b>.",
    "<b>Bloomfield</b> opened its season over East Orange, <b>65–18</b>.",
    "<b>Nutley</b> opened its season over Lyndhurst-North Arlington, <b>58–19</b>.",
    "<b>Paramus Catholic</b> opened its season over College Achieve Paterson, <b>53–0</b>.",
    "<b>Christian Brothers</b> opened its season over West Essex, <b>38–9</b>.",
    "<b>Ridgefield Park/Bogota</b> opened its season over Newark Collegiate, <b>64–18</b>.",
    "<b>Yeshua Moreta</b> (Ridgefield Park/Bogota) needed just <mark>0:12</mark> to pin Tobias Smith at 175."
   ],
   "report": {
    "completed_at": "2026-12-08T04:40:10.367Z",
    "tables": [
     {
      "panel": "Fastest Pin",
      "headers": [
       "#",
       "Time",
       "Wrestler",
       "School",
       "Opponent",
       "Wt"
      ],
      "rows": [
       [
        "1",
        "0:12",
        "Yeshua Moreta",
        "Ridgefield Park/Bogota",
        "Tobias Smith",
        "175"
       ],
       [
        "2",
        "0:13",
        "Christopher Flores",
        "Bloomfield",
        "Harlem Brazil",
        "157"
       ],
       [
        "3",
        "0:18",
        "Giammaria Giordano",
        "Paramus Catholic",
        "Keury Almonte",
        "175"
       ]
      ]
     },
     {
      "panel": "Most Pins in a Match",
      "headers": [
       "School",
       "Count",
       "Avg Time"
      ],
      "rows": [
       [
        "Nutley",
        "7",
        "2:11"
       ],
       [
        "Ridgefield Park/Bogota",
        "7",
        "2:11"
       ],
       [
        "Pompton Lakes",
        "6",
        "2:16"
       ]
      ]
     },
     {
      "panel": "First Career Wins",
      "headers": [
       "Wrestler",
       "School",
       "Wt",
       "Opponent",
       "Result"
      ],
      "rows": [
       [
        "Jovenson Milfort",
        "East Orange",
        "150",
        "Colin Schott",
        "Fall"
       ],
       [
        "Anthony Andres",
        "Nutley",
        "106",
        "Dominic Yandola",
        "Fall"
       ],
       [
        "Erik Payumo",
        "Ridgefield Park/Bogota",
        "126",
        "Amir Tubbs",
        "Fall"
       ],
       [
        "Harry Rondinelli Rondinelli",
        "Paramus Catholic",
        "150",
        "Chris Lopez",
        "Fall"
       ]
      ]
     }
    ]
   }
  },
  {
   "key": "section:North II",
   "label": "North II",
   "things": [
    "<b>Pompton Lakes</b> opened its season over Parsippany, <b>63–12</b>.",
    "<b>Nutley</b> opened its season over Lyndhurst-North Arlington, <b>58–19</b>.",
    "<b>Paramus Catholic</b> opened its season over College Achieve Paterson, <b>53–0</b>.",
    "<b>Ridgefield Park/Bogota</b> opened its season over Newark Collegiate, <b>64–18</b>.",
    "<b>Yeshua Moreta</b> (Ridgefield Park/Bogota) needed just <mark>0:12</mark> to pin Tobias Smith at 175.",
    "Giammaria Giordano (Paramus Catholic) was close behind with a 0:18 fall at 175.",
    "Nutley led the section with <b>7 pins</b> in a single dual."
   ],
   "report": {
    "completed_at": "2026-12-08T04:40:10.369Z",
    "tables": [
     {
      "panel": "Fastest Pin",
      "headers": [
       "#",
       "Time",
       "Wrestler",
       "School",
       "Opponent",
       "Wt"
      ],
      "rows": [
       [
        "1",
        "0:12",
        "Yeshua Moreta",
        "Ridgefield Park/Bogota",
        "Tobias Smith",
        "175"
       ],
       [
        "2",
        "0:18",
        "Giammaria Giordano",
        "Paramus Catholic",
        "Keury Almonte",
        "175"
       ],
       [
        "3",
        "0:23",
        "Erik Payumo",
        "Ridgefield Park/Bogota",
        "Amir Tubbs",
        "126"
       ]
      ]
     },
     {
      "panel": "Most Pins in a Match",
      "headers": [
       "School",
       "Count",
       "Avg Time"
      ],
      "rows": [
       [
        "Nutley",
        "7",
        "2:11"
       ],
       [
        "Ridgefield Park/Bogota",
        "7",
        "2:11"
       ],
       [
        "Pompton Lakes",
        "6",
        "2:16"
       ]
      ]
     },
     {
      "panel": "First Career Wins",
      "headers": [
       "Wrestler",
       "School",
       "Wt",
       "Opponent",
       "Result"
      ],
      "rows": [
       [
        "Anthony Andres",
        "Nutley",
        "106",
        "Dominic Yandola",
        "Fall"
       ],
       [
        "Erik Payumo",
        "Ridgefield Park/Bogota",
        "126",
        "Amir Tubbs",
        "Fall"
       ],
       [
        "Harry Rondinelli Rondinelli",
        "Paramus Catholic",
        "150",
        "Chris Lopez",
        "Fall"
       ],
       [
        "Cameron Kurzynowski",
        "Lyndhurst-North Arlington",
        "150",
        "Jason Nolasco",
        "Dec"
       ]
      ]
     }
    ]
   }
  },
  {
   "key": "section:Central",
   "label": "Central",
   "things": [
    "<b>Christian Brothers</b> opened its season over West Essex, <b>38–9</b>.",
    "<b>Richie Boudakian</b> (Christian Brothers) needed just <mark>0:26</mark> to pin Peyton Arango at 165.",
    "Phineus Gasiorowski (Christian Brothers) was close behind with a 1:08 fall at 190.",
    "Christian Brothers led the section with <b>5 pins</b> in a single dual.",
    "<mark>6</mark> wrestlers picked up the <u>first varsity win</u> of their careers."
   ],
   "report": {
    "completed_at": "2026-12-08T04:40:10.369Z",
    "tables": [
     {
      "panel": "Fastest Pin",
      "headers": [
       "#",
       "Time",
       "Wrestler",
       "School",
       "Opponent",
       "Wt"
      ],
      "rows": [
       [
        "1",
        "0:26",
        "Richie Boudakian",
        "Christian Brothers",
        "Peyton Arango",
        "165"
       ],
       [
        "2",
        "1:08",
        "Phineus Gasiorowski",
        "Christian Brothers",
        "Andrew Khitiri",
        "190"
       ],
       [
        "3",
        "1:55",
        "Marchello Fornino",
        "West Essex",
        "Alex Castillo",
        "144"
       ]
      ]
     },
     {
      "panel": "Most Pins in a Match",
      "headers": [
       "School",
       "Count",
       "Avg Time"
      ],
      "rows": [
       [
        "Christian Brothers",
        "5",
        "2:11"
       ],
       [
        "West Essex",
        "1",
        "1:55"
       ]
      ]
     },
     {
      "panel": "First Career Wins",
      "headers": [
       "Wrestler",
       "School",
       "Wt",
       "Opponent",
       "Result"
      ],
      "rows": [
       [
        "Richie Boudakian",
        "Christian Brothers",
        "165",
        "Peyton Arango",
        "Fall"
       ],
       [
        "Daniel Sabillon",
        "West Essex",
        "120",
        "William Cunha",
        "Dec"
       ],
       [
        "Phineus Gasiorowski",
        "Christian Brothers",
        "190",
        "Andrew Khitiri",
        "Fall"
       ],
       [
        "Samuel Michael",
        "Christian Brothers",
        "215",
        "Nabil Traore",
        "Fall"
       ]
      ]
     }
    ]
   }
  },
  {
   "key": "section:South",
   "label": "South",
   "things": [
    "<b>Toms River North</b> opened its season over Manchester Township, <b>60–10</b>.",
    "<b>Andrew Young</b> (Toms River North) needed just <mark>1:15</mark> to pin Alejandro Toapanta Gavilanes at 113.",
    "Xyron Andrejko (Toms River North) was close behind with a 1:59 fall at 120.",
    "Toms River North led the section with <b>5 pins</b> in a single dual.",
    "<mark>1</mark> wrestlers picked up the <u>first varsity win</u> of their careers."
   ],
   "report": {
    "completed_at": "2026-12-08T04:40:10.369Z",
    "tables": [
     {
      "panel": "Fastest Pin",
      "headers": [
       "#",
       "Time",
       "Wrestler",
       "School",
       "Opponent",
       "Wt"
      ],
      "rows": [
       [
        "1",
        "1:15",
        "Andrew Young",
        "Toms River North",
        "Alejandro Toapanta Gavilanes",
        "113"
       ],
       [
        "2",
        "1:59",
        "Xyron Andrejko",
        "Toms River North",
        "Jonathan Gold",
        "120"
       ],
       [
        "3",
        "3:43",
        "Jared Cauldwell",
        "Toms River North",
        "Jaxson Jamison",
        "175"
       ]
      ]
     },
     {
      "panel": "Most Pins in a Match",
      "headers": [
       "School",
       "Count",
       "Avg Time"
      ],
      "rows": [
       [
        "Toms River North",
        "5",
        "3:10"
       ]
      ]
     },
     {
      "panel": "First Career Wins",
      "headers": [
       "Wrestler",
       "School",
       "Wt",
       "Opponent",
       "Result"
      ],
      "rows": [
       [
        "Ryan Kuhn",
        "Toms River North",
        "138",
        "Kevin Sanchez-Mena",
        "Dec"
       ]
      ]
     }
    ]
   }
  }
 ]
}
// season-literal-ok-end
