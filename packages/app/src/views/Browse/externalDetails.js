// Local build: fills in the Home detail area for a focused title from an outside list.
//
// MDBList and IMDb rows hand over little more than a name, a year and a poster, and the app never
// looks such a title up, so the Home showed only those. Here the title is read on focus:
// - from Seerr (which reaches TMDB through the Moonbase proxy) by its TMDB id; a title with only an
//   IMDb id is found by Seerr's search, by that id first and then by name, matching type and year;
// - and from Moonbase's own TMDB lookup when Seerr can't, which also gives the stylized logo when
//   the plugin holds a TMDB key.
// What was read is kept for as long as the app is open.

import {fetchTmdbDetails} from '../../services/externalRowsApi';
import {getImageUrl, getMovie, getTv, search} from '../../services/seerrApi';

const TICKS_PER_MINUTE = 600000000;

const detailsCache = new Map();
const logoCache = new Map();

export const __resetExternalDetailsCache = () => {
	detailsCache.clear();
	logoCache.clear();
};

const isTvItem = (item) => item._seerrMediaType === 'tv' || item.Type === 'Series';

const keyOf = (item) => {
	const ids = item.ProviderIds || {};
	return `${isTvItem(item) ? 'tv' : 'movie'}:${ids.Tmdb || ids.Imdb || item.Id}`;
};

// The certification Brazil gives the title, or the US one when Brazil has none.
const certificationOf = (details, tv) => {
	let found = null;
	if (tv) {
		for (const r of details.contentRatings?.results || []) {
			if (r.iso_3166_1 !== 'BR' && r.iso_3166_1 !== 'US') continue;
			if (r.rating) found = r.iso_3166_1 === 'BR' || !found ? r.rating : found;
		}
		return found;
	}
	for (const r of details.releases?.results || []) {
		if (r.iso_3166_1 !== 'BR' && r.iso_3166_1 !== 'US') continue;
		const cert = (r.release_dates || []).map((d) => d.certification).find(Boolean);
		if (cert) found = r.iso_3166_1 === 'BR' || !found ? cert : found;
	}
	return found;
};

/** Seerr's movie or show details in the shape the detail area reads. */
export const fromSeerrDetails = (details, tv) => {
	if (!details) return null;
	const minutes = tv ? (details.episodeRunTime || [])[0] || 0 : details.runtime || 0;
	return {
		overview: details.overview || null,
		rating: details.voteAverage != null ? Math.round(details.voteAverage * 10) / 10 : null,
		genres: (details.genres || []).map((g) => g?.name).filter(Boolean),
		runTimeTicks: minutes ? minutes * TICKS_PER_MINUTE : null,
		officialRating: certificationOf(details, tv),
		backdropUrl: details.backdropPath ? getImageUrl(details.backdropPath, 'w1280') : null
	};
};

const fromMoonbaseDetails = (details) => (details ? {
	overview: details.overview || null,
	rating: details.rating ?? null,
	genres: Array.isArray(details.genres) ? details.genres.map((g) => (typeof g === 'string' ? g : g?.name)).filter(Boolean) : [],
	runTimeTicks: details.runTimeTicks || null,
	officialRating: details.officialRating || null,
	backdropUrl: details.backdropPath ? getImageUrl(details.backdropPath, 'w1280') : null
} : null);

const moonbaseLookup = (item) => {
	const ids = item.ProviderIds || {};
	if (!ids.Tmdb && !ids.Imdb) return Promise.resolve(null);
	return fetchTmdbDetails({type: isTvItem(item) ? 'tv' : 'movie', tmdbId: ids.Tmdb, imdbId: ids.Imdb}).catch(() => null);
};

const yearOf = (result) => (result.releaseDate || result.firstAirDate || '').slice(0, 4);

// The search hit of the right type, of the title's year when there is one.
export const pickSearchHit = (page, mediaType, year) => {
	const hits = (page?.results || []).filter((r) => r?.id && r.mediaType === mediaType);
	if (year) {
		const sameYear = hits.find((r) => yearOf(r) === String(year));
		if (sameYear) return sameYear;
	}
	return hits[0] || null;
};

const seerrTmdbId = async (item) => {
	const ids = item.ProviderIds || {};
	if (ids.Tmdb) return ids.Tmdb;
	if (!ids.Imdb) return null;
	const mediaType = isTvItem(item) ? 'tv' : 'movie';
	const byImdb = await search(ids.Imdb).catch(() => null);
	let hit = pickSearchHit(byImdb, mediaType, item.ProductionYear);
	if (!hit && item.Name) hit = pickSearchHit(await search(item.Name).catch(() => null), mediaType, item.ProductionYear);
	return hit ? hit.id : null;
};

const readDetails = async (item) => {
	const tv = isTvItem(item);
	const tmdbId = await seerrTmdbId(item).catch(() => null);
	if (tmdbId) {
		const details = await (tv ? getTv(tmdbId) : getMovie(tmdbId)).catch(() => null);
		const mapped = fromSeerrDetails(details, tv);
		if (mapped) return mapped;
	}
	return fromMoonbaseDetails(await moonbaseLookup(item));
};

const readLogo = async (item) => {
	const details = await moonbaseLookup(item);
	return details?.logoPath ? getImageUrl(details.logoPath, 'w500') : null;
};

const isComplete = (item) => Boolean(item.Overview && item.Genres?.length && item.RunTimeTicks);

/** Whether a focused item is one this fills in. */
export const needsExternalDetails = (item) => Boolean(item && item._external && !item._resolvedFromExternal && !item._detailsFilled);

/**
 * The focused outside title with what was found laid over what it had, or null when nothing more
 * was found. What the row gave always wins over what was looked up.
 */
export const fillExternalItem = async (item) => {
	if (!needsExternalDetails(item)) return null;
	const key = keyOf(item);
	const detailsPromise = isComplete(item)
		? Promise.resolve(null)
		: (detailsCache.has(key) ? Promise.resolve(detailsCache.get(key)) : readDetails(item).catch(() => null));
	const logoPromise = logoCache.has(key) ? Promise.resolve(logoCache.get(key)) : readLogo(item).catch(() => null);
	const [details, logo] = await Promise.all([detailsPromise, logoPromise]);
	logoCache.set(key, logo || null);
	if (details) detailsCache.set(key, details);
	if (!details && !logo) return null;

	const d = details || {};
	const filled = {
		...item,
		Overview: item.Overview || d.overview || null,
		CommunityRating: item.CommunityRating ?? d.rating ?? null,
		Genres: item.Genres?.length ? item.Genres : (d.genres || []),
		RunTimeTicks: item.RunTimeTicks || d.runTimeTicks || null,
		_detailsFilled: true
	};
	if (!filled.OfficialRating && d.officialRating) filled.OfficialRating = d.officialRating;
	if (!filled._externalBackdropUrl && d.backdropUrl) filled._externalBackdropUrl = d.backdropUrl;
	if (logo && !item.ImageTags?.Logo) filled._externalLogoUrl = logo;
	return filled;
};
