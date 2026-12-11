// One Continue Watching card per series.
//
// Continue Watching lists every episode left part way and Next Up adds one more per series, so a series
// the viewer jumped around in fills several cards of the merged row. This keeps one card per series,
// chosen by the episode played last rather than the furthest one: left part way, that episode; finished,
// the one after it, even when autoplay already marked it played while nobody watched. Going back to an
// earlier episode says where the viewer wants to pick up.
//
// Next Up follows the furthest played episode, so when the last one played is an earlier one,
// episodeAfter(episode) is asked for what follows it. It answers null after a series' last episode, and
// the series leaves the row. If it throws, the series keeps the card it had first.

// Below this much progress a part watched episode doesn't move its series' card on its own, so opening an
// old episode by mistake leaves the card where it was. Jellyfin counts in ticks of 100 ns.
export const SERIES_CARD_MIN_TICKS = 2 * 60 * 10000000

export const seriesKey = (item) => (item && item.Type === 'Episode' && item.SeriesId ? item.SeriesId : null)
const lastPlayedOf = (item) => (item && item.UserData && item.UserData.LastPlayedDate) || ''
const ticksOf = (item) => (item && item.UserData && item.UserData.PlaybackPositionTicks) || 0
const isPlayed = (item) => !!(item && item.UserData && item.UserData.Played)
const isPartWay = (item) => ticksOf(item) > 0
const countsOnItsOwn = (item) => !isPartWay(item) || ticksOf(item) >= SERIES_CARD_MIN_TICKS
const byEpisodeOrder = (a, b) => (a.ParentIndexNumber || 0) - (b.ParentIndexNumber || 0) || (a.IndexNumber || 0) - (b.IndexNumber || 0)

const cardFor = async (cards, played, episodeAfter) => {
  // The row's copy of an episode is the one to show, so it wins over the played list's copy.
  const byId = {}
  played.forEach((it) => (byId[it.Id] = it))
  cards.forEach((it) => (byId[it.Id] = it))
  const all = Object.keys(byId).map((id) => byId[id])
  const watched = all.filter((it) => lastPlayedOf(it) && (isPlayed(it) || isPartWay(it)))
  if (!watched.length) return cards[0]

  const firm = watched.filter(countsOnItsOwn)
  const pool = firm.length ? firm : watched
  const last = pool.reduce((a, b) => (lastPlayedOf(b) > lastPlayedOf(a) ? b : a))
  if (isPartWay(last) && (countsOnItsOwn(last) || !firm.length)) return last

  // The last episode played was finished. When it is also the furthest one played, the server's Next Up
  // already points at the one after it.
  const finished = all.filter(isPlayed)
  const furthest = finished.length ? finished.reduce((a, b) => (byEpisodeOrder(a, b) >= 0 ? a : b)) : null
  if (furthest && furthest.Id === last.Id) {
    const queued = cards.find((it) => !isPlayed(it) && !isPartWay(it))
    if (queued) return queued
  }

  try {
    const next = await episodeAfter(last)
    if (!next) return null
    const inRow = cards.find((it) => it.Id === next.Id)
    if (inRow) return inRow
    // Sorted with the rest of the row by when its series was last played.
    return { ...next, UserData: { ...next.UserData, LastPlayedDate: lastPlayedOf(last) } }
  } catch (e) {
    return cards[0]
  }
}

// Answers { resume, nextUp } with only each series' card left in them. A card neither list held goes at
// the end of nextUp. played holds the user's played episodes, newest first.
export const oneCardPerSeries = async ({ resume = [], nextUp = [], played = [], episodeAfter }) => {
  const groups = {}
  const order = []
  resume.concat(nextUp).forEach((it) => {
    const key = seriesKey(it)
    if (!key) return
    if (!groups[key]) {
      groups[key] = []
      order.push(key)
    }
    groups[key].push(it)
  })
  if (!order.length) return { resume, nextUp }

  const playedBySeries = {}
  played.forEach((it) => {
    const key = seriesKey(it)
    if (!key || !groups[key]) return
    ;(playedBySeries[key] = playedBySeries[key] || []).push(it)
  })

  const cards = {}
  await Promise.all(order.map(async (key) => (cards[key] = await cardFor(groups[key], playedBySeries[key] || [], episodeAfter))))

  const keeps = (it) => {
    const key = seriesKey(it)
    return !key || (cards[key] && cards[key].Id === it.Id)
  }
  const keptResume = resume.filter(keeps)
  const keptNextUp = nextUp.filter(keeps)
  const listed = {}
  keptResume.concat(keptNextUp).forEach((it) => (listed[it.Id] = true))
  order.forEach((key) => {
    const card = cards[key]
    if (card && !listed[card.Id]) keptNextUp.push(card)
  })
  return { resume: keptResume, nextUp: keptNextUp }
}

// Leaves out the items of a later page whose series already has a card on the row.
export const withoutSeriesShown = (shown, items) => {
  const ids = {}
  const series = {}
  shown.forEach((it) => {
    ids[it.Id] = true
    const key = seriesKey(it)
    if (key) series[key] = true
  })
  return items.filter((it) => ids[it.Id] || !series[seriesKey(it)])
}

// Asks the server for the episode after episode in its series, read with the fields the home rows draw.
export const episodeAfterFrom = (api, fields) => async (episode) => {
  const list = await api.getEpisodes(episode.SeriesId)
  const episodes = ((list && list.Items) || []).filter((it) => it.LocationType !== 'Virtual')
  const index = episodes.findIndex((it) => it.Id === episode.Id)
  if (index < 0) throw new Error('Episode not in its series')
  const next = episodes[index + 1]
  if (!next) return null
  const full = await api.getItems({ Ids: next.Id, Fields: fields })
  return (full && full.Items && full.Items[0]) || next
}
