import {availableChips, chipsForSource, chipsFromSummary, versionsProfileFor} from './qualityChips';

const labels = (chips) => chips.map((c) => c.label);

describe('qualityChips', () => {
	test('4K Dolby Vision Atmos in order', () => {
		const source = {MediaStreams: [
			{Type: 'Video', Width: 3840, Height: 1608, VideoRangeType: 'DOVIWithHDR10'},
			{Type: 'Audio', Codec: 'eac3', Profile: 'Dolby Digital Plus + Dolby Atmos', Channels: 6, IsDefault: true}
		]};
		expect(labels(chipsForSource(source, {dolbyVision: true}))).toEqual(['4K', 'Dolby Vision', 'Atmos']);
	});

	test('a TV without Dolby Vision names the layer it shows', () => {
		const source = {MediaStreams: [{Type: 'Video', Width: 3840, Height: 2160, VideoRangeType: 'DOVIWithHDR10'}]};
		expect(labels(chipsForSource(source, {dolbyVision: false}))).toEqual(['4K', 'HDR10']);
	});

	test('SDR stereo 1080p shows only the resolution', () => {
		const source = {MediaStreams: [
			{Type: 'Video', Width: 1920, Height: 800, VideoRange: 'SDR'},
			{Type: 'Audio', Codec: 'aac', Channels: 2}
		]};
		expect(labels(chipsForSource(source))).toEqual(['1080p']);
	});

	test('summaries as the versions API words them', () => {
		expect(labels(chipsFromSummary('4K HDR10+ · HEVC · 25 GB'))).toEqual(['4K', 'HDR10+']);
		expect(labels(chipsFromSummary('4K Dolby Vision · HEVC · Blu-ray · Dolby · 12 GB'))).toEqual(['4K', 'Dolby Vision']);
		expect(labels(chipsFromSummary('1080p · H.264 · 6 GB'))).toEqual(['1080p']);
	});

	test('the profile of this TV picks its own option', () => {
		const answer = {estado: 'pronto', perfis: [
			{id: 'samsung-q7', opcao: {resumo: '4K Dolby Vision · HEVC · 21 GB'}},
			{id: 'tv-quarto', opcao: {resumo: '4K HDR10+ · HEVC · 25 GB'}}
		]};
		expect(versionsProfileFor({dolbyVision: false})).toBe('tv-quarto');
		expect(versionsProfileFor({dolbyVision: true})).toBe('samsung-q7');
		expect(labels(availableChips(answer, 'tv-quarto'))).toEqual(['4K', 'HDR10+']);
		expect(labels(availableChips(answer, 'samsung-q7'))).toEqual(['4K', 'Dolby Vision']);
	});
});
