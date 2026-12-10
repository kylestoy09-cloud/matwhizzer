// The 7 Things List is in testing (Kyle 2026-12-09: "let's set it up for testing purposes"): only admins can join it,
// see its buttons or get its emails, which go out only from the 7 Things Hub. Set false to open it to every account.
export const LIST_TESTING = true
// Off the site (Kyle 2026-12-10: "i specifically asked for it to not be live, i just wanted it built. turn that off right
// now"): while false, nobody — admins included — sees the sign-up button, the Settings section or the footer line, and
// nobody can join (leaving still works; the emails' own unsubscribe links still work). The hub's Email tool is unchanged.
export const LIST_SHOWN = false
