// Self-check for one Continue Watching card per series: node src/utils/seriesCards.check.mjs
import assert from 'node:assert/strict'
import { oneCardPerSeries, withoutSeriesShown } from './seriesCards.js'

const MINUTE = 60 * 10000000
const ep = (Id, { series = 'aot', episode, played = false, ticks = 0, lastPlayed, Type = 'Episode' } = {}) => ({
  Id,
  Type,
  SeriesId: series,
  ParentIndexNumber: 4,
  IndexNumber: episode,
  UserData: { Played: played, PlaybackPositionTicks: ticks, ...(lastPlayed ? { LastPlayedDate: lastPlayed } : {}) },
})
const run = async (resume, nextUp, played, after = {}, asked = []) => {
  const kept = await oneCardPerSeries({
    resume,
    nextUp,
    played,
    episodeAfter: async (episode) => {
      asked.push(episode.Id)
      if (!(episode.Id in after)) throw new Error('unexpected')
      return after[episode.Id]
    },
  })
  return { resume: kept.resume.map((it) => it.Id), nextUp: kept.nextUp.map((it) => it.Id) }
}

// Autoplay ran 17 to 23 overnight, then the viewer finished 17 again and stopped early in 18.
const e17 = ep('e17', { episode: 17, played: true, lastPlayed: '2026-12-10T22:11:00Z' })
const e18 = ep('e18', { episode: 18, played: true, ticks: 75 * 10000000, lastPlayed: '2026-12-10T22:14:00Z' })
const e22 = ep('e22', { episode: 22, played: true, lastPlayed: '2026-12-10T10:29:00Z' })
const e23 = ep('e23', { episode: 23, ticks: 7 * MINUTE, lastPlayed: '2026-12-10T10:36:00Z' })
const movie = ep('movie', { Type: 'Movie', series: '' })

// A rewatch keeps one card, at the episode after the last one finished.
let asked = []
assert.deepEqual(await run([e18, e23, movie], [e23], [e18, e17, e22], { e17: e18 }, asked), { resume: ['e18', 'movie'], nextUp: [] })
assert.deepEqual(asked, ['e17'])

// A part watched episode past two minutes is the card.
const later = ep('e18', { episode: 18, played: true, ticks: 5 * MINUTE, lastPlayed: '2026-12-10T22:20:00Z' })
assert.deepEqual((await run([e23, later], [], [later, e17, e22])).resume, ['e18'])

// The furthest finished episode keeps the server's Next Up card, without asking.
asked = []
const e23Done = ep('e23', { episode: 23, played: true, lastPlayed: '2026-12-10T23:00:00Z' })
assert.deepEqual(await run([], [ep('e24', { episode: 24 })], [e23Done, e22], {}, asked), { resume: [], nextUp: ['e24'] })
assert.deepEqual(asked, [])

// The episode after a rewatched one is added even when marked played, dated by its series.
const e18Done = ep('e18', { episode: 18, played: true, lastPlayed: '2026-12-10T23:00:00Z' })
const e19 = ep('e19', { episode: 19, played: true, lastPlayed: '2026-12-10T09:16:00Z' })
const kept = await oneCardPerSeries({ resume: [e23], nextUp: [], played: [e18Done, e17, e22, e19], episodeAfter: async () => e19 })
assert.deepEqual(kept.resume, [])
assert.deepEqual(
  kept.nextUp.map((it) => it.Id),
  ['e19'],
)
assert.equal(kept.nextUp[0].UserData.LastPlayedDate, '2026-12-10T23:00:00Z')

// A rewatched finale takes the series off the row.
const finale = ep('e28', { episode: 28, played: true, lastPlayed: '2026-12-11T00:00:00Z' })
const e30 = ep('e30', { episode: 30, played: true, lastPlayed: '2026-12-10T00:00:00Z' })
assert.deepEqual(await run([e23], [], [finale, e30], { e28: null }), { resume: [], nextUp: [] })

// A failed lookup keeps the series' first card.
assert.deepEqual((await run([e18, e23], [], [e18, e17, e22])).resume, ['e18'])

// Other series and movies are left alone.
const other = ep('x1', { series: 'other', episode: 3, ticks: 10 * MINUTE, lastPlayed: '2026-12-09T00:00:00Z' })
assert.deepEqual(await run([movie, other], [], []), { resume: ['movie', 'x1'], nextUp: [] })

// A later page doesn't bring a second card of a series already on the row.
assert.deepEqual(
  withoutSeriesShown([e18], [e18, e23, other, movie]).map((it) => it.Id),
  ['e18', 'x1', 'movie'],
)

console.log('seriesCards ok')
