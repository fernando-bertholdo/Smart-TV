// Local build: the fixed panel beside My List's grid, describing the focused title.
//
// The page sits on one eight-column module: the panel spans three poster columns and the grid the other
// five, with the same gutter. The picture is exactly one poster tall, so it lines up with the first row,
// and the text block ends where the second row's captions end (see MyListPanel.module.less).

import $L from '@enact/i18n/$L';

import {formatDuration, videoResolutionLabel} from '../../utils/helpers';

import css from './MyListPanel.module.less';

const DAY_MS = 24 * 60 * 60 * 1000;

// Seerr's media status: 4 partly and 5 fully in the library, 2 and 3 asked for and on the way.
export const listStatus = (item) => {
	if (!item) return null;
	if (!item._seerr || item._seerrLibraryId) return 'available';
	const status = item.mediaInfo?.status;
	if (status === 4 || status === 5) return 'available';
	if (status === 2 || status === 3) return 'requested';
	return 'notRequested';
};

export const matchesListFilter = (item, filter) => {
	if (filter === 'available') return listStatus(item) === 'available';
	if (filter === 'requested') return listStatus(item) !== 'available';
	return true;
};

// "From your Letterboxd watchlist · 3 days ago". The date is only shown where the order route vouched
// for it: titles that came in with the first import carry the import's date, not their own.
export const addedLine = (item, now = Date.now()) => {
	if (!item?._listSource) return '';
	const source = item._listSource === 'letterboxd' ? $L('From your Letterboxd watchlist') : $L('Added in Moonfin');
	const at = item._listedAt ? Date.parse(item._listedAt) : NaN;
	if (!Number.isFinite(at)) return source;
	const days = Math.max(0, Math.floor((now - at) / DAY_MS));
	const when = days === 0 ? $L('today') : days === 1 ? $L('yesterday') : $L('{n} days ago').replace('{n}', days);
	return `${source} · ${when}`;
};

const STATUS_LABEL = {
	available: () => $L('Available'),
	requested: () => $L('Request in progress'),
	notRequested: () => $L('Not requested yet')
};

const MyListPanel = ({item, backdropUrl}) => {
	const status = listStatus(item);
	const runtime = item && item.Type !== 'Series' ? formatDuration(item.RunTimeTicks) : '';
	const resolution = item ? videoResolutionLabel(item) : '';
	const kick = addedLine(item);
	return (
		<div className={css.panel}>
			<div className={css.still}>
				{backdropUrl ? <img key={backdropUrl} className={css.stillImg} src={backdropUrl} alt="" /> : null}
			</div>
			{item ? (
				<div className={css.text} key={item.Id}>
					{kick ? <div className={css.kick}>{kick}</div> : null}
					<div className={css.title}>{item.Name}</div>
					<div className={css.meta}>
						<span className={`${css.pill} ${css[status]}`}>{STATUS_LABEL[status]()}</span>
						{item.ProductionYear ? <span className={css.metaText}>{item.ProductionYear}</span> : null}
						{runtime && runtime !== '0m' ? <span className={css.metaText}>{runtime}</span> : null}
						{item.CommunityRating ? <span className={`${css.metaText} ${css.star}`}>★ {Number(item.CommunityRating).toFixed(1)}</span> : null}
					</div>
					{item.Overview ? <div className={css.overview}>{item.Overview}</div> : null}
					{resolution ? (
						<div className={css.foot}><span className={css.tag}>{resolution}</span></div>
					) : null}
				</div>
			) : null}
		</div>
	);
};

export default MyListPanel;
