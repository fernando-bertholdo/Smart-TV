import {__resetExternalDetailsCache, fillExternalItem, fromSeerrDetails, needsExternalDetails, pickSearchHit} from './externalDetails';
import {getMovie, search} from '../../services/seerrApi';
import {fetchTmdbDetails} from '../../services/externalRowsApi';

jest.mock('../../services/seerrApi', () => ({
	getImageUrl: (path, size) => `https://image.tmdb.org/t/p/${size}${path}`,
	getMovie: jest.fn(),
	getTv: jest.fn(),
	search: jest.fn()
}));
jest.mock('../../services/externalRowsApi', () => ({fetchTmdbDetails: jest.fn()}));

const movieDetails = {
	overview: 'A heist.', voteAverage: 7.46, runtime: 120, backdropPath: '/b.jpg',
	genres: [{name: 'Crime'}, {name: 'Drama'}],
	releases: {results: [
		{iso_3166_1: 'US', release_dates: [{certification: 'R'}]},
		{iso_3166_1: 'BR', release_dates: [{certification: ''}, {certification: '16'}]}
	]}
};

describe('outside title details', () => {
	beforeEach(() => {
		__resetExternalDetailsCache();
		jest.resetAllMocks();
		fetchTmdbDetails.mockResolvedValue(null);
	});

	it('maps Seerr details, preferring the Brazilian rating', () => {
		const d = fromSeerrDetails(movieDetails, false);
		expect(d).toMatchObject({overview: 'A heist.', rating: 7.5, genres: ['Crime', 'Drama'], runTimeTicks: 120 * 600000000, officialRating: '16'});
		expect(d.backdropUrl).toBe('https://image.tmdb.org/t/p/w1280/b.jpg');
	});

	it('fills a list title by its TMDB id and keeps what the row gave', async () => {
		getMovie.mockResolvedValue(movieDetails);
		fetchTmdbDetails.mockResolvedValue({logoPath: '/logo.png'});
		const item = {Id: 'ext-1', Name: 'X', Type: 'Movie', _external: true, ProviderIds: {Tmdb: '42'}, CommunityRating: 9};
		const filled = await fillExternalItem(item);
		expect(getMovie).toHaveBeenCalledWith('42');
		expect(filled.Overview).toBe('A heist.');
		expect(filled.CommunityRating).toBe(9);
		expect(filled._externalLogoUrl).toBe('https://image.tmdb.org/t/p/w500/logo.png');
		expect(needsExternalDetails(filled)).toBe(false);
	});

	it('finds an IMDb-only title by search, matching type and year', async () => {
		search.mockResolvedValue({results: [
			{id: 1, mediaType: 'tv', firstAirDate: '1999-01-01'},
			{id: 2, mediaType: 'movie', releaseDate: '1990-01-01'},
			{id: 3, mediaType: 'movie', releaseDate: '1999-05-01'}
		]});
		getMovie.mockResolvedValue(movieDetails);
		await fillExternalItem({Id: 'ext-2', Type: 'Movie', ProductionYear: 1999, _external: true, ProviderIds: {Imdb: 'tt1'}});
		expect(search).toHaveBeenCalledWith('tt1');
		expect(getMovie).toHaveBeenCalledWith(3);
	});

	it('falls back to Moonbase, and gives up quietly with nothing found', async () => {
		getMovie.mockRejectedValue(new Error('down'));
		fetchTmdbDetails.mockResolvedValue({overview: 'From Moonbase', genres: ['Comedy']});
		const filled = await fillExternalItem({Id: 'e3', Type: 'Movie', _external: true, ProviderIds: {Tmdb: '7'}});
		expect(filled.Overview).toBe('From Moonbase');
		expect(filled.Genres).toEqual(['Comedy']);

		fetchTmdbDetails.mockResolvedValue(null);
		expect(await fillExternalItem({Id: 'e4', Type: 'Movie', _external: true, ProviderIds: {Tmdb: '8'}})).toBeNull();
	});

	it('leaves library and resolved titles alone', async () => {
		expect(needsExternalDetails({Id: 'lib'})).toBe(false);
		expect(needsExternalDetails({_external: true, _resolvedFromExternal: true})).toBe(false);
		expect(pickSearchHit(null, 'movie', 2000)).toBeNull();
	});
});
