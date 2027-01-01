import {
	parseSearchIntent,
	titleTier,
	rankSeerrResults,
	rankLibraryItems,
	topResults,
	mergedTypeTab,
	libraryTmdbIds,
	queryLooksDescriptive,
	groupVersions,
	availableFilters,
	passesFilter
} from './searchRanking';

const movie = (id, title, year, voteCount, extra = {}) => ({id, mediaType: 'movie', title, releaseDate: `${year}-01-01`, voteCount, ...extra});
const tv = (id, name, year, voteCount, extra = {}) => ({id, mediaType: 'tv', name, firstAirDate: `${year}-01-01`, voteCount, ...extra});

describe('parseSearchIntent', () => {
	test('takes a year out of the searched text', () => {
		expect(parseSearchIntent('oldboy 2003')).toEqual({text: 'oldboy', year: 2003, type: null, anime: false});
	});

	test('reads kind words in Portuguese and English', () => {
		expect(parseSearchIntent('série batman')).toMatchObject({text: 'batman', type: 'tv'});
		expect(parseSearchIntent('filme duna')).toMatchObject({text: 'duna', type: 'movie'});
		expect(parseSearchIntent('anime akira')).toMatchObject({text: 'akira', anime: true});
	});

	test('leaves a title that is only a year or a kind word alone', () => {
		expect(parseSearchIntent('1917')).toEqual({text: '1917', year: null, type: null, anime: false});
		expect(parseSearchIntent('filme 2003')).toEqual({text: 'filme 2003', year: null, type: null, anime: false});
	});
});

describe('titleTier', () => {
	test('ranks same title over a title that starts with it over word matches', () => {
		expect(titleTier('Oldboy', 'oldboy')).toBe(3);
		expect(titleTier('Oldboy: Dias de Vingança', 'oldboy')).toBe(2);
		expect(titleTier('O Senhor dos Anéis: A Sociedade do Anel', 'senhor aneis sociedade')).toBe(1);
		expect(titleTier('Bom Comportamento', 'ela')).toBe(0);
	});

	test('folds accents and case', () => {
		expect(titleTier('Psicose', 'PSICOSE')).toBe(3);
		expect(titleTier('Devoradores de Estrelas', 'devorador estrelas')).toBe(1);
	});
});

describe('rankSeerrResults', () => {
	test('puts the original Oldboy above the remake and the 2022 Batman above the 1966 series', () => {
		const oldboy = rankSeerrResults([
			movie(1, 'Oldboy: Dias de Vingança', 2013, 2242),
			movie(2, 'Oldboy', 2003, 10523),
			movie(3, 'Super Oldboy', 2016, 1)
		], parseSearchIntent('oldboy'));
		expect(oldboy.map((r) => r.id)).toEqual([2, 1, 3]);

		const batman = rankSeerrResults([
			tv(10, 'Batman e Robin', 1966, 635),
			tv(11, 'Batman: A Série Animada', 1992, 1956),
			movie(12, 'Batman', 2022, 13064)
		], parseSearchIntent('batman'));
		expect(batman[0].id).toBe(12);
	});

	test('a year in the query picks that version', () => {
		const ranked = rankSeerrResults([
			movie(1, 'Psicose', 1960, 11544),
			movie(2, 'Psicose', 1998, 1098)
		], parseSearchIntent('psicose 1998'));
		expect(ranked[0].id).toBe(2);
	});

	test('a kind word picks the series over the film', () => {
		const ranked = rankSeerrResults([
			movie(1, 'Fargo', 1996, 9698),
			tv(2, 'Fargo', 2014, 3579)
		], parseSearchIntent('serie fargo'));
		expect(ranked[0].id).toBe(2);
	});

	test('anime prefers Japanese animation', () => {
		const ranked = rankSeerrResults([
			movie(1, 'Akira', 2016, 50),
			movie(2, 'Akira', 1988, 40, {genreIds: [16], originalLanguage: 'ja'})
		], parseSearchIntent('anime akira'));
		expect(ranked[0].id).toBe(2);
	});
});

describe('rankLibraryItems', () => {
	test('title matches come before overview matches, keeping server order otherwise', () => {
		const ranked = rankLibraryItems([
			{Id: 'a', Name: 'Bom Comportamento'},
			{Id: 'b', Name: 'Ela'},
			{Id: 'c', Name: 'Pobres Criaturas'}
		], parseSearchIntent('ela'));
		expect(ranked.map((i) => i.Id)).toEqual(['b', 'a', 'c']);
	});
});

describe('topResults and mergedTypeTab', () => {
	const groups = [
		{key: 'movies', items: [
			{Id: 'p', Type: 'Movie', Name: 'Parasita', ProviderIds: {Tmdb: '496243'}},
			{Id: 's', Type: 'Movie', Name: 'O Esquadrão Suicida', ProviderIds: {Tmdb: '436969'}}
		]}
	];
	const seerr = [
		movie(496243, 'Parasita', 2019, 21927),
		movie(93, 'Parasita', 1982, 93),
		tv(7, 'Coração Parasita', 2026, 0)
	];

	test('the top row has library title matches, then requestable titles, nothing twice', () => {
		const top = topResults(groups, seerr, parseSearchIntent('parasita'));
		expect(top.map((e) => `${e.kind}:${e.item.Id || e.item.id}`)).toEqual(['jellyfin:p', 'seerr:93', 'seerr:7']);
	});

	test('the top row is empty when nothing matches by title', () => {
		expect(topResults(groups, [], parseSearchIntent('ela'))).toEqual([]);
	});

	test('the top row is empty when it would only repeat the Movies row', () => {
		expect(topResults(groups, [], parseSearchIntent('parasita'))).toEqual([]);
	});

	test('the top row shows a title only Seerr has, like Paprika', () => {
		const top = topResults([], [movie(4977, 'Paprika', 2006, 3118), tv(84437, 'Paprika', 2018, 1)], parseSearchIntent('paprika'));
		expect(top.map((e) => e.item.id)).toEqual([4977, 84437]);
	});

	test('the Movies tab adds requestable movies after the library ones', () => {
		const tab = mergedTypeTab(groups[0], seerr, 'movie', libraryTmdbIds(groups[0].items));
		expect(tab.map((e) => e.item.Id || e.item.id)).toEqual(['p', 's', 93]);
	});

	test('the Movies tab exists for a title only Seerr has', () => {
		const tab = mergedTypeTab(undefined, [movie(4977, 'Paprika', 2006, 3118)], 'movie', new Set());
		expect(tab).toHaveLength(1);
	});
});

test('queryLooksDescriptive', () => {
	expect(queryLooksDescriptive('filme de mafia do coppola')).toBe(true);
	expect(queryLooksDescriptive('senhor aneis sociedade')).toBe(false);
});

describe('groupVersions', () => {
	test('folds remakes with the same title into the first card', () => {
		const out = groupVersions([movie(2, 'Oldboy', 2013, 2242), movie(1, 'Oldboy', 2003, 10523), tv(3, 'Oldboy', 2020, 1)]);
		expect(out.map((r) => r.id)).toEqual([2, 3]);
		expect(out[0]._otherVersions.map((r) => r.id)).toEqual([1]);
		expect(out[1]._otherVersions).toEqual([]);
	});

	test('keeps different titles apart', () => {
		expect(groupVersions([movie(1, 'Alien', 1979, 1), movie(2, 'Aliens', 1986, 1)])).toHaveLength(2);
	});
});

describe('availableFilters and passesFilter', () => {
	const seerr = (item) => ({kind: 'seerr', item});
	const lib = (item) => ({kind: 'jellyfin', item});

	test('offers decades only when the results span more than one', () => {
		expect(availableFilters([seerr(movie(1, 'A', 1985, 1)), seerr(movie(2, 'B', 1988, 1))])).toEqual([]);
		const filters = availableFilters([seerr(movie(1, 'A', 1985, 1)), lib({Type: 'Movie', Name: 'B', ProductionYear: 2004})]);
		expect(filters.map((f) => f.id)).toEqual(['decade:1980', 'decade:2000']);
	});

	test('offers anime when some but not all titles are anime', () => {
		const akira = seerr(movie(1, 'Akira', 1988, 1, {genreIds: [16], originalLanguage: 'ja'}));
		const other = lib({Type: 'Movie', Name: 'Akira Kurosawa doc', ProductionYear: 1988, Genres: ['Documentary']});
		const filters = availableFilters([akira, other]);
		expect(filters.map((f) => f.id)).toEqual(['anime']);
		expect(passesFilter(akira, filters[0])).toBe(true);
		expect(passesFilter(other, filters[0])).toBe(false);
	});

	test('a filter hides people and episodes, which have no decade', () => {
		const filter = {id: 'decade:1980', decade: 1980};
		expect(passesFilter(lib({Type: 'Person', Name: 'X'}), filter)).toBe(false);
		expect(passesFilter(lib({Type: 'Movie', Name: 'X', ProductionYear: 1984}), filter)).toBe(true);
		expect(passesFilter(lib({Type: 'Person', Name: 'X'}), null)).toBe(true);
	});
});

describe('withPersonTitles', () => {
	const {withPersonTitles} = require('./searchRanking');
	test('the person titles come after the library and before the other requests', () => {
		const entries = [
			{kind: 'jellyfin', item: {Id: 'a'}},
			{kind: 'seerr', item: {id: 1, mediaType: 'movie'}}
		];
		const person = [{id: 2, mediaType: 'movie'}, {id: 3, mediaType: 'tv'}, {id: 1, mediaType: 'movie'}];
		const result = withPersonTitles(entries, person, 'movie', new Set());
		expect(result.map((e) => e.item.Id || e.item.id)).toEqual(['a', 2, 1]);
	});
});
