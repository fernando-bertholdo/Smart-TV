// Local build (fork only): the chips row for a title, from useQualityChips.
import css from './QualityChips.module.less';

export const SEARCHING_LABEL = 'Procurando versões';
export const AVAILABLE_LABEL = 'Disponível em';
export const othersLabel = (n) => (n === 1 ? '+1 versão' : `+${n} versões`);

export const SearchingVersions = ({className = ''}) => (
	<span className={`${css.searching} ${className}`} data-testid="quality-searching">
		{SEARCHING_LABEL}
		<span className={css.dots}><i className={css.dot} /><i className={css.dot} /><i className={css.dot} /></span>
	</span>
);

// The class each chip takes, so a detail screen can add it to its own chip style.
export const chipClass = (chip, dashed) => [css[chip.kind] || '', dashed ? css.dashed : ''].join(' ');

const QualityChips = ({value, className = ''}) => {
	if (!value || value.state === 'none') return null;
	if (value.state === 'searching') return <SearchingVersions className={className} />;
	const dashed = value.state === 'available';
	if (!value.chips.length) return null;
	return (
		<span className={`${css.row} ${className}`} data-testid="quality-chips">
			{dashed && <span className={css.note}>{AVAILABLE_LABEL}</span>}
			{value.chips.map((chip) => (
				<span key={chip.label} className={`${css.chip} ${chipClass(chip, dashed)}`}>{chip.label}</span>
			))}
			{!dashed && value.others > 0 && <span className={css.note}>{othersLabel(value.others)}</span>}
		</span>
	);
};

export default QualityChips;

const SearchingLabel = () => (
	<span data-testid="quality-searching">
		{SEARCHING_LABEL}
		<span className={css.dots}><i className={css.dot} /><i className={css.dot} /><i className={css.dot} /></span>
	</span>
);

// For a detail screen of a film outside the library: what goes in its row of technical chips while
// the versions are looked up, and once they are known.
export const qualityBadges = (value) => {
	if (value?.state === 'searching') return [{type: 'badgeCodec', label: <SearchingLabel />, className: css.searchingChip}];
	if (value?.state !== 'available' || !value.chips.length) return [];
	return [
		{type: 'badgeNote', label: AVAILABLE_LABEL, className: css.noteChip},
		...value.chips.map((chip) => ({
			type: 'badgeCodec',
			label: chip.label,
			className: `${css.dashedChip} ${chip.kind === 'picture' ? css.goldChip : ''}`
		}))
	];
};
