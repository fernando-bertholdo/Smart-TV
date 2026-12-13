import {memo, useCallback} from 'react';
import Spottable from '@enact/spotlight/Spottable';

import useRequestProgress from '../../hooks/useRequestProgress';
import {STAGE_COLORS, fractionOf, posterOf, stageShort, stepOf, titleOf, visibleRequests} from '../../services/requestProgress';

import css from './RequestIsland.module.less';

const SpottableDiv = Spottable('div');

const RING = 2 * Math.PI * 21;

// The ring around a request's poster: it fills as the request moves through its steps and takes
// the colour of the step it is on. A finished request shows a check.
export const RequestRing = memo(({request, size = 52, showPoster = true}) => {
	const color = STAGE_COLORS[request.etapa] || STAGE_COLORS.pedido;
	const done = request.etapa === 'pronto';
	const poster = showPoster ? posterOf(request) : null;
	return (
		<div className={css.ring} style={{width: size, height: size}}>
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

export const requestLine = (r) => {
	if (r.etapa === 'pronto') return 'Pronto · Assistir';
	const step = stepOf(r);
	return step ? `${stageShort(r.etapa)} · ${step}` : stageShort(r.etapa);
};

// Local build: the clock's capsule in the top bar. With requests on their way it also carries
// the newest one (ring, title and step); OK opens that title. Without any it is just the clock.
// With the left sidebar the clock lives in the sidebar, so the capsule floats on its own in the
// top right corner instead (floating), out of the remote's path; the "On the way" row opens it.
const RequestIsland = ({clock, onOpenRequest, floating = false, hidden = false}) => {
	const requests = useRequestProgress(true);
	const visible = visibleRequests(requests, 'capsule');
	const lead = visible[0];
	const handleClick = useCallback(() => {
		if (lead) onOpenRequest?.(lead);
	}, [lead, onOpenRequest]);

	if (!lead) {
		if (!clock) return null;
		// With the modern rail the clock floats on its own as the corner capsule.
		if (floating) {
			return (
				<div className={`${css.capsule} ${css.floating} ${css.clockCapsule} ${hidden ? css.floatingHidden : ''}`}>
					<div className={css.clock}>{clock}</div>
				</div>
			);
		}
		return <div className={css.clockOnly}>{clock}</div>;
	}

	const more = visible.length > 1 ? ` +${visible.length - 1}` : '';
	if (floating) {
		const moreF = visible.length > 1 ? ` +${visible.length - 1}` : '';
		return (
			<div className={`${css.capsule} ${css.floating} ${hidden ? css.floatingHidden : ''}`}>
				<RequestRing request={lead} size={52} />
				<div className={css.text}>
					<div className={css.title}>{`${titleOf(lead)}${moreF}`}</div>
					<div className={css.line}>{lead.etapa === 'pronto' ? 'Pronto para assistir' : requestLine(lead)}</div>
				</div>
				{clock ? <div className={css.divider} /> : null}
				{clock ? <div className={css.clock}>{clock}</div> : null}
			</div>
		);
	}
	return (
		<SpottableDiv className={css.capsule} onClick={handleClick} spotlightId="navbar-requests">
			<RequestRing request={lead} size={52} />
			<div className={css.text}>
				<div className={css.title}>{`${titleOf(lead)}${more}`}</div>
				<div className={css.line}>{requestLine(lead)}</div>
			</div>
			{clock ? <div className={css.divider} /> : null}
			{clock ? <div className={css.clock}>{clock}</div> : null}
		</SpottableDiv>
	);
};

export default memo(RequestIsland);
