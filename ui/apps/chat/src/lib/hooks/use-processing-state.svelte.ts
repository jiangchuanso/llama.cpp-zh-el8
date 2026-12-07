import { MS_PER_SECOND, STATS_UNITS } from '#lib/constants/index.ts';
import { chatStore } from '#lib/stores/index.ts';
import type {
	ApiProcessingState,
	LiveGenerationStats,
	LiveProcessingStats
} from '#lib/types/index.ts';
	import { t } from '#lib/i18n/index.ts';

export interface UseProcessingStateReturn {
	readonly processingState: ApiProcessingState | null;
	getProcessingDetails(): string[];
	getTechnicalDetails(): string[];
	getProcessingMessage(): string;
	getPromptProgressText(): string | null;
	getLiveProcessingStats(): LiveProcessingStats | null;
	getLiveGenerationStats(): LiveGenerationStats | null;
	shouldShowDetails(): boolean;
	startMonitoring(): void;
	stopMonitoring(): void;
}

/**
 * useProcessingState - Reactive processing state hook
 *
 * This hook provides reactive access to the processing state of the server.
 * It directly reads from chatStore's reactive state and provides
 * formatted processing details for UI display.
 *
 * **Features:**
 * - Real-time processing state via direct reactive state binding
 * - Context and output token tracking
 * - Tokens per second calculation
 * - Automatic updates when streaming data arrives
 * - Supports multiple concurrent conversations
 *
 * @returns Hook interface with processing state and control methods
 */
export function useProcessingState(): UseProcessingStateReturn {
	let isMonitoring = $state(false);
	let lastKnownState = $state<ApiProcessingState | null>(null);
	let lastKnownProcessingStats = $state<LiveProcessingStats | null>(null);

	// Derive processing state reactively from chatStore's direct state
	const processingState = $derived.by(() => {
		if (!isMonitoring) {
			return lastKnownState;
		}

		// Read directly from the reactive state
		return chatStore.processing.activeState;
	});

	$effect(() => {
		if (processingState && isMonitoring) {
			lastKnownState = processingState;
		}
	});

	// Track last known processing stats for when promptProgress disappears
	$effect(() => {
		if (processingState?.promptProgress) {
			const { cache, processed, time_ms, total } = processingState.promptProgress;
			const actualProcessed = processed - cache;
			const actualTotal = total - cache;

			if (actualProcessed > 0 && time_ms > 0) {
				const tokensPerSecond = actualProcessed / (time_ms / MS_PER_SECOND);

				lastKnownProcessingStats = {
					timeMs: time_ms,
					tokensPerSecond,
					tokensProcessed: actualProcessed,
					totalTokens: actualTotal
				};
			}
		}
	});

	function getETASecs(done: number, total: number, elapsedMs: number): number | undefined {
		const elapsedSecs = elapsedMs / MS_PER_SECOND;
		const progressETASecs =
			done === 0 || elapsedSecs < 0.5
				? undefined // can be the case for the 0% progress report
				: elapsedSecs * (total / done - 1);

		return progressETASecs;
	}

	function startMonitoring(): void {
		if (isMonitoring) return;

		isMonitoring = true;
	}

	function stopMonitoring(): void {
		if (!isMonitoring) return;

		isMonitoring = false;
	}

	function getProcessingMessage(): string {
		if (!processingState) {
			return t('Processing...');
		}

		switch (processingState.status) {
			case 'initializing':
				return t('Initializing...');
			case 'preparing':
				if (processingState.progressPercent !== undefined) {
					return t('Processing ({percent}%)', { percent: processingState.progressPercent });
				}

				return t('Preparing response...');
			case 'generating':
				return '';
			default:
				return t('Processing...');
		}
	}

	function getProcessingDetails(): string[] {
		// Use current processing state or fall back to last known state
		const stateToUse = processingState || lastKnownState;

		if (!stateToUse) {
			return [];
		}

		const details: string[] = [];

		// Show prompt processing progress with ETA during preparation phase
		if (stateToUse.promptProgress) {
			const { cache, processed, time_ms, total } = stateToUse.promptProgress;
			const actualProcessed = processed - cache;
			const actualTotal = total - cache;

			if (actualProcessed < actualTotal && actualProcessed > 0) {
				const percent = Math.round((actualProcessed / actualTotal) * 100);
				const eta = getETASecs(actualProcessed, actualTotal, time_ms);

				if (eta !== undefined) {
					const etaSecs = Math.ceil(eta);

					details.push(t('Processing {percent}% (ETA: {secs}s)', { percent, secs: etaSecs }));
				} else {
					details.push(t('Processing {percent}%', { percent }));
				}
			}
		}

		// Always show context info when we have valid data
		if (
			typeof stateToUse.contextTotal === 'number' &&
			stateToUse.contextUsed >= 0 &&
			stateToUse.contextTotal > 0
		) {
			const contextPercent = Math.round((stateToUse.contextUsed / stateToUse.contextTotal) * 100);

			details.push(
				t('Context: {used}/{total} ({percent}%)', {
					percent: contextPercent,
					total: stateToUse.contextTotal,
					used: stateToUse.contextUsed
				})
			);
		}

		if (stateToUse.outputTokensUsed > 0) {
			// Handle infinite max_tokens (-1) case
			if (stateToUse.outputTokensMax <= 0) {
				details.push(t('Output: {used}/∞', { used: stateToUse.outputTokensUsed }));
			} else {
				const outputPercent = Math.round(
					(stateToUse.outputTokensUsed / stateToUse.outputTokensMax) * 100
				);

				details.push(
					t('Output: {used}/{max} ({percent}%)', {
						max: stateToUse.outputTokensMax,
						percent: outputPercent,
						used: stateToUse.outputTokensUsed
					})
				);
			}
		}

		if (stateToUse.tokensPerSecond && stateToUse.tokensPerSecond > 0) {
			details.push(`${stateToUse.tokensPerSecond.toFixed(1)} ${STATS_UNITS.TOKENS_PER_SECOND}`);
		}

		if (stateToUse.speculative) {
			details.push(t('Speculative decoding enabled'));
		}

		return details;
	}

	/**
	 * Returns technical details without the progress message (for bottom bar)
	 */
	function getTechnicalDetails(): string[] {
		const stateToUse = processingState || lastKnownState;

		if (!stateToUse) {
			return [];
		}

		const details: string[] = [];

		// Always show context info when we have valid data
		if (
			typeof stateToUse.contextTotal === 'number' &&
			stateToUse.contextUsed >= 0 &&
			stateToUse.contextTotal > 0
		) {
			const contextPercent = Math.round((stateToUse.contextUsed / stateToUse.contextTotal) * 100);

			details.push(
				t('Context: {used}/{total} ({percent}%)', {
					percent: contextPercent,
					total: stateToUse.contextTotal,
					used: stateToUse.contextUsed
				})
			);
		}

		if (stateToUse.outputTokensUsed > 0) {
			// Handle infinite max_tokens (-1) case
			if (stateToUse.outputTokensMax <= 0) {
				details.push(t('Output: {used}/∞', { used: stateToUse.outputTokensUsed }));
			} else {
				const outputPercent = Math.round(
					(stateToUse.outputTokensUsed / stateToUse.outputTokensMax) * 100
				);

				details.push(
					t('Output: {used}/{max} ({percent}%)', {
						max: stateToUse.outputTokensMax,
						percent: outputPercent,
						used: stateToUse.outputTokensUsed
					})
				);
			}
		}

		if (stateToUse.tokensPerSecond && stateToUse.tokensPerSecond > 0) {
			details.push(`${stateToUse.tokensPerSecond.toFixed(1)} ${STATS_UNITS.TOKENS_PER_SECOND}`);
		}

		if (stateToUse.speculative) {
			details.push(t('Speculative decoding enabled'));
		}

		return details;
	}

	function shouldShowDetails(): boolean {
		return processingState !== null && processingState.status !== 'idle';
	}

	/**
	 * Returns a short progress message with percent
	 */
	function getPromptProgressText(): string | null {
		if (!processingState?.promptProgress) return null;

		const { cache, processed, total } = processingState.promptProgress;
		const actualProcessed = processed - cache;
		const actualTotal = total - cache;
		const percent = Math.round((actualProcessed / actualTotal) * 100);
		const eta = getETASecs(actualProcessed, actualTotal, processingState.promptProgress.time_ms);

		if (eta !== undefined) {
			const etaSecs = Math.ceil(eta);

			return t('Processing {percent}% (ETA: {secs}s)', { percent, secs: etaSecs });
		}

		return t('Processing {percent}%', { percent });
	}

	/**
	 * Returns live processing statistics for display (prompt processing phase)
	 * Returns last known stats when promptProgress becomes unavailable
	 */
	function getLiveProcessingStats(): LiveProcessingStats | null {
		if (processingState?.promptProgress) {
			const { cache, processed, time_ms, total } = processingState.promptProgress;
			const actualProcessed = processed - cache;
			const actualTotal = total - cache;

			if (actualProcessed > 0 && time_ms > 0) {
				const tokensPerSecond = actualProcessed / (time_ms / MS_PER_SECOND);

				return {
					timeMs: time_ms,
					tokensPerSecond,
					tokensProcessed: actualProcessed,
					totalTokens: actualTotal
				};
			}
		}

		// Return last known stats if promptProgress is no longer available
		return lastKnownProcessingStats;
	}

	/**
	 * Returns live generation statistics for display (token generation phase)
	 */
	function getLiveGenerationStats(): LiveGenerationStats | null {
		if (!processingState) return null;

		const { tokensDecoded, tokensPerSecond } = processingState;

		if (tokensDecoded <= 0) return null;

		// Calculate time from tokens and speed
		const timeMs =
			tokensPerSecond && tokensPerSecond > 0
				? (tokensDecoded / tokensPerSecond) * MS_PER_SECOND
				: 0;

		return {
			timeMs,
			tokensGenerated: tokensDecoded,
			tokensPerSecond: tokensPerSecond || 0
		};
	}

	return {
		getLiveGenerationStats,
		getLiveProcessingStats,
		getProcessingDetails,
		getProcessingMessage,
		getPromptProgressText,
		getTechnicalDetails,
		get processingState() {
			return processingState;
		},
		shouldShowDetails,
		startMonitoring,
		stopMonitoring
	};
}
