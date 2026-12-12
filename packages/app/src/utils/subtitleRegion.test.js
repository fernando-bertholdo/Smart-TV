import {regionOf, streamNamesRegion, viewerRegion} from './subtitleRegion';

describe('regionOf', () => {
	test('reads the country off a language tag', () => {
		expect(regionOf('pt-BR')).toBe('BR');
		expect(regionOf('es_419')).toBe('419');
		expect(regionOf('por')).toBe('');
		expect(regionOf(undefined)).toBe('');
	});
});

describe('streamNamesRegion', () => {
	test('a country word in the track name counts', () => {
		expect(streamNamesRegion({language: 'por', title: 'Portuguese Brazilian'}, 'BR')).toBe(true);
		expect(streamNamesRegion({Language: 'por', Title: 'Brazilian'}, 'BR')).toBe(true);
		expect(streamNamesRegion({language: 'por', title: 'Portuguese'}, 'BR')).toBe(false);
		expect(streamNamesRegion({language: 'por', title: 'Portuguese (European)'}, 'BR')).toBe(false);
	});

	test('a region on the tag decides over the name', () => {
		expect(streamNamesRegion({language: 'pt-br', title: 'Portuguese'}, 'BR')).toBe(true);
		expect(streamNamesRegion({language: 'pt-PT', title: 'Brazilian'}, 'BR')).toBe(false);
	});

	test('no region asked means no match', () => {
		expect(streamNamesRegion({language: 'pt-br'}, '')).toBe(false);
	});
});

describe('viewerRegion', () => {
	test('the interface language wins when it names a country', () => {
		expect(viewerRegion('pt-BR')).toBe('BR');
	});
});
