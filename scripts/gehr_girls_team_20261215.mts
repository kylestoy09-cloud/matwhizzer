// Greater Egg Harbor Regional Girls Wrestling (Kyle 2026-12-15): one team for every team-related thing; each girl
// represents her own school (Absegami 276, Cedar Creek 288, Oakcrest 284, and one girl from ACIT, which has no page).
// Until now the team was Absegami carrying "Absegami/Cedar Creek/Oakcrest" for girls 2026-27. This makes the team its
// own school, moves the girls 2026-27 rows from 276 to it, makes the three schools its members, and tags each girl
// with her own school (girls_wrestler_home_schools; docs/migrations/20261215_girls_wrestler_home_schools.sql first).
// Nothing is deleted except the one co-op name row on Absegami (saved in the backup). Past seasons are not touched.
//   npx tsx --tsconfig tsconfig.json scripts/gehr_girls_team_20261215.mts            dry run: counts only
//   npx tsx --tsconfig tsconfig.json scripts/gehr_girls_team_20261215.mts --apply    does it (backup first)
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { execSync } from 'child_process'
import { createClient } from '@supabase/supabase-js'
for (const l of readFileSync('.env.local', 'utf8').split('\n')) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const APPLY = process.argv.includes('--apply')
const SEASON = 2027, LABEL = '2026-27', OLD = 276, MEMBERS = [276, 288, 284], NAME = 'Greater Egg Harbor Regional'
const BY = 'script: gehr_girls_team_20261215'
const GRAPHICS = '/Users/thebrain/Desktop/wrestling_brackets/Graphics/Badge'
const SCHOOL: Record<string, number | null> = { Absegami: 276, 'Cedar Creek': 288, Oakcrest: 284, ACIT: null }
// the coach's roster: athlete → school (as sent 2026-12-15)
const COACH_LIST = `Toni Adams|Absegami
Avery Aponte|Oakcrest
Sierra Arrom|Cedar Creek
Lamiah Berry|Absegami
Neelah Browne|Cedar Creek
Jesenya Campos|ACIT
Alexandria Chase|Absegami
Aleena Chevere|Cedar Creek
Saleena Cruz|Cedar Creek
Paisley Marie de Villers|Absegami
Ashley Grace|Cedar Creek
Faith Hamilton|Cedar Creek
Aubrey Hoffman|Cedar Creek
Faith Johnson|Oakcrest
Athena Lopez|Oakcrest
Giovanna Maione|Cedar Creek
Brianna Mejia Vargas|Cedar Creek
Julia Morris|Cedar Creek
Hailey O'Neill|Cedar Creek
Peyton Perrone|Cedar Creek
Kyla Rutt|Cedar Creek
Brooklyn Taylor|Cedar Creek
Lariyah Tennant|Cedar Creek
Adrianna Thavisack|Cedar Creek
Avaley Vega|Oakcrest
Mia Simone Walker|Cedar Creek`.split('\n').map(l => { const [name, school] = l.split('|'); return { name, school } })
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const die = (m: string): never => { console.error('STOP:', m); process.exit(1) }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rows = async (q: any, what: string): Promise<any[]> => { const r = await q; if (r.error) die(`${what}: ${r.error.message}`); return r.data ?? [] }

// ── what is there ────────────────────────────────────────────────────────────────
const home = await db.from('girls_wrestler_home_schools').select('wrestler_id').limit(1)
const tableReady = !home.error
const already = await rows(db.from('schools').select('id, display_name').eq('display_name', NAME), 'schools')
const inactive = await rows(db.from('inactive_school_seasons').select('*').in('school_id', MEMBERS).eq('season_id', SEASON).eq('gender', 'F'), 'inactive')
const nameRow = await rows(db.from('school_season_names').select('*').eq('school_id', OLD).eq('season_id', SEASON).eq('gender', 'F'), 'season name')
const listRow = await rows(db.from('girls_schools').select('*').eq('school_id', OLD), 'girls_schools')
const track = await rows(db.from('girls_track_teams').select('*').eq('school_id', OLD).eq('season_id', SEASON), 'track team')
const alias = await rows(db.from('school_aliases').select('*').eq('school_id', OLD).eq('alias', 'ACCO'), 'alias')
const roster = await rows(db.from('girls_season_rosters').select('*').eq('season_id', SEASON).eq('school_id', OLD), 'roster')
const events = await rows(db.from('girls_schedule_events').select('*').eq('season_id', SEASON).contains('teams', [OLD]), 'events')
const eventIds = events.map(e => e.id as string)
const matchups = eventIds.length ? await rows(db.from('girls_schedule_matchups').select('*').in('event_id', eventIds).or(`school_a.eq.${OLD},school_b.eq.${OLD}`), 'matchups') : []
const listings = await rows(db.from('girls_schedule_listings').select('*').eq('season_id', SEASON).eq('school_id', OLD), 'listings')
const tourn = (await rows(db.from('in_season_tournaments_girls').select('id, name').eq('season', LABEL), 'tournaments')).map(t => t.id as string)
const inT = async (t: string) => rows(db.from(t).select('*').eq('school_id', OLD).in('in_season_tournament_id', tourn), t)
const parts = await inT('in_season_tournament_participants_girls'), draws = await inT('in_season_tournament_draws_girls'), seeds = await inT('in_season_tournament_seeds_girls')
const ratings = await rows(db.from('wrestler_hammer_scores').select('*').in('school_id', MEMBERS).eq('season', LABEL).eq('gender', 'F'), 'ratings')
const transfers = await rows(db.from('girls_transfers').select('*').eq('season_id', SEASON).in('to_school_id', MEMBERS), 'transfers')
const coach = await rows(db.from('girls_coaches').select('*').eq('school_id', OLD).eq('season_id', SEASON).eq('title', 'Head Coach'), 'coach')
// this season's ranking rows of girls on the roster, filed under one of the three schools
const rosterIds = roster.map(r => r.wrestler_id as string).filter(Boolean)
const ranks = rosterIds.length ? await rows(db.from('individual_rankings').select('*').eq('gender', 'F').in('school_id', MEMBERS).in('wrestler_id', rosterIds).gte('created_at', '2026-12-01'), 'rankings') : []
// results already in for the team this season (expected: none)
const duals = await rows(db.from('dual_meets_girls').select('id').eq('season_id', SEASON).or(`team1_school_id.in.(${MEMBERS}),team2_school_id.in.(${MEMBERS})`), 'duals')
const bouts = tourn.length ? await rows(db.from('tournament_bouts_girls').select('id').in('in_season_tournament_id', tourn).or(`wrestler1_school_id.in.(${MEMBERS}),wrestler2_school_id.in.(${MEMBERS})`), 'bouts') : []
const logos = new Map((await rows(db.from('schools').select('id, display_name, logo_url').in('id', MEMBERS), 'logos')).map(s => [s.id as number, s]))

// the coach's list against the roster on file
const byName = new Map(roster.map(r => [norm(r.name as string), r]))
const tagged = COACH_LIST.map(c => ({ ...c, line: byName.get(norm(c.name)) ?? null }))
const notOnFile = tagged.filter(t => !t.line), unlinked = tagged.filter(t => t.line && !t.line.wrestler_id)
const notOnList = roster.filter(r => !COACH_LIST.some(c => norm(c.name) === norm(r.name as string)))

console.log(`\nGreater Egg Harbor Regional Girls Wrestling — ${APPLY ? 'APPLY' : 'DRY RUN (nothing changes)'}\n`)
console.log(`home-school table ready:            ${tableReady ? 'yes' : 'NO — run docs/migrations/20261215_girls_wrestler_home_schools.sql'}`)
console.log(`school "${NAME}" on file:  ${already.length ? `yes (id ${already[0].id})` : 'no — will be created'}`)
console.log(`\nMOVE from Absegami (276) to the new school, girls ${LABEL} only:`)
console.log(`  roster lines                        ${roster.length}`)
console.log(`  schedule events listing the team    ${events.length}  (host of ${events.filter(e => e.host_school_id === OLD).length})`)
console.log(`  schedule pairings (tri / quad)      ${matchups.length}`)
console.log(`  Track schedule lines                ${listings.length}`)
console.log(`  tournament team entries             ${parts.length}`)
console.log(`  tournament draw lines               ${draws.length}`)
console.log(`  tournament seed lines               ${seeds.length}`)
console.log(`  rating rows (${LABEL})              ${ratings.length}`)
console.log(`  ranking rows (this season's lists)  ${ranks.length}`)
console.log(`  Track team link                     ${track.length}`)
console.log(`  Track code alias "ACCO"             ${alias.length}`)
console.log(`  transfer log lines pointing at 276/288/284 (→ the team)  ${transfers.length}`)
console.log(`\nCHANGE:`)
console.log(`  merged-into rows now on file        ${inactive.length} (${inactive.map(i => `${i.school_id}→${i.merged_into_school_id}`).join(', ')}) → all three merged into the team`)
console.log(`  Absegami's co-op name row removed   ${nameRow.length} ("${nameRow[0]?.display_name ?? ''}")`)
console.log(`  Absegami on the girls list          "${listRow[0]?.display_name}" → "Absegami"`)
console.log(`\nADD:`)
console.log(`  the school, its logo, colors #2c3131 / #383a3b, district 12, region 12`)
console.log(`  3 member rows (school_coops), head coach Samantha Dingfeld`)
console.log(`  name matches at the team for        ${rosterIds.length} girls`)
console.log(`  home-school tags                    ${tagged.filter(t => t.line?.wrestler_id).length} of ${COACH_LIST.length} on the coach's list`)
for (const s of Object.keys(SCHOOL)) console.log(`      ${s.padEnd(12)} ${tagged.filter(t => t.school === s && t.line?.wrestler_id).length}`)
console.log(`\nNOT TAGGED:`)
console.log(`  on the coach's list, not on our roster: ${notOnFile.map(t => `${t.name} (${t.school})`).join(', ') || 'none'}`)
console.log(`  on our roster, no profile linked:       ${unlinked.map(t => t.name).join(', ') || 'none'}`)
console.log(`  on our roster, not on the coach's list: ${notOnList.map(r => r.name).join(', ') || 'none'} (left on the roster, no tag)`)
console.log(`\nRESULTS ALREADY IN for the team this season: ${duals.length} duals, ${bouts.length} tournament bouts`)
if (duals.length || bouts.length) console.log('  !! results exist: they are NOT moved by this script. Stop and look.')

if (!APPLY) { console.log('\nDry run only. Nothing changed.\n'); process.exit(0) }
if (!tableReady) die('the home-school table is not there yet')
if (already.length) die('the school is already on file: this was run before')
if (duals.length || bouts.length) die('results are already in for the team this season')

// ── backup ───────────────────────────────────────────────────────────────────────
mkdirSync('docs/migrations/backups', { recursive: true })
const backup = 'docs/migrations/backups/20261215_gehr_girls_team.json'
writeFileSync(backup, JSON.stringify({ at: new Date().toISOString(), inactive, nameRow, listRow, track, alias, roster, events, matchups, listings, parts, draws, seeds, ratings, ranks, transfers, coach }, null, 1))
console.log(`\nbackup → ${backup}`)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = async (what: string, q: any) => { const r = await q; if (r.error) die(`${what}: ${r.error.message}`); console.log(`  ok  ${what}`); return r.data }

// ── the school ───────────────────────────────────────────────────────────────────
const made = await run('school', db.from('schools').insert({
  display_name: NAME, is_nj: true, is_combined: false, county: 'Atlantic', section: 'South', athletic_conference: 'Cape-Atlantic League',
  primary_color: '#2c3131', secondary_color: '#383a3b', color_primary: '#2c3131', color_secondary: '#383a3b', color_tertiary: '#FFFFFF', header_background: '#2c3131',
}).select('id').single())
const NEW = made.id as number
console.log(`  new school id ${NEW}`)
const pub = (path: string) => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/school-logos/${path}`
const upload = async (file: string, path: string) => {
  const tmp = `/private/tmp/gehr_logo_${Date.now()}.png`
  execSync(`sips -Z 512 "${file}" --out "${tmp}"`, { stdio: 'ignore' })
  await run(`logo ${path}`, db.storage.from('school-logos').upload(path, readFileSync(tmp), { contentType: 'image/png', upsert: true, cacheControl: 'no-cache' }))
  return pub(path)
}
const teamLogo = await upload(`${GRAPHICS}/Greater Egg Harbor Regional Girls Wrestling.png`, `colored/512/${NEW}.png`)
const acitLogo = await upload(`${GRAPHICS}/ACIT Logo.png`, 'other/acit.png')
await run('school logo', db.from('schools').update({ logo_url: teamLogo }).eq('id', NEW))
await run('girls list', db.from('girls_schools').insert({ school_id: NEW, display_name: NAME, is_combined: true }))
await run('girls profile', db.from('girls_school_profiles').insert({ school_id: NEW, section: 'South', classification: null }))
await run('district', db.from('girls_school_districts').insert({ school_id: NEW, season_id: SEASON, district_id: 12 }))
await run('region', db.from('girls_school_regions').insert({ school_id: NEW, season_id: SEASON, region_id: 12 }))
await run('aliases', db.from('school_aliases').insert([{ school_id: NEW, alias: NAME, alias_type: 'display_name' }, { school_id: NEW, alias: 'Greater Egg Harbor Regional Girls Wrestling', alias_type: 'display_name' }, { school_id: NEW, alias: 'Greater Egg Harbor', alias_type: 'display_name' }, { school_id: NEW, alias: 'GEHR', alias_type: 'abbreviation' }]))
// the team's head coach (Kyle 2026-12-15)
await run('head coach', db.from('girls_coaches').insert({ school_id: NEW, season_id: SEASON, name: 'Samantha Dingfeld', title: 'Head Coach', email: process.env.GEHR_COACH_EMAIL ?? null, is_active: true }))

// ── the three schools: part of the team this season ──────────────────────────────
for (const m of MEMBERS) {
  const have = inactive.find(i => i.school_id === m)
  await run(`merged ${m} → ${NEW}`, have
    ? db.from('inactive_school_seasons').update({ merged_into_school_id: NEW }).eq('school_id', m).eq('season_id', SEASON).eq('gender', 'F')
    : db.from('inactive_school_seasons').insert({ school_id: m, season_id: SEASON, gender: 'F', merged_into_school_id: NEW }))
}
await run('member rows', db.from('school_coops').insert(MEMBERS.map(m => ({ coop_school_id: NEW, member_school_id: m, season: SEASON, gender: 'F', is_primary: false }))))
await run('team name for the season', db.from('school_season_names').upsert({ school_id: NEW, season_id: SEASON, gender: 'F', display_name: NAME }, { onConflict: 'school_id,season_id,gender' }))
if (nameRow.length) await run("Absegami's co-op name row off", db.from('school_season_names').delete().eq('school_id', OLD).eq('season_id', SEASON).eq('gender', 'F'))
await run('Absegami on the girls list', db.from('girls_schools').update({ display_name: 'Absegami', is_combined: false }).eq('school_id', OLD))

// ── the move ─────────────────────────────────────────────────────────────────────
await run('roster', db.from('girls_season_rosters').update({ school_id: NEW }).eq('season_id', SEASON).eq('school_id', OLD))
const swap = (id: number | null) => (id === OLD ? NEW : id)
for (const e of events) {
  const teams = (e.teams as number[]).map(t => swap(t)!)
  let key = e.key as string
  if (key.startsWith('dual|')) { const [, date, a, b] = key.split('|'); if (/^\d+$/.test(a) && /^\d+$/.test(b)) { const x = swap(Number(a))!, y = swap(Number(b))!; key = `dual|${date}|${Math.min(x, y)}|${Math.max(x, y)}` } else key = key.split('|').map(p => (p === String(OLD) ? String(NEW) : p)).join('|') }
  else if (key.startsWith('multi|')) key = key.split('|').map((p, i) => (i === 2 && p === String(OLD) ? String(NEW) : p)).join('|')
  // "Pennsville @ Absegami" → the team's name, the visitors back in A–Z order
  let name = (e.name as string | null) ?? null
  if (name && e.kind !== 'tournament' && /Absegami/.test(name)) {
    const [left, right] = name.replace(/Absegami(\/Cedar Creek\/Oakcrest)?/g, NAME).split(' @ ')
    name = [left.split(', ').sort((a, b) => a.localeCompare(b)).join(', '), right].filter(Boolean).join(' @ ')
  }
  await run(`event ${e.date_start} ${name}`, db.from('girls_schedule_events').update({ teams, key, name, host_school_id: swap(e.host_school_id), home_school_id: swap(e.home_school_id), away_school_id: swap(e.away_school_id) }).eq('id', e.id))
}
// pairings: school_a is the lower id (girls_schedule_matchups_check; the first run stopped here on 2026-12-15 and was finished by hand)
for (const m of matchups) { const other = (m.school_a === OLD ? m.school_b : m.school_a) as number; await run(`pairing ${other}`, db.from('girls_schedule_matchups').update({ school_a: Math.min(other, NEW), school_b: Math.max(other, NEW) }).eq('id', m.id)) }
if (listings.length) await run('Track schedule lines', db.from('girls_schedule_listings').update({ school_id: NEW }).in('id', listings.map(l => l.id)))
for (const [t, list] of [['in_season_tournament_participants_girls', parts], ['in_season_tournament_draws_girls', draws], ['in_season_tournament_seeds_girls', seeds]] as const)
  if (list.length) await run(t, db.from(t).update({ school_id: NEW }).in('id', list.map(x => x.id)))
if (ratings.length) await run('rating rows', db.from('wrestler_hammer_scores').update({ school_id: NEW }).in('school_id', MEMBERS).eq('season', LABEL).eq('gender', 'F'))
if (ranks.length) await run('ranking rows', db.from('individual_rankings').update({ school_id: NEW }).in('id', ranks.map(r => r.id)))
if (track.length) await run('Track team link', db.from('girls_track_teams').update({ school_id: NEW, season_name: NAME }).eq('school_id', OLD).eq('season_id', SEASON))
if (alias.length) await run('ACCO alias', db.from('school_aliases').update({ school_id: NEW }).in('id', alias.map(a => a.id)))
if (transfers.length) await run('transfer lines', db.from('girls_transfers').update({ to_school_id: NEW }).in('id', transfers.map(t => t.id)))
// later imports: these names at the team are these girls
const names = roster.filter(r => r.wrestler_id).map(r => ({ raw_name: r.name as string, school_id: NEW, wrestler_id: r.wrestler_id as string }))
if (names.length) await run('name matches', db.from('wrestler_name_aliases').upsert(names, { onConflict: 'raw_name,school_id' }))

// Jesenya Campos (ACIT, sophomore; Kyle 2026-12-15): no profile on file, so one is made, as + New wrestler does
const dupe = await rows(db.from('wrestlers').select('id').eq('gender', 'F').ilike('first_name', 'Jesenya').ilike('last_name', 'Campos'), 'dupe')
if (dupe.length) die('Jesenya Campos already has a profile')
const now = new Date().toISOString()
const jc = await run('Jesenya Campos profile', db.from('wrestlers').insert({ first_name: 'Jesenya', last_name: 'Campos', gender: 'F', is_stub: false, is_oos: false, graduation_year: 2029, grade: 'So', grade_confirmed_at: now, grade_confirmed_source: 'manual' }).select('id').single())
await run('her roster line', db.from('girls_season_rosters').insert({ season_id: SEASON, school_id: NEW, name: 'Jesenya Campos', weight: null, grade: 'So', wrestler_id: jc.id, match: 'wrestler', status: 'confirmed', reviewed_at: now, reviewed_by: BY }))
await run('her school history', db.from('wrestler_school_history').insert({ wrestler_id: jc.id, school_id: NEW, start_date: now.slice(0, 10), is_confirmed_transfer: false, created_via: 'initial' }))
await run('her name match', db.from('wrestler_name_aliases').upsert({ raw_name: 'Jesenya Campos', school_id: NEW, wrestler_id: jc.id }, { onConflict: 'raw_name,school_id' }))
const campos = tagged.find(t => t.name === 'Jesenya Campos')!
campos.line = { wrestler_id: jc.id }

// ── each girl's own school ───────────────────────────────────────────────────────
const tags = tagged.filter(t => t.line?.wrestler_id).map(t => {
  const sid = SCHOOL[t.school]
  return { season_id: SEASON, wrestler_id: t.line!.wrestler_id as string, school_id: sid, name: t.school, logo_url: sid ? (logos.get(sid)?.logo_url as string | null) ?? null : acitLogo, updated_by: BY }
})
await run(`home-school tags (${tags.length})`, db.from('girls_wrestler_home_schools').upsert(tags, { onConflict: 'season_id,wrestler_id' }))
await db.rpc('log_admin_activity', { p_admin_email: BY, p_action: 'gehr_girls_team', p_details: { new_school_id: NEW, backup, moved: { roster: roster.length, events: events.length, matchups: matchups.length, listings: listings.length, parts: parts.length, draws: draws.length, seeds: seeds.length, ratings: ratings.length, ranks: ranks.length }, tags: tags.length } }).then(r => { if (r.error) console.log('  (log not written:', r.error.message, ')') })
console.log(`\nDone. New school id ${NEW}.\n`)
