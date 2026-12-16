import {foldForSearch} from './accentFolding';

// TMDB, behind Seerr, only answers a query when every word is spelled the way the title has it:
// "um contratempo" finds Um Contratempo (2017), but "o contratempo", "um contratemp" (still typing)
// and "um contratenpo" (a slip) find nothing. When the query comes back empty, it is retried with
// looser versions, and only titles that still look like what was typed are kept.

const STOP_WORDS = new Set([
	// pt
	'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'pra', 'com',
	// en
	'the', 'an', 'of', 'and', 'in', 'on', 'to', 'for',
	// es
	'el', 'la', 'los', 'las', 'un', 'una', 'del', 'y', 'en'
]);

const words = (text) => foldForSearch(text || '').split(/[^a-z0-9]+/).filter(Boolean);
const meaningful = (list) => list.filter((word) => !STOP_WORDS.has(word));

// Edit distance with adjacent swaps, stopping early past the limit.
const editDistance = (a, b, limit) => {
	if (Math.abs(a.length - b.length) > limit) return limit + 1;
	let prev2 = null;
	let prev = Array.from({length: b.length + 1}, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		let best = i;
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
			if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, prev2[j - 2] + 1);
			row.push(value);
			best = Math.min(best, value);
		}
		if (best > limit) return limit + 1;
		prev2 = prev;
		prev = row;
	}
	return prev[b.length];
};

const allowedSlips = (word) => (word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0);

// A typed word matches a title word when it is the same, the start of it (still typing), or one or
// two letters off (a slip), the start included: "contratenp" still matches "contratempo".
export const wordLooksLike = (typed, titleWord) => {
	if (typed === titleWord || titleWord.startsWith(typed)) return true;
	const slips = allowedSlips(typed);
	if (slips === 0) return false;
	if (editDistance(typed, titleWord, slips) <= slips) return true;
	return titleWord.length > typed.length && editDistance(typed, titleWord.slice(0, typed.length), slips) <= slips;
};

const titlesOf = (item) => [item.title, item.name, item.originalTitle, item.originalName].filter(Boolean);

// Every meaningful word typed has to show up in one of the title's names.
export const resultLooksLike = (item, text) => {
	const typed = meaningful(words(text));
	if (typed.length === 0) return false;
	return titlesOf(item).some((title) => {
		const titleWords = words(title);
		return typed.every((word) => titleWords.some((tw) => wordLooksLike(word, tw)));
	});
};

// The looser queries to try, in order, none equal to the one already sent.
export const fallbackQueries = (text) => {
	const all = words(text);
	const kept = meaningful(all);
	const tried = new Set([all.join(' ')]);
	const out = [];
	const add = (query) => {
		if (query && query.length >= 3 && !tried.has(query)) {
			tried.add(query);
			out.push(query);
		}
	};
	// Without the articles: "o contratempo" -> "contratempo", "um contratemp" -> "contratemp".
	add(kept.join(' '));
	// The longest word alone, then its start one letter shorter at a time, so a slip later in the
	// word still finds the title ("contratenpo" -> "contrate") before a short start that matches
	// too many titles to keep the right one on the first page.
	const longest = kept.reduce((best, word) => (word.length > best.length ? word : best), '');
	if (kept.length > 1) add(longest);
	if (longest.length >= 7) {
		for (let len = longest.length - 1; len >= Math.max(5, longest.length - 6); len--) add(longest.slice(0, len));
	}
	return out;
};

// Runs the search, and when nothing it found looks like what was typed (empty, or only other titles
// that TMDB matched some other way, as for "um contratenpo"), the looser queries one at a time.
// The close titles they find go first, ahead of whatever the first answer had.
// isStale stops the retries once a newer search has started.
export const searchSeerrTolerant = async (search, text, isStale = () => false) => {
	const first = await search(text);
	const firstResults = first?.results || [];
	if (firstResults.some((r) => resultLooksLike(r, text))) return first;
	for (const query of fallbackQueries(text)) {
		if (isStale()) return first;
		// eslint-disable-next-line no-await-in-loop
		const res = await search(query).catch(() => null);
		const close = (res?.results || []).filter((r) => r.mediaType !== 'person' && resultLooksLike(r, text));
		if (close.length > 0) {
			const ids = new Set(close.map((r) => `${r.mediaType}:${r.id}`));
			const results = [...close, ...firstResults.filter((r) => !ids.has(`${r.mediaType}:${r.id}`))];
			return {...(first || {}), results, totalResults: results.length, fallbackQuery: query};
		}
	}
	return first;
};
