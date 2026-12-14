import {canPeek, drawerPlacement, peekArtRect, peekCaptionLine, peekFacts, remainingLine, rowsPushFor} from './homePeekLayout';

const TICKS_PER_MINUTE = 60 * 10000000;

describe('HomePeek', () => {
	test('only server movies, shows and episodes peek', () => {
		expect(canPeek({Id: '1', Type: 'Movie'})).toBe(true);
		expect(canPeek({Id: '1', Type: 'Episode'})).toBe(true);
		expect(canPeek({Id: '1', Type: 'Movie', _seerr: true})).toBe(false);
		expect(canPeek({Id: '1', Type: 'Movie', _external: true})).toBe(false);
		expect(canPeek({Id: '1', Type: 'MusicAlbum'})).toBe(false);
		expect(canPeek({Id: '1', Type: 'CollectionFolder', isLibraryTile: true})).toBe(false);
		expect(canPeek(null)).toBe(false);
	});

	test('facts are year, runtime and two genres', () => {
		expect(peekFacts({ProductionYear: 2015, RunTimeTicks: 120 * TICKS_PER_MINUTE, Type: 'Movie', Genres: ['Ação', 'Aventura', 'Sci-Fi']}))
			.toEqual(['2015', '2h 0m', 'Ação · Aventura']);
		expect(peekFacts({ProductionYear: 2008, RunTimeTicks: 50 * TICKS_PER_MINUTE, Type: 'Series'})).toEqual(['2008']);
	});

	test('time left only for a started title', () => {
		expect(remainingLine({RunTimeTicks: 100 * TICKS_PER_MINUTE, UserData: {}})).toBe('');
		expect(remainingLine({RunTimeTicks: 100 * TICKS_PER_MINUTE, UserData: {PlaybackPositionTicks: 40 * TICKS_PER_MINUTE}})).toMatch(/1h 0m/);
	});
});

describe('useHomePeek placement', () => {
	const area = {left: 0, top: 0, width: 1920, height: 1080};

	test('the peek sits on the picture: a landscape card keeps its size, a poster opens to 16:9', () => {
		expect(peekArtRect({left: 300, top: 500, width: 384, height: 216}, {left: 100, top: 50}))
			.toEqual({left: 200, top: 450, width: 384, height: 216, shift: 0});
		expect(peekArtRect({left: 300, top: 500, width: 240, height: 360}, area))
			.toEqual({left: 300, top: 500, width: 640, height: 360, shift: 400});
	});

	test('the caption line is year, runtime, one genre; an episode shows itself', () => {
		const TICKS = 60 * 10000000;
		expect(peekCaptionLine({Type: 'Movie', ProductionYear: 1997, RunTimeTicks: 125 * TICKS, Genres: ['Ficção científica', 'Ação']}))
			.toBe('1997 · 2h 5m · Ficção científica');
		expect(peekCaptionLine({Type: 'Episode', ParentIndexNumber: 4, IndexNumber: 28, Name: 'O Alvorecer'})).toBe('T4:E28 O Alvorecer');
	});

	test('the drawer opens under the row, above a row that sits low, or over the bottom', () => {
		expect(drawerPlacement({top: 100, bottom: 500}, area)).toEqual({top: 476, height: 470, below: true});
		expect(drawerPlacement({top: 400, bottom: 800}, area)).toEqual({top: 776, height: 304, below: true});
		expect(drawerPlacement({top: 518, bottom: 1003}, area)).toEqual({top: 72, height: 470});
		expect(drawerPlacement({top: 200, bottom: 1000}, area)).toEqual({top: 610, height: 470});
	});

	test('the rows under the drawer slide just past its bottom edge', () => {
		expect(rowsPushFor(520, 946)).toBe(450);
		expect(rowsPushFor(520, 946, 2)).toBe(474);
		expect(rowsPushFor(1000, 946)).toBe(0);
	});
});
