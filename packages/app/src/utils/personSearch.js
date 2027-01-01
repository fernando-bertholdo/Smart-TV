import {foldForSearch} from './accentFolding';
import {groupCredits} from './personCredits';

// A search for a person's name ("wes and", "christopher nolan") finds the person, but the title
// searches only find titles that carry the name. These pick the person the query names and turn
// their credits into the titles the search shows first.

const words = (text) => foldForSearch(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Every typed word starts a word of the name, in the name's order. "wes and" and "anderson" read
// as Wes Anderson; "wes kyra" does not.
export const nameAnswersQuery = (name, query) => {
	const typed = words(query);
	const nameWords = words(name);
	if (typed.length === 0 || typed.length > nameWords.length) return false;
	if (typed.some((w) => w.length < 2)) return false;
	let at = 0;
	for (const w of typed) {
		while (at < nameWords.length && !nameWords[at].startsWith(w)) at++;
		if (at === nameWords.length) return false;
		at++;
	}
	return true;
};

// The person a request search answered with whose name the query reads as. People come by
// popularity, so the first match is the one meant. One word ("nolan", "anderson") names a person
// only when that person leads the whole answer: otherwise it reads as a title or a common surname.
export const namedPerson = (query, results) => {
	const oneWord = words(query).length === 1;
	const list = results || [];
	for (let i = 0; i < list.length; i++) {
		const item = list[i];
		if (item.mediaType !== 'person') continue;
		if (!nameAnswersQuery(item.name, query)) continue;
		return oneWord && i !== 0 ? null : item;
	}
	return null;
};

// Someone who directed at least three titles is read as a director, anyone else as an actor.
export const roleFromCredits = (credits) => {
	const directed = new Set((credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.id));
	return directed.size >= 3 ? 'directing' : 'acting';
};

const yearOf = (item) => parseInt(String(item.releaseDate || item.firstAirDate || '').slice(0, 4), 10) || 0;
const asThemselves = (item) => /self|si mesm/i.test(item.character || '');
const byVotes = (a, b) => (b.voteCount || 0) - (a.voteCount || 0);

// What a director directed, newest first, then the rest of their work; for an actor, their roles
// by how many people voted on the title. One card per title, with the jobs joined, and only titles
// with a poster.
export const filmographyFor = (credits, limit = 30) => {
	const role = roleFromCredits(credits);
	const shown = (i) => Boolean(i.posterPath) && (i.mediaType === 'movie' || i.mediaType === 'tv');
	const crew = groupCredits((credits?.crew || []).filter(shown), true);
	const cast = groupCredits((credits?.cast || []).filter((i) => shown(i) && !asThemselves(i)), false);
	let ordered;
	if (role === 'directing') {
		const directed = crew.filter((i) => String(i.job || '').includes('Director')).sort((a, b) => yearOf(b) - yearOf(a));
		ordered = [...directed, ...crew.filter((i) => !directed.includes(i)).sort(byVotes), ...[...cast].sort(byVotes)];
	} else {
		ordered = [...[...cast].sort(byVotes), ...[...crew].sort(byVotes)];
	}
	const seen = new Set();
	return ordered.filter((i) => {
		const key = `${i.mediaType}:${i.id}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	}).slice(0, limit);
};
