import {streamTitleText} from './streamTitle';

// Some languages ship one track per country, Portuguese from Brazil and from
// Portugal or Spanish from Spain and from Latin America, and files tend to tag
// both with the same language code. The country is then only in the track name,
// or in a region suffix on the tag, so these are the words that give it away.
const REGION_WORDS = {
	BR: ['brazil', 'brazilian', 'brasil', 'brasileiro', 'brasileira'],
	PT: ['portugal', 'european', 'europeu', 'europeia'],
	ES: ['spain', 'castilian', 'castellano', 'españa', 'espana', 'european'],
	MX: ['latin', 'latino', 'latam', 'latinoamerica', 'latinoamérica', 'mexico', 'méxico'],
	AR: ['latin', 'latino', 'latam', 'latinoamerica', 'latinoamérica', 'argentina'],
	CO: ['latin', 'latino', 'latam', 'latinoamerica', 'latinoamérica', 'colombia'],
	CL: ['latin', 'latino', 'latam', 'latinoamerica', 'latinoamérica', 'chile'],
	CA: ['canada', 'canadian', 'canadien', 'québec', 'quebec'],
	FR: ['france', 'european', 'parisian']
};

const REGION_TAG = /^[a-z]{2,3}[-_]([a-z]{2}|\d{3})\b/i;

/**
 * The two letter country in a language tag such as pt-BR, or '' when it names none.
 *
 * @param {string} [tag]
 * @returns {string}
 */
export const regionOf = (tag) => {
	const match = REGION_TAG.exec(String(tag || '').trim());
	return match ? match[1].toUpperCase() : '';
};

const words = (text) => text.split(/[^a-z0-9à-ÿ]+/i).filter(Boolean);

/**
 * Whether a subtitle track says it was made for this country, either through a
 * region on its language tag or a country word in its name.
 *
 * @param {Object} stream - a track in either the player's or the server's shape
 * @param {string} region - two letter country, as regionOf returns
 * @returns {boolean}
 */
export const streamNamesRegion = (stream, region) => {
	if (!region) return false;
	const tagRegion = regionOf(stream?.language || stream?.Language);
	if (tagRegion) return tagRegion === region;
	const known = REGION_WORDS[region];
	const titleWords = words(streamTitleText(stream));
	if (titleWords.indexOf(region.toLowerCase()) >= 0) return true;
	return !!known && titleWords.some((word) => known.indexOf(word) >= 0);
};

/**
 * The country the viewer is in, from the interface language when it names one and
 * from the browser's otherwise. '' when neither does.
 *
 * @param {string} [uiLanguage]
 * @returns {string}
 */
export const viewerRegion = (uiLanguage) =>
	regionOf(uiLanguage) || (typeof navigator !== 'undefined' ? regionOf(navigator.language) : '');
