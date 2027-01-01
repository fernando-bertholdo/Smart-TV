import {foldForSearch} from './accentFolding';

// Light query understanding and ranking for search, all done on the device with no extra request.
// A query like "oldboy 2003", "anime akira" or "série batman" carries a year or a kind that the
// server search would only read as more words to match. Those hints are taken out of the text that
// is searched and used to order the results instead.

const MOVIE_WORDS = new Set(['filme', 'filmes', 'movie', 'movies', 'film', 'pelicula']);
const TV_WORDS = new Set(['serie', 'series', 'tv', 'show', 'shows', 'seriado', 'novela']);
const ANIME_WORDS = new Set(['anime', 'animes']);
const YEAR = /^(19|20)\d\d$/;

const words = (text) => foldForSearch(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Hints are only taken out while other words remain, so a title that is just "1917" or "Anime"
// is still searched as typed.
export const parseSearchIntent = (query) => {
	const raw = (query || '').trim();
	const tokens = raw.split(/\s+/).filter(Boolean);
	const intent = {text: raw, year: null, type: null, anime: false};
	if (tokens.length < 2) return intent;
	const kept = [];
	tokens.forEach((token) => {
		const folded = words(token).join('');
		const others = tokens.length - 1;
		if (!intent.year && YEAR.test(folded) && others > 0) intent.year = Number(folded);
		else if (!intent.type && MOVIE_WORDS.has(folded)) intent.type = 'movie';
		else if (!intent.type && TV_WORDS.has(folded)) intent.type = 'tv';
		else if (!intent.anime && ANIME_WORDS.has(folded)) intent.anime = true;
		else kept.push(token);
	});
	// Everything was a hint ("filme 2003"), so search the query as typed.
	if (kept.length === 0) return {text: raw, year: null, type: null, anime: false};
	intent.text = kept.join(' ');
	return intent;
};

// How well a title answers the searched text: 3 the same title, 2 the title starts with it, 1 every
// searched word is in the title, 0 none of that (a match on the overview, the cast or a typo).
export const titleTier = (title, text) => {
	const q = words(text);
	const t = words(title);
	if (q.length === 0 || t.length === 0) return 0;
	const qs = q.join(' ');
	const ts = t.join(' ');
	if (ts === qs) return 3;
	if (ts.startsWith(`${qs} `)) return 2;
	const prefixHit = (word) => t.some((tw) => tw === word || (word.length >= 3 && tw.startsWith(word)));
	return q.every(prefixHit) ? 1 : 0;
};

const bestTier = (titles, text) => titles.reduce((best, title) => Math.max(best, title ? titleTier(title, text) : 0), 0);

const seerrYear = (item) => {
	const date = item.releaseDate || item.firstAirDate || '';
	return date ? Number(date.slice(0, 4)) : null;
};

const ANIMATION_GENRE = 16;
const looksAnime = (item) => (item.genreIds || []).includes(ANIMATION_GENRE) && item.originalLanguage === 'ja';

export const seerrTitleTier = (item, text) =>
	bestTier([item.title, item.name, item.originalTitle, item.originalName], text);

// The title tier leads, then the hints the query carried, then how many people voted on the title.
// Votes settle "oldboy" (10k votes for 2003, 2k for the 2013 remake) and "batman" (the 1966 series
// had come first) without any other signal.
export const seerrScore = (item, intent) => {
	let score = seerrTitleTier(item, intent.text) * 100;
	const year = seerrYear(item);
	if (intent.year && (year === intent.year || words(item.title || item.name).includes(String(intent.year)))) score += 150;
	if (intent.type && item.mediaType === intent.type) score += 60;
	if (intent.anime && looksAnime(item)) score += 60;
	score += Math.min(50, Math.log10((item.voteCount || 0) + 1) * 12);
	return score;
};

export const rankSeerrResults = (results, intent) => (results || [])
	.map((item, index) => ({item, index, score: seerrScore(item, intent)}))
	.sort((a, b) => b.score - a.score || a.index - b.index)
	.map((entry) => entry.item);

// Library results keep the server's order inside each tier, with the titles that match the query
// ahead of the ones the server found through the overview.
export const libraryTitleTier = (item, text) => bestTier([item.Name, item.OriginalTitle, item.SortName], text);

export const rankLibraryItems = (items, intent) => (items || [])
	.map((item, index) => {
		let score = libraryTitleTier(item, intent.text) * 10;
		if (intent.year && item.ProductionYear === intent.year) score += 15;
		return {item, index, score};
	})
	.sort((a, b) => b.score - a.score || a.index - b.index)
	.map((entry) => entry.item);

const tmdbIdOf = (item) => item?.ProviderIds?.Tmdb || item?.ProviderIds?.tmdb || null;

// A Seerr title the library already holds shows once, as the library item.
export const isOnServer = (seerrItem, ownedIds) =>
	seerrItem.mediaInfo?.jellyfinMediaId != null || ownedIds.has(String(seerrItem.id));

export const libraryTmdbIds = (items) => new Set((items || []).map(tmdbIdOf).filter(Boolean).map(String));

const SEERR_TYPE_FOR = {Movie: 'movie', Series: 'tv'};

// Movies and series that answer the query by title, from the library first and then from Seerr,
// with nothing twice. Empty when it would only repeat one row below: no title matches, or only
// library titles of a single kind.
export const topResults = (groups, seerrResults, intent, {perType = 5, seerrMax = 8} = {}) => {
	const library = [];
	const kinds = new Set();
	['movies', 'series'].forEach((key) => {
		const group = (groups || []).find((g) => g.key === key);
		if (!group) return;
		const matching = group.items.filter((item) => libraryTitleTier(item, intent.text) > 0);
		const wanted = intent.type ? matching.filter((item) => SEERR_TYPE_FOR[item.Type] === intent.type) : matching;
		if (wanted.length > 0) kinds.add(key);
		library.push(...wanted.slice(0, perType));
	});
	const owned = libraryTmdbIds((groups || []).flatMap((g) => g.items));
	const requestable = (seerrResults || [])
		.filter((item) => (item.mediaType === 'movie' || item.mediaType === 'tv') &&
			(!intent.type || item.mediaType === intent.type) &&
			seerrTitleTier(item, intent.text) > 0 && !isOnServer(item, owned))
		.slice(0, seerrMax);
	if (requestable.length === 0 && kinds.size < 2) return [];
	return [
		...library.map((item) => ({kind: 'jellyfin', item})),
		...requestable.map((item) => ({kind: 'seerr', item}))
	];
};

// The Movies and Series tabs hold what the library has and then what can be requested, so a title
// that is not on the server still has a Movies tab to be found in.
export const mergedTypeTab = (group, seerrResults, mediaType, ownedIds) => [
	...(group?.items || []).map((item) => ({kind: 'jellyfin', item})),
	...(seerrResults || [])
		.filter((item) => item.mediaType === mediaType && !isOnServer(item, ownedIds))
		.map((item) => ({kind: 'seerr', item}))
];

// A named person's titles lead the Movies and Series tabs, since the library search does not find
// them by the person's name, not even the ones the server has. A title the search already lists as a
// library item keeps that card instead.
export const withPersonTitles = (entries, personTitles, mediaType, ownedIds) => {
	const shown = new Set(entries.filter((e) => e.kind === 'seerr').map((e) => String(e.item.id)));
	const person = (personTitles || [])
		.filter((item) => item.mediaType === mediaType && !ownedIds.has(String(item.id)) && !shown.has(String(item.id)))
		.map((item) => ({kind: 'seerr', item}));
	const personIds = new Set(person.map((e) => String(e.item.id)));
	const library = entries.filter((e) => e.kind === 'jellyfin');
	const rest = entries.filter((e) => e.kind === 'seerr' && !personIds.has(String(e.item.id)));
	return [...library, ...person, ...rest];
};

// Four words or more read as a description ("filme de mafia do coppola"), where smart search leads.
// A shorter query is usually a title, where the title matches lead.
export const queryLooksDescriptive = (text) => (text || '').trim().split(/\s+/).filter(Boolean).length >= 4;

// Remakes and same-name titles ("Psicose" 1960 and 1998, three "Nosferatu") take one card in the top
// row and the All rows, the best ranked version, which carries the others so the card can say how
// many there are. The To request tab still lists every version on its own.
const versionKey = (item) => `${item.mediaType}:${words(item.title || item.name).join(' ')}`;

export const groupVersions = (results) => {
	const byKey = new Map();
	const out = [];
	(results || []).forEach((item) => {
		const key = versionKey(item);
		const first = byKey.get(key);
		if (first) {
			first._otherVersions.push(item);
			return;
		}
		const lead = {...item, _otherVersions: []};
		byKey.set(key, lead);
		out.push(lead);
	});
	return out;
};

const libraryYear = (item) => item.ProductionYear || null;
const yearOf = (entry) => (entry.kind === 'seerr' ? seerrYear(entry.item) : libraryYear(entry.item));
const decadeOf = (year) => (year ? Math.floor(year / 10) * 10 : null);

const ANIME_GENRES = new Set(['anime', 'animation', 'animacao']);
const isAnimeEntry = (entry) => (entry.kind === 'seerr'
	? looksAnime(entry.item)
	: (entry.item.Genres || []).some((g) => ANIME_GENRES.has(words(g).join(''))));

// The filters worth offering for what came back: a decade chip when the titles span more than one
// decade, and an anime chip when some are anime and some are not. A filter that would keep
// everything or nothing is no help, so it is left out.
export const availableFilters = (entries) => {
	const titled = (entries || []).filter((e) => e.kind === 'seerr' || e.item.Type === 'Movie' || e.item.Type === 'Series');
	const decades = [...new Set(titled.map((e) => decadeOf(yearOf(e))).filter(Boolean))].sort((a, b) => a - b);
	const anime = titled.filter(isAnimeEntry).length;
	const filters = [];
	if (decades.length > 1) decades.forEach((d) => filters.push({id: `decade:${d}`, decade: d}));
	if (anime > 0 && anime < titled.length) filters.push({id: 'anime', anime: true});
	return filters;
};

// Movies, series and requests outside the filter drop out; people, episodes and the rest stay, since
// a decade or anime says nothing about them.
export const passesFilter = (entry, filter) => {
	if (!filter) return true;
	// People, episodes and songs have no decade of their own, so a filter hides them.
	if (entry.kind !== 'seerr' && entry.item.Type !== 'Movie' && entry.item.Type !== 'Series') return false;
	if (filter.decade) return decadeOf(yearOf(entry)) === filter.decade;
	if (filter.anime) return isAnimeEntry(entry);
	return true;
};
