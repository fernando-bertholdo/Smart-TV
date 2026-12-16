import {fallbackQueries, resultLooksLike, searchSeerrTolerant, wordLooksLike} from './seerrSearchFallback';

const contratempo = {id: 411088, mediaType: 'movie', title: 'Um Contratempo', originalTitle: 'Contratiempo'};
const devoradores = {id: 1, mediaType: 'movie', title: 'Devoradores de Estrelas'};
const contraOTempo = {id: 2, mediaType: 'movie', title: 'Contra o Tempo'};

// A stand-in for TMDB: a title is found only when every query word starts one of its words.
const catalog = [contratempo, devoradores, contraOTempo, {id: 3, mediaType: 'movie', title: 'Contratempos'}];
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let calls = 0;
const fakeSearch = async (query) => {
	calls++;
	const q = fold(query).split(/\s+/).filter(Boolean);
	const results = catalog.filter((item) => [item.title, item.originalTitle].filter(Boolean).some((t) => {
		const tw = fold(t).split(/[^a-z0-9]+/);
		return q.every((w) => tw.some((x) => x.startsWith(w)));
	}));
	return {page: 1, totalResults: results.length, results};
};

beforeEach(() => { calls = 0; });

describe('wordLooksLike', () => {
	test('same word, start of the word, a slip', () => {
		expect(wordLooksLike('contratempo', 'contratempo')).toBe(true);
		expect(wordLooksLike('contratemp', 'contratempo')).toBe(true);
		expect(wordLooksLike('contratenpo', 'contratempo')).toBe(true);
		expect(wordLooksLike('contratenp', 'contratempo')).toBe(true);
		expect(wordLooksLike('estrlas', 'estrelas')).toBe(true);
	});
	test('short words need to be exact or a start', () => {
		expect(wordLooksLike('it', 'at')).toBe(false);
		expect(wordLooksLike('cas', 'casa')).toBe(true);
	});
	test('different words stay apart', () => {
		expect(wordLooksLike('contratempo', 'contrato')).toBe(false);
		expect(wordLooksLike('tempo', 'contra')).toBe(false);
	});
});

describe('resultLooksLike', () => {
	test('the original title counts too', () => {
		expect(resultLooksLike(contratempo, 'contratiempo')).toBe(true);
	});
	test('articles typed do not need to be in the title', () => {
		expect(resultLooksLike(contratempo, 'o contratempo')).toBe(true);
	});
	test('every meaningful word has to be there', () => {
		expect(resultLooksLike(contraOTempo, 'um contratempo')).toBe(false);
		expect(resultLooksLike(devoradores, 'devorador estrlas')).toBe(true);
	});
});

describe('fallbackQueries', () => {
	test('drops articles, then the longest word, then its start', () => {
		expect(fallbackQueries('o contratempo')).toEqual(['contratempo', 'contratemp', 'contratem', 'contrate', 'contrat', 'contra', 'contr']);
		expect(fallbackQueries('um contratenpo')).toEqual(['contratenpo', 'contratenp', 'contraten', 'contrate', 'contrat', 'contra', 'contr']);
		expect(fallbackQueries('devorador estrlas')).toEqual(['devorador', 'devorado', 'devorad', 'devora', 'devor']);
	});
	test('nothing looser for a query of only small words', () => {
		expect(fallbackQueries('o a')).toEqual([]);
		expect(fallbackQueries('up')).toEqual([]);
	});
});

describe('searchSeerrTolerant', () => {
	test('a query that finds something is sent once', async () => {
		const res = await searchSeerrTolerant(fakeSearch, 'um contratempo');
		expect(res.results.map((r) => r.id)).toEqual([411088]);
		expect(calls).toBe(1);
	});
	test.each([
		['o contratempo'],
		['um contratemp'],
		['um contratenpo'],
		['contratempo um']
	])('"%s" still finds Um Contratempo', async (query) => {
		const res = await searchSeerrTolerant(fakeSearch, query);
		expect(res.results.map((r) => r.id)).toContain(411088);
		expect(res.results.map((r) => r.id)).not.toContain(2);
	});
	test('a slip in a two-word title', async () => {
		const res = await searchSeerrTolerant(fakeSearch, 'devorador estrlas');
		expect(res.results.map((r) => r.id)).toEqual([1]);
	});
	test('other titles TMDB found for a slip do not stop the retry', async () => {
		const noisy = async (query) => (query === 'um contratenpo'
			? {page: 1, totalResults: 1, results: [{id: 9, mediaType: 'movie', title: 'Tenpo Ichiban'}]}
			: fakeSearch(query));
		const res = await searchSeerrTolerant(noisy, 'um contratenpo');
		expect(res.results.map((r) => r.id)).toEqual([411088, 3, 9]);
	});
	test('a person found by name is answer enough', async () => {
		calls = 0;
		const people = async () => { calls++; return {results: [{id: 7, mediaType: 'person', name: 'Ricardo Darin'}]}; };
		await searchSeerrTolerant(people, 'ricardo darin');
		expect(calls).toBe(1);
	});
	test('a short start that floods the page is not reached when a longer one works', async () => {
		const flood = async (query) => (query.length <= 7
			? {results: Array.from({length: 20}, (_, i) => ({id: 100 + i, mediaType: 'movie', title: `Contrato ${i}`}))}
			: fakeSearch(query));
		const res = await searchSeerrTolerant(flood, 'um contratenpo');
		expect(res.results[0].id).toBe(411088);
	});
	test('nothing close stays empty', async () => {
		const res = await searchSeerrTolerant(fakeSearch, 'xyzzy plugh');
		expect(res.results).toEqual([]);
	});
});
