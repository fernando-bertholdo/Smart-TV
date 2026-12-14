import $L from '@enact/i18n/$L';
import {formatDuration} from '../../utils/helpers';
import {getPerfTier} from '../../utils/perfTier';

// What the home peek card and drawer show and where they go, kept apart from the components so
// it can be checked without a screen.

export const PEEK_DWELL_MS = 800;
export const PEEK_DWELL_LOW_MS = 1100;
export const STILL_FIRST_MS = 1400;
export const STILL_EVERY_MS = 2600;

const PEEK_TYPES = ['Movie', 'Series', 'Episode'];

// Titles the peek knows how to show: the server's own movies, shows and episodes. Seerr and
// outside list titles keep opening their own pages.
export const canPeek = (item) => !!item && !!item.Id && !item._seerr && !item._external &&
	!item.isLibraryTile && !item.isRecordingsShortcut && PEEK_TYPES.indexOf(item.Type) >= 0;

export const peekDwellMs = () => (getPerfTier() === 'low' ? PEEK_DWELL_LOW_MS : PEEK_DWELL_MS);

export const peekTitle = (item) => (item.Type === 'Episode' && item.SeriesName ? item.SeriesName : item.Name);

export const episodeLine = (item) => {
	if (item.Type !== 'Episode') return '';
	const code = item.ParentIndexNumber != null && item.IndexNumber != null
		? `T${item.ParentIndexNumber}:E${item.IndexNumber} `
		: '';
	return `${code}${item.Name || ''}`.trim();
};

export const peekFacts = (item) => {
	const parts = [];
	if (item.ProductionYear) parts.push(String(item.ProductionYear));
	if (item.Type !== 'Series' && item.RunTimeTicks) {
		const duration = formatDuration(item.RunTimeTicks);
		if (duration && duration !== '0m') parts.push(duration);
	}
	if (Array.isArray(item.Genres) && item.Genres.length) parts.push(item.Genres.slice(0, 2).join(' · '));
	return parts;
};

export const peekRating = (item) => (typeof item.CommunityRating === 'number' && item.CommunityRating > 0
	? `★ ${Math.round(item.CommunityRating * 10) / 10}`
	: '');

export const remainingLine = (item) => {
	const data = item.UserData || {};
	if (!data.PlaybackPositionTicks || !item.RunTimeTicks) return '';
	const left = formatDuration(item.RunTimeTicks - data.PlaybackPositionTicks);
	return left ? $L('{time} left').replace('{time}', left) : '';
};

// The line under the title of a peeked card: year, runtime, one genre and the rating, or the
// episode for an episode, kept to one line so the row never changes height.
export const peekCaptionLine = (item) => {
	if (item.Type === 'Episode') return episodeLine(item);
	const parts = peekFacts(item).slice(0, 2);
	if (Array.isArray(item.Genres) && item.Genres.length) parts.push(item.Genres[0]);
	return parts.join(' · ');
};

// Design sizes, in 1920 wide pixels, that rootScale turns into screen pixels.
const DRAWER_H = 470;
const DRAWER_MIN_H = 300;
const DRAWER_OVERLAP = 24;

// Where the peek sits: right on the focused card's picture, at the same height, so nothing around
// it is covered. A landscape picture keeps its width; a poster opens sideways to 16:9, and shift is
// how far the cards after it move over to make room.
export const peekArtRect = (artRect, areaRect) => {
	const width = artRect.width >= artRect.height ? artRect.width : artRect.height * 16 / 9;
	return {
		left: Math.round(artRect.left - areaRect.left),
		top: Math.round(artRect.top - areaRect.top),
		width: Math.round(width),
		height: Math.round(artRect.height),
		shift: Math.round(width - artRect.width)
	};
};

// Where the drawer sits: from just under the row down to the bottom of the home area. A row low on
// the screen, like the first one under the featured banner, gets it above instead, over the banner,
// so the cards stay in view. With room on neither side it covers the bottom of the area.
export const drawerPlacement = (rowRect, areaRect, scale = 1) => {
	const overlap = DRAWER_OVERLAP * scale;
	const minHeight = DRAWER_MIN_H * scale;
	const maxHeight = DRAWER_H * scale;
	const below = rowRect.bottom - areaRect.top - overlap;
	const belowHeight = Math.min(maxHeight, areaRect.height - below);
	if (belowHeight >= minHeight) return {top: Math.round(below), height: Math.round(belowHeight), below: true};
	const rowTop = (rowRect.top != null ? rowRect.top : rowRect.bottom) - areaRect.top + overlap;
	const aboveHeight = Math.min(maxHeight, rowTop);
	if (aboveHeight >= minHeight) return {top: Math.round(rowTop - aboveHeight), height: Math.round(aboveHeight)};
	const height = Math.min(maxHeight, areaRect.height);
	return {top: Math.round(areaRect.height - height), height: Math.round(height)};
};

// How far the rows under an open drawer slide down: from where the next row's top sits to a little
// past the drawer's bottom edge, both in screen pixels. Zero when the next row is already clear.
export const ROWS_PUSH_GAP = 24;
export const rowsPushFor = (nextRowTop, drawerBottom, scale = 1) => {
	const shift = Math.round(drawerBottom + ROWS_PUSH_GAP * scale - nextRowTop);
	return shift > 0 ? shift : 0;
};
