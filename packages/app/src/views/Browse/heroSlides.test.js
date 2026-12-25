import {arrivedOf} from './useArrivalSlides';
import {heroSlides, canPlay, isResumable, kickOf, runtimeLabel, ratingLabel, heroMove} from './heroSlides';

describe('heroSlides', () => {
	it('puts what arrived first and drops repeats', () => {
		const slides = heroSlides([{Id: 'a'}, {Id: 'b'}], [{Id: 'b'}, {Id: 'c'}, {Id: 'd'}]);
		expect(slides.map((s) => s.Id)).toEqual(['b', 'c', 'a']);
		expect(slides[0]._heroArrived).toBe(true);
		expect(slides[2]._heroArrived).toBeUndefined();
	});

	it('keeps a short run', () => {
		const many = Array.from({length: 12}, (_, i) => ({Id: `f${i}`}));
		expect(heroSlides(many, [{Id: 'new'}]).map((s) => s.Id)).toEqual(['new', 'f0', 'f1', 'f2', 'f3']);
	});

	it('copes with nothing at all', () => {
		expect(heroSlides()).toEqual([]);
	});
});

describe('slide facts', () => {
	it('only plays library titles', () => {
		expect(canPlay({Id: 'x'})).toBe(true);
		expect(canPlay({_seerr: true})).toBe(false);
		expect(canPlay({_seerr: true, _resolvedFromExternal: true})).toBe(true);
	});

	it('reads the kick', () => {
		expect(kickOf({_heroArrived: true})).toBe('arrived');
		expect(kickOf({Type: 'Movie', UserData: {PlaybackPositionTicks: 5}})).toBe('resume');
		expect(isResumable({Type: 'Series', UserData: {PlaybackPositionTicks: 5}})).toBe(false);
		expect(kickOf({Type: 'Movie'})).toBe('featured');
	});

	it('formats runtime and rating', () => {
		expect(runtimeLabel({RunTimeTicks: 122 * 600000000})).toBe('2h 02m');
		expect(runtimeLabel({RunTimeTicks: 45 * 600000000})).toBe('45m');
		expect(runtimeLabel({Type: 'Series', RunTimeTicks: 1})).toBe('');
		expect(ratingLabel({CommunityRating: 8})).toBe('8.0');
		expect(ratingLabel({})).toBe('');
	});
});

describe('arrivedOf', () => {
	it('takes arrived watchlist titles that the library can play', () => {
		const rows = [
			{id: 'resume', items: [{Id: 'r', _arrived: true, _seerrLibraryId: 'x'}]},
			{id: 'seerr_watchlist', items: [
				{Id: 'a', _arrived: true, _seerrLibraryId: 'jf-a'},
				{Id: 'b', _arrived: true},
				{Id: 'c', _seerrLibraryId: 'jf-c'},
				{Id: 'd', _arrived: true, _seerrLibraryId: 'jf-d'},
				{Id: 'e', _arrived: true, _seerrLibraryId: 'jf-e'}
			]}
		];
		expect(arrivedOf(rows).map((i) => i.Id)).toEqual(['a', 'd']);
		expect(arrivedOf(null)).toEqual([]);
	});
});

describe('walking the hero', () => {
	const at = (stop, delta, extra = {}) => heroMove({stop, delta, playable: true, count: 5, index: 0, ...extra});

	test('Right goes through the buttons to the dots, then changes the title', () => {
		expect(at('first', 1)).toEqual({focus: 'second'});
		expect(at('second', 1)).toEqual({focus: 'dots'});
		expect(at('dots', 1)).toEqual({step: 1});
		expect(at('dots', 1, {index: 4})).toEqual({});
	});

	test('Left comes back the same way and then leaves', () => {
		expect(at('dots', -1, {index: 2})).toEqual({step: -1});
		expect(at('dots', -1)).toEqual({focus: 'second'});
		expect(at('second', -1)).toEqual({focus: 'first'});
		expect(at('first', -1)).toEqual({leave: true});
	});

	test('a title with nothing to play has one button', () => {
		expect(at('first', 1, {playable: false})).toEqual({focus: 'dots'});
		expect(at('dots', -1, {playable: false})).toEqual({focus: 'first'});
	});

	test('a lone title has no dots', () => {
		expect(at('second', 1, {count: 1})).toEqual({});
	});
});
