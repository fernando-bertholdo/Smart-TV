// Local build (prototype): a tiny award mark on a card, for a title that won or was nominated
// for its main award (Oscar for films, Emmy for series). The card asks for its own awards; every
// card that mounts in the same moment shares one batched request, and a card re-renders only when
// its own entry changes, so a Home with hundreds of cards pays one lookup and no extra renders.
import {useEffect, useSyncExternalStore} from 'react';
import {awardsFor, requestAwards, subscribeAwards} from '../../services/premios';
import css from './AwardIcon.module.less';

export const awardIconVariant = () => {
	try {
		return localStorage.getItem('moonfin_premiosIcone') || 'canto';
	} catch (e) {
		return 'canto';
	}
};

export const useAwardIcon = (item) => {
	useEffect(() => { if (item) requestAwards([item]); }, [item]);
	const entry = useSyncExternalStore(subscribeAwards, () => (item ? awardsFor(item) : undefined));
	return entry && entry.icon ? entry.icon : null;
};

// A statuette (Oscar-like figure) or, for the Emmy, a winged figure holding a globe. Generic shapes,
// not the academies' marks.
const Statuette = ({emmy}) => (emmy ? (
	<svg viewBox="0 0 18 24" className={`${css.glyph} ${css.glyphWide}`} aria-hidden="true">
		<circle cx="9" cy="2.6" r="2.3" fill="none" stroke="currentColor" strokeWidth="1.3" />
		<path d="M9 5.6c-.8 0-1.2.7-1.2 1.6v4.9L2.2 5.4c-.3 3.6.9 6.6 3.7 8.6l1.8 1.2v1.6h2.6v-1.6l1.8-1.2c2.8-2 4-5 3.7-8.6l-5.6 6.7V7.2c0-.9-.4-1.6-1.2-1.6z" />
		<rect x="5.6" y="17.6" width="6.8" height="1.5" rx=".3" />
		<rect x="4.2" y="19.5" width="9.6" height="4.2" rx=".6" />
	</svg>
) : (
	<svg viewBox="0 0 14 24" className={css.glyph} aria-hidden="true">
		<circle cx="7" cy="2.3" r="1.85" />
		<path d="M4.3 5.2C5 4.5 9 4.5 9.7 5.2L9.5 8.6 8.6 9.9 8.9 16.6H5.1L5.4 9.9 4.5 8.6Z" />
		<path d="M5.4 7.2h3.2v1.1H5.4z" className={css.arms} />
		<rect x="4.3" y="17" width="5.4" height="1.3" rx=".3" />
		<rect x="3.1" y="18.6" width="7.8" height="2.1" rx=".4" />
		<rect x="2.3" y="21" width="9.4" height="2.7" rx=".5" />
	</svg>
));

const AwardIcon = ({item, variant, hasProgress}) => {
	const icon = useAwardIcon(item);
	const v = variant || awardIconVariant();
	if (!icon || v === 'nenhum') return null;
	const cls = `${css.mark} ${css[v] || ''} ${icon.won ? css.won : css.nominated} ${hasProgress ? css.aboveProgress : ''} ${item.UserData?.IsFavorite || item._arrived ? css.belowTopLeft : ''}`;
	const label = `${icon.won ? 'Venceu' : 'Indicado a'} ${icon.n} ${icon.kind === 'emmy' ? 'Emmy' : 'Oscar'}${icon.n > 1 ? 's' : ''}`;
	return (
		<span className={cls} data-testid="award-icon" title={label}>
			{v === 'louro' && <i className={css.wreath} />}
			<Statuette emmy={icon.kind === 'emmy'} />
			{v !== 'mini' && icon.n > 1 && <b className={css.count}>{icon.n}</b>}
			{v === 'louro' && <i className={`${css.wreath} ${css.wreathR}`} />}
		</span>
	);
};

export default AwardIcon;
