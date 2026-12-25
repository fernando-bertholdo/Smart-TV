import {memo} from 'react';

import {colorOf, fractionOf, isMeasured, isSpinning, posterOf} from '../../services/requestProgress';

import css from './RequestIsland.module.less';

const RING = 2 * Math.PI * 21;
// The ring around a request's poster, in the colour of the step it is on. It fills only with what
// is known (finished steps, a measured download); otherwise it shows dashes all round, meaning
// something is going on, and they turn while it is being prepared. A finished request keeps its
// poster, with a small check on the ring's edge.
export const RequestRing = memo(({request, size = 52, showPoster = true, className, style}) => {
	const color = colorOf(request);
	const measured = isMeasured(request);
	const done = request.etapa === 'pronto';
	const check = Math.round(size * 0.44);
	const poster = showPoster ? posterOf(request) : null;
	return (
		<div className={`${css.ring} ${className || ''}`} style={{width: size, height: size, ...style}}>
			{poster ? <img className={css.ringPoster} src={poster} alt="" /> : <div className={css.ringPoster} />}
			<svg className={`${css.ringSvg} ${isSpinning(request) ? css.ringSpin : ''}`} viewBox="0 0 48 48" aria-hidden="true">
				<circle cx="24" cy="24" r="21" className={css.ringTrack} />
				<circle
					cx="24"
					cy="24"
					r="21"
					className={css.ringValue}
					style={{stroke: color, strokeDasharray: measured ? `${RING * fractionOf(request)} ${RING}` : `${RING / 32} ${RING / 32}`}}
				/>
			</svg>
			{done ? (
				<div className={css.ringCheck} style={{background: color, width: check, height: check}}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
				</div>
			) : null}
		</div>
	);
});

export {episodesOf, requestLine} from './requestSummary';
