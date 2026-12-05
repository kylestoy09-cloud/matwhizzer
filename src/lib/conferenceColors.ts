// Conference header colors (Kyle 2026-12-04: conferences "lose their images and just have school style headers ... use
// the existing images to get a color scheme"). Each pair is read off the conference's badge (conference-logos/512):
// bg = the badge's main field, fg = its lettering / trim color.
export type ConfColors = { bg: string; fg: string }

const COLORS: Record<string, ConfColors> = {
  'big-north-conference':                             { bg: '#1F5C2E', fg: '#E6B422' },   // green badge, gold sun
  'cape-atlantic-league':                             { bg: '#3F4A52', fg: '#E0B85A' },   // slate field, gold lighthouse
  'colonial-conference':                              { bg: '#14284B', fg: '#D8A848' },   // navy, gold ship
  'colonial-valley-conference':                       { bg: '#0B2A4A', fg: '#E8D7A8' },   // navy, cream bridge
  'burlington-county-scholastic-league':              { bg: '#1C2B4A', fg: '#F2E6C9' },   // navy lettering, parchment
  'north-jersey-interscholastic-conference':          { bg: '#D8A848', fg: '#15284A' },   // gold skyline, navy lettering
  'olympic-conference':                               { bg: '#1B2F5E', fg: '#E8B04A' },   // navy, gold torch
  'shore-conference':                                 { bg: '#D8A860', fg: '#0F2340' },   // sand gold, navy waves
  'skyland-conference':                               { bg: '#2F6B3A', fg: '#FFFFFF' },   // green hills
  'super-essex-conference':                           { bg: '#C8551D', fg: '#FFFFFF' },   // orange badge
  'tri-county-conference':                            { bg: '#3F5D43', fg: '#E8E0C8' },   // field green, cream
  'union-county-interscholastic-athletic-conference': { bg: '#0A2247', fg: '#F2B73A' },   // navy, gold gear
  'greater-middlesex-conference':                     { bg: '#C9A14A', fg: '#14294D' },   // gold bridge, navy
  'northwest-jersey-athletic-conference':             { bg: '#2B3A2E', fg: '#A9BD8F' },   // dark forest, sage
  'independent':                                      { bg: '#2A2A24', fg: '#C8A660' },   // charcoal, brass compass
}

export const conferenceColors = (slug: string): ConfColors => COLORS[slug] ?? { bg: '#0F172A', fg: '#FFFFFF' }
