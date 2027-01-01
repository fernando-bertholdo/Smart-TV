import {foldForSearch} from './accentFolding';

// The library keeps the Oscar winners and nominees in collections named "Oscar · Melhor Filme",
// "Oscar · Direção" and so on. A search that asks for the award ("oscar melhor", "oscar direção")
// opens the one it names, so the titles show instead of a row of collection posters.

const AWARD_WORDS = new Set(['oscar', 'oscars', 'vencedor', 'vencedores', 'indicado']);
const FILLER_WORDS = new Set(['o', 'a', 'os', 'as', 'do', 'da', 'de', 'dos', 'das', 'the', 'of', 'best',
	'melhor', 'melhores', 'filmes']);

const words = (text) => foldForSearch(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

export const queryAsksForAward = (query) => words(query).some((w) => AWARD_WORDS.has(w));

// The award collection the query names, by index into names. Each word the query shares with a
// name counts; with no category word ("oscar melhor"), Best Picture stands for the award.
export const awardCollectionIndex = (query, names) => {
	if (!queryAsksForAward(query)) return null;
	const all = words(query);
	const typed = all.filter((w) => !AWARD_WORDS.has(w) && !FILLER_WORDS.has(w));
	const wantsWinners = all.some((w) => w.startsWith('vencedor'));
	let best = null;
	let bestScore = -Infinity;
	(names || []).forEach((name, i) => {
		const nameWords = words(name);
		if (!nameWords.includes('oscar')) return;
		let score = 0;
		typed.forEach((w) => {
			if (nameWords.some((n) => n.startsWith(w))) score += 2;
		});
		const isBestPicture = nameWords.includes('filme') && !nameWords.includes('internacional');
		const isWinners = nameWords.some((n) => n.startsWith('vencedor'));
		if (typed.length === 0 && (wantsWinners ? isWinners : isBestPicture)) score += 1;
		// Of two names the query matches as well, the shorter one is the category itself.
		score = score * 100 - nameWords.length;
		if (score > bestScore) {
			best = i;
			bestScore = score;
		}
	});
	if (best === null || (typed.length > 0 && bestScore < 100)) return null;
	return best;
};
