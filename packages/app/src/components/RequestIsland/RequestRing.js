import {memo} from 'react';

import {STAGE_COLORS, fractionOf, posterOf} from '../../services/requestProgress';

import css from './RequestIsland.module.less';

const RING = 2 * Math.PI * 21;
// The ring around a request's poster: it fills as the request moves through its steps and takes
// the colour of the step it is on. A finished request shows a check.
export const RequestRing = memo(({request, size = 52, showPoster = true, className, style}) => {
	const color = STAGE_COLORS[request.etapa] || STAGE_COLORS.pedido;
	const done = request.etapa === 'pronto';
	const poster = showPoster ? posterOf(request) : null;
	return (
		<div className={`${css.ring} ${className || ''}`} style={{width: size, height: size, ...style}}>
			{poster ? <img className={css.ringPoster} src={poster} alt="" /> : <div className={css.ringPoster} />}
			{done ? <div className={css.ringDone} style={{background: color}}>✓</div> : null}
			<svg className={css.ringSvg} viewBox="0 0 48 48" aria-hidden="true">
				<circle cx="24" cy="24" r="21" className={css.ringTrack} />
				<circle
					cx="24"
					cy="24"
					r="21"
					className={css.ringValue}
					style={{stroke: color, strokeDasharray: `${RING * fractionOf(request)} ${RING}`}}
				/>
			</svg>
		</div>
	);
});

export {episodesOf, requestLine} from './requestSummary';
