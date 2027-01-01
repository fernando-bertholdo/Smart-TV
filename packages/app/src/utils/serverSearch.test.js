import {serverSearchRows, serverPerson, suggestionNames} from './serverSearch';

const fold = (t) => t.toLowerCase();

const answer = {
	Rows: [
		{
			Id: 'person',
			Kind: 'person',
			Title: 'Com Tilda Swinton',
			Person: {Name: 'Tilda Swinton', TmdbId: 3063, Role: 'acting'},
			Entries: [
				{Item: {Id: 'a', Name: 'Orlando', Type: 'Movie'}},
				{Seerr: {id: 5, mediaType: 'movie', title: 'Suspiria'}},
				{Item: {Name: 'sem id'}}
			]
		},
		{Id: 'vazio', Kind: 'award', Title: 'Nada', Entries: []}
	]
};

describe('serverSearchRows', () => {
	test('keeps library cards and titles to request in order, dropping empty rows', () => {
		const rows = serverSearchRows(answer);
		expect(rows).toHaveLength(1);
		expect(rows[0].id).toBe('srv-person');
		expect(rows[0].items.map((e) => e.kind)).toEqual(['jellyfin', 'seerr']);
		expect(rows[0].person).toEqual({id: 3063, name: 'Tilda Swinton', role: 'acting'});
	});

	test('without Seerr only library titles stay', () => {
		expect(serverSearchRows(answer, {includeSeerr: false})[0].items).toHaveLength(1);
	});

	test('an answer with no rows reads as none', () => {
		expect(serverSearchRows(null)).toEqual([]);
	});
});

describe('serverPerson', () => {
	test('splits the person titles into requests and library items', () => {
		const p = serverPerson(serverSearchRows(answer));
		expect(p.name).toBe('Tilda Swinton');
		expect(p.titles.map((t) => t.id)).toEqual([5]);
		expect(p.library.map((t) => t.Id)).toEqual(['a']);
	});
});

describe('suggestionNames', () => {
	const suggestions = {Suggestions: [
		{Text: 'wes', InLibrary: true},
		{Text: 'Wes Anderson', InLibrary: true},
		{Text: 'WES ANDERSON', InLibrary: true},
		{Text: 'Westworld', InLibrary: false}
	]};

	test('drops the typed text and repeats', () => {
		expect(suggestionNames(suggestions, 'wes', fold)).toEqual(['Wes Anderson', 'Westworld']);
	});

	test('without Seerr only library names stay', () => {
		expect(suggestionNames(suggestions, 'wes', fold, {includeSeerr: false})).toEqual(['Wes Anderson']);
	});
});
