// Approval Center: the replies (Kyle 2026-12-14: "when i approve a user, whether it be for school access or parent
// scoring - i need to send out a response letting them know their request was approved, instructing them on next steps
// ... templates for responses need to be made - and instead of auto sending - it populates the message box for that tab
// and you can edit or just send from there").
// The words here are the starting drafts; each can be rewritten and saved on its tab (outreach_templates, by key).
// {name} {school} {team} are filled in for each person when it is sent. No server code in this file (the page reads it).
export type ApprovalTab = 'requests' | 'parents' | 'access'
export type TemplateKey = 'access_existing' | 'access_popup' | 'scoring_on' | 'scoring_off' | 'scoring_course' | 'access_on' | 'access_declined' | 'request_done' | 'request_declined' | 'upload_done'
// a template Kyle added himself on a tab (2026-12-15: "i need a way to add templates"): saved in outreach_templates
// under custom:<tab>:<id>, with its name in the label column
export type CustomKey = `custom:${ApprovalTab}:${string}`
export const isCustomKey = (k: unknown): k is CustomKey => typeof k === 'string' && /^custom:(requests|parents|access):[a-z0-9]{6,20}$/.test(k)
export type Template = { key: TemplateKey | CustomKey; custom?: boolean; tab: ApprovalTab; label: string; subject: string; body: string; saved?: boolean; popupOnly?: boolean; auto?: boolean; link?: { text: string; href: string } }
export const COURSE_NAME = 'Whizzer Scoring 101'

export const APPROVAL_TEMPLATES: Template[] = [
  { key: 'scoring_on', tab: 'parents', label: 'Approved to score', link: { text: `Take ${COURSE_NAME}`, href: '/whizzer-scoring-101' },
    subject: 'You’re approved to live score {school} {team}',
    body: `Hi {name},

You’re approved to live score {school} {team} wrestling on Mat Whizzer.

One step first: ${COURSE_NAME}. It’s a short course (about 5 minutes) that walks through every way to score a match, then has you score a practice bout. Take it here: https://matwhizzer.com/whizzer-scoring-101

When you finish, press Accept scoring access. Live Scoring then shows at the top of the site whenever you’re signed in. Pick the match, set the lineup and score it from the mat.

Trouble with anything? Use the Help button on the score tool and it comes straight to us.

Thanks for helping,
Mat Whizzer` },
  { key: 'scoring_course', tab: 'parents', label: 'Pop-up: take the course', popupOnly: true, link: { text: `Take ${COURSE_NAME}`, href: '/whizzer-scoring-101' },
    subject: 'One step before you score',
    body: `You’re approved to live score. Before your first match, take ${COURSE_NAME}: a short course on the score tool, with a practice bout. It takes about 5 minutes, and Live Scoring opens as soon as you finish.` },
  { key: 'scoring_off', tab: 'parents', label: 'Scoring turned off',
    subject: 'Live scoring for {school} {team} is turned off',
    body: `Hi {name},

Live scoring for {school} {team} is turned off on your Mat Whizzer account. Everything else on your account stays the same.

If you think this is a mistake, reply through the Feedback page on the site.

Mat Whizzer` },
  { key: 'access_on', tab: 'access', label: 'School access approved', link: { text: 'Open your School Profile', href: '/coach' },
    subject: 'Your Mat Whizzer account for {school} {team} is ready',
    body: `Hi {name},

Your Mat Whizzer school account for {school} {team} wrestling is approved.

Mat Whizzer` },
  // sent BY ITSELF (Kyle 2026-12-14: "they should get an email letting them know their account now has school access"):
  // an account that already existed gets no set-your-password email, so this is how it hears. Worded on the School Access tab.
  { key: 'access_existing', tab: 'access', label: 'Automatic email: an existing account is given school access', auto: true, link: { text: 'Open your School Profile', href: '/coach' },
    subject: 'Your Mat Whizzer account now has school access',
    body: `Hi {name},

Your Mat Whizzer account now has school access for {school} {team} wrestling.

Sign in at matwhizzer.com with the email and password you already use, then open your School Profile: https://matwhizzer.com/coach

Mat Whizzer` },
  { key: 'access_popup', tab: 'access', label: 'Pop-up: your account now has school access', popupOnly: true, link: { text: 'Show me where it is', href: '/coach' },
    subject: 'Your account now has school access',
    body: `Your Mat Whizzer account can now manage your school’s wrestling program: roster, schedule, results and live scoring.

It’s in your menu at the top of the site, under School Access Panel.` },
  { key: 'access_declined', tab: 'access', label: 'School access not approved',
    subject: 'About your Mat Whizzer account request',
    body: `Hi {name},

We couldn’t confirm your request for a {school} school account, so it isn’t set up yet. If you coach or work with the program, reply through the Feedback page with your role and a school email address and we’ll take another look.

Mat Whizzer` },
  { key: 'request_done', tab: 'requests', label: 'Request approved / done',
    subject: 'Your request for {school} {team} is done',
    body: `Hi {name},

Your request for {school} {team} on Mat Whizzer is done. The change is live on the site now.

If anything still looks wrong, send another request from your School Profile.

Mat Whizzer` },
  { key: 'request_declined', tab: 'requests', label: 'Request not made',
    subject: 'About your request for {school} {team}',
    body: `Hi {name},

We looked at your request for {school} {team} and didn’t make the change. 

If you have more to go on (a result sheet, a bracket, a photo), send it from your School Profile and we’ll look again.

Mat Whizzer` },
  { key: 'upload_done', tab: 'requests', label: 'History upload added',
    subject: 'Your {school} {team} history is on Mat Whizzer',
    body: `Hi {name},

The match history you sent for {school} {team} has been added to Mat Whizzer. Take a look at your school page and tell us if anything is off.

Thanks for sending it,
Mat Whizzer` },
]
export const templateDefault = (key: TemplateKey) => APPROVAL_TEMPLATES.find(t => t.key === key)!
export type Recipient = { user_id?: string | null; email?: string | null; name?: string | null; school?: string | null; team?: string | null }
export const fillTemplate = (t: string, r: Recipient) => t.replace(/\{name\}/g, r.name?.trim() || 'there').replace(/\{school\}/g, r.school?.trim() || 'your school').replace(/\{team\}/g, r.team?.trim() || '').replace(/ {2,}/g, ' ')

/** which paragraph an email's button goes under: the one that shares the button's link (-1 = none, so it goes last) */
export const buttonAfter = (paragraphs: string[], href: string) => paragraphs.findIndex(p => p.includes(`matwhizzer.com${href}`) || (href === '/whizzer-scoring-101' && p.includes('matwhizzer.com/how-to-score')))
