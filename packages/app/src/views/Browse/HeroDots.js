import {useEffect, useRef, useState, memo} from 'react';
import css from './HeroF.module.less';

// The run of hero titles. The dots never move: a ring sits around the current one and closes as
// its turn runs. When the hero moves on, the whole ring glides to the next dot, opens again and
// starts over.

const PITCH = 32;
const RADIUS = 13;
const LENGTH = 2 * Math.PI * RADIUS;
const GLIDE_MS = 460;
// Each step closes about one pixel of the ring. A CSS animation would keep the TV drawing on
// every frame for as long as the Home sits still.
const STEP_MS = 120;
// Only closing and opening the ring is eased. Easing every step would do the same as an animation.
const EASE_MS = 240;
const EASE = `stroke-dashoffset ${EASE_MS}ms linear`;

const HeroDots = ({count, active, duration, counting}) => {
	const ring = useRef(null);
	const [landed, setLanded] = useState(active);
	const gliding = landed !== active;

	useEffect(() => {
		if (landed === active) return undefined;
		const timer = setTimeout(() => setLanded(active), GLIDE_MS);
		return () => clearTimeout(timer);
	}, [active, landed]);

	// Whole while it travels or while nothing is counting.
	const started = useRef(0);
	useEffect(() => {
		started.current = Date.now();
	}, [active, counting]);

	useEffect(() => {
		const node = ring.current;
		if (!node) return undefined;
		const draw = (filled, transition) => {
			node.style.transition = transition;
			node.style.strokeDashoffset = String(LENGTH * (1 - filled));
		};
		if (!counting || gliding) {
			draw(1, EASE);
			return undefined;
		}
		const part = (ahead) => Math.min(1, (Date.now() + ahead - started.current) / duration);
		draw(part(EASE_MS), EASE);
		let timer = setTimeout(() => {
			timer = setInterval(() => draw(part(0), 'none'), STEP_MS);
		}, EASE_MS);
		// Timeouts and intervals share their ids, so this clears whichever is running.
		return () => clearInterval(timer);
	}, [counting, gliding, duration, active]);

	return (
		<div className={css.dots} style={{width: count * PITCH}} data-testid='hero-dots'>
			{Array.from({length: count}, (_, i) => (
				<span key={i} className={css.dotCell}>
					<i className={`${css.dot} ${i === active ? css.dotOn : ''}`} />
				</span>
			))}
			<svg
				className={css.ring}
				style={{WebkitTransform: `translateX(${active * PITCH}px)`, transform: `translateX(${active * PITCH}px)`}}
				viewBox='0 0 32 32'
				aria-hidden='true'
			>
				<circle className={css.ringTrack} cx='16' cy='16' r={RADIUS} />
				<circle ref={ring} className={css.ringFill} cx='16' cy='16' r={RADIUS} strokeDasharray={LENGTH} transform='rotate(-90 16 16)' />
			</svg>
		</div>
	);
};

export default memo(HeroDots);
