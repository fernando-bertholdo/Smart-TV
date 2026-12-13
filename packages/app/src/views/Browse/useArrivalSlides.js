import {useEffect, useMemo, useState} from 'react';
import {getLogoUrl} from '../../utils/helpers';
import {WATCHLIST_ROW_ID} from '../../utils/homeArrivals';

const MAX_ARRIVALS = 2;

// The Minha lista titles flagged as arrived, swapped for their library items so the hero can
// show their picture and logo and play them. A title the library can't hand back stays out.
export const arrivedOf = (rows) => {
	const row = Array.isArray(rows) ? rows.find((r) => r?.id === WATCHLIST_ROW_ID) : null;
	return (row?.items || []).filter((item) => item._arrived && item._seerrLibraryId).slice(0, MAX_ARRIVALS);
};

const useArrivalSlides = ({enabled, rows, api, getItemServerUrl}) => {
	const arrived = useMemo(() => (enabled ? arrivedOf(rows) : []), [enabled, rows]);
	const wanted = arrived.map((item) => item._seerrLibraryId).join(',');
	const [slides, setSlides] = useState([]);

	useEffect(() => {
		if (!wanted || !api?.getItem) {
			setSlides([]);
			return undefined;
		}
		let live = true;
		Promise.all(arrived.map((seerr) => api.getItem(seerr._seerrLibraryId).then(
			(item) => (item ? {...item, _arrivalId: seerr.Id} : null),
			() => null
		))).then((items) => {
			if (!live) return;
			setSlides(items.filter(Boolean).map((item) => ({
				...item,
				LogoUrl: item.LogoUrl || getLogoUrl(getItemServerUrl(item), item, {maxWidth: 800, quality: 90})
			})));
		});
		return () => {
			live = false;
		};
	}, [wanted, api, getItemServerUrl]); // eslint-disable-line react-hooks/exhaustive-deps

	return slides;
};

export default useArrivalSlides;
