// Below this much progress a part watched episode doesn't move its series' card on its own, so opening an
// old episode by mistake leaves the card where it was. Jellyfin counts in ticks of 100 ns.
export const SERIES_CARD_MIN_TICKS = 2 * 60 * 10000000;

const seriesKey = (item) => (item?.Type === 'Episode' && item.SeriesId ? item.SeriesId : null);
const lastPlayedOf = (item) => item?.UserData?.LastPlayedDate || '';
const ticksOf = (item) => item?.UserData?.PlaybackPositionTicks || 0;
const isPlayed = (item) => !!item?.UserData?.Played;
const isPartWay = (item) => ticksOf(item) > 0;
const countsOnItsOwn = (item) => !isPartWay(item) || ticksOf(item) >= SERIES_CARD_MIN_TICKS;
const byEpisodeOrder = (a, b) =>
	((a.ParentIndexNumber || 0) - (b.ParentIndexNumber || 0)) || ((a.IndexNumber || 0) - (b.IndexNumber || 0));

const cardFor = async (cards, played, episodeAfter) => {
	// The row's copy of an episode is the one to show, so it wins over the played list's copy.
	const byId = new Map();
	played.forEach((item) => byId.set(item.Id, item));
	cards.forEach((item) => byId.set(item.Id, item));
	const all = Array.from(byId.values());
	const watched = all.filter((item) => lastPlayedOf(item) && (isPlayed(item) || isPartWay(item)));
	if (!watched.length) return cards[0];

	const firm = watched.filter(countsOnItsOwn);
	const pool = firm.length ? firm : watched;
	const last = pool.reduce((a, b) => (lastPlayedOf(b) > lastPlayedOf(a) ? b : a));
	if (isPartWay(last) && (countsOnItsOwn(last) || !firm.length)) return last;

	// The last episode played was finished. When it is also the furthest one played, the server's
	// Next Up already points at the one after it.
	const finished = all.filter(isPlayed);
	const furthest = finished.length ? finished.reduce((a, b) => (byEpisodeOrder(a, b) >= 0 ? a : b)) : null;
	if (furthest && furthest.Id === last.Id) {
		const nextUp = cards.find((item) => !isPlayed(item) && !isPartWay(item));
		if (nextUp) return nextUp;
	}

	try {
		const next = await episodeAfter(last);
		if (!next) return null;
		const inRow = cards.find((item) => item.Id === next.Id);
		if (inRow) return inRow;
		// Sorted with the rest of the row by when its series was last played.
		return {...next, UserData: {...next.UserData, LastPlayedDate: lastPlayedOf(last)}};
	} catch (e) {
		return cards[0];
	}
};

// Continue Watching lists every episode left part way and Next Up adds one more per series, so a series
// the viewer jumped around in can fill several cards of the merged row. This keeps one card per series,
// chosen by the episode played last rather than the furthest one: left part way, that episode; finished,
// the one after it, even when autoplay already marked it played while nobody watched. Next Up follows the
// furthest played episode, so when the last one played is an earlier one, episodeAfter(episode) is asked
// for what follows it. It answers null after a series' last episode, and the series leaves the row. If it
// throws, the series keeps its first card. played holds the user's played episodes, newest first.
// Answers the resume and next up lists with only each series' card left in them.
export const oneCardPerSeries = async ({resume = [], nextUp = [], played = [], episodeAfter}) => {
	const groups = new Map();
	[...resume, ...nextUp].forEach((item) => {
		const key = seriesKey(item);
		if (!key) return;
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(item);
	});
	if (!groups.size) return {resume, nextUp};

	const playedBySeries = new Map();
	played.forEach((item) => {
		const key = seriesKey(item);
		if (!key || !groups.has(key)) return;
		if (!playedBySeries.has(key)) playedBySeries.set(key, []);
		playedBySeries.get(key).push(item);
	});

	const cards = new Map();
	await Promise.all(Array.from(groups.entries()).map(async ([key, items]) => {
		cards.set(key, await cardFor(items, playedBySeries.get(key) || [], episodeAfter));
	}));

	const keeps = (item) => {
		const key = seriesKey(item);
		return !key || cards.get(key)?.Id === item.Id;
	};
	const keptResume = resume.filter(keeps);
	const keptNextUp = nextUp.filter(keeps);
	const listed = new Set([...keptResume, ...keptNextUp].map((item) => item.Id));
	cards.forEach((card) => {
		if (card && !listed.has(card.Id)) keptNextUp.push(card);
	});
	return {resume: keptResume, nextUp: keptNextUp};
};

// Asks the server for the episode after episode in its series, with the fields the home rows draw.
export const episodeAfterFrom = (api, fields) => async (episode) => {
	const list = await api.getEpisodes(episode.SeriesId);
	const episodes = (list?.Items || []).filter((item) => item.LocationType !== 'Virtual');
	const index = episodes.findIndex((item) => item.Id === episode.Id);
	if (index < 0) throw new Error('Episode not in its series');
	const next = episodes[index + 1];
	if (!next) return null;
	const full = await api.getItems({Ids: next.Id, Fields: fields});
	return full?.Items?.[0] || next;
};
