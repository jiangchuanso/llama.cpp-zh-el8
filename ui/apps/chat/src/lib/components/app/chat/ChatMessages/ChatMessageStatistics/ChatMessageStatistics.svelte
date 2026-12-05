<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { t } from '#lib/i18n/index.ts';
	import {
		BookOpenText,
		Clock,
		Gauge,
		Hourglass,
		Layers,
		Sparkles,
		WholeWord,
		Wrench
	} from '@lucide/svelte';
	import { ChatMessageStatisticsBadge } from '#lib/components/app/index.ts';
	import { DEFAULT_PERFORMANCE_TIME, MS_PER_SECOND, STATS_UNITS } from '#lib/constants/index.ts';
	import { ChatMessageStatisticsMode, ChatMessageStatsView } from '#lib/enums/index.ts';
	import { useNow } from '#lib/hooks/use-now.svelte.ts';
	import type { ChatMessageAgenticTimings } from '#lib/types/chat.js';
	import { formatElapsedTime, formatPerformanceTime } from '#lib/utils/index.ts';
	import type { Component } from 'svelte';

	interface Props {
		predictedTokens?: number;
		predictedMs?: number;
		promptTokens?: number;
		promptMs?: number;
		isLive?: boolean;
		isProcessingPrompt?: boolean;
		initialView?: ChatMessageStatsView;
		agenticTimings?: ChatMessageAgenticTimings;
		onActiveViewChange?: (view: ChatMessageStatsView) => void;
		hideSummary?: boolean;
		mode?: ChatMessageStatisticsMode;
		/** Start of a running task (ms since epoch): the task time ticks from it. */
		taskStartedAt?: number | null;
	}

	let {
		agenticTimings,
		hideSummary = false,
		initialView = ChatMessageStatsView.GENERATION,
		isLive = false,
		isProcessingPrompt = false,
		mode = ChatMessageStatisticsMode.SWITCHABLE,
		onActiveViewChange,
		predictedMs,
		predictedTokens,
		promptMs,
		promptTokens,
		taskStartedAt = null
	}: Props = $props();

	let isSwitchable = $derived(mode === ChatMessageStatisticsMode.SWITCHABLE);

	let activeView: ChatMessageStatsView = $derived(
		mode === ChatMessageStatisticsMode.READING
			? ChatMessageStatsView.READING
			: mode === ChatMessageStatisticsMode.GENERATION
				? ChatMessageStatsView.GENERATION
				: initialView
	);
	let hasAutoSwitchedToGeneration = $state(false);

	$effect(() => {
		if (isSwitchable) {
			onActiveViewChange?.(activeView);
		}
	});

	// In live mode: auto-switch to GENERATION tab when prompt processing completes
	$effect(() => {
		if (isLive && isSwitchable) {
			// Auto-switch to generation tab only when prompt processing is done (once)
			if (
				!hasAutoSwitchedToGeneration &&
				!isProcessingPrompt &&
				predictedTokens &&
				predictedTokens > 0
			) {
				activeView = ChatMessageStatsView.GENERATION;
				hasAutoSwitchedToGeneration = true;
			} else if (!hasAutoSwitchedToGeneration) {
				// Stay on READING while prompt is still being processed
				activeView = ChatMessageStatsView.READING;
			}
		}
	});

	let hasGenerationStats = $derived(
		predictedTokens !== undefined &&
			predictedTokens > 0 &&
			predictedMs !== undefined &&
			predictedMs > 0
	);

	let tokensPerSecond = $derived(
		hasGenerationStats ? (predictedTokens! / predictedMs!) * MS_PER_SECOND : 0
	);
	let formattedTime = $derived(
		predictedMs !== undefined ? formatPerformanceTime(predictedMs) : DEFAULT_PERFORMANCE_TIME
	);

	let promptTokensPerSecond = $derived(
		promptTokens !== undefined && promptMs !== undefined && promptMs > 0
			? (promptTokens / promptMs) * MS_PER_SECOND
			: undefined
	);

	let formattedPromptTime = $derived(
		promptMs !== undefined ? formatPerformanceTime(promptMs) : undefined
	);

	let hasPromptStats = $derived(
		promptTokens !== undefined &&
			promptMs !== undefined &&
			promptTokensPerSecond !== undefined &&
			formattedPromptTime !== undefined
	);

	let isGenerationDisabled = $derived(isLive && isSwitchable && !hasGenerationStats);

	let hasAgenticStats = $derived(agenticTimings !== undefined && agenticTimings.toolCallsCount > 0);

	let agenticToolsPerSecond = $derived(
		hasAgenticStats && agenticTimings!.toolsMs > 0
			? (agenticTimings!.toolCallsCount / agenticTimings!.toolsMs) * MS_PER_SECOND
			: 0
	);

	let formattedAgenticToolsTime = $derived(
		hasAgenticStats ? formatPerformanceTime(agenticTimings!.toolsMs) : DEFAULT_PERFORMANCE_TIME
	);

	// wall time of the whole task when recorded (permission waits included);
	// older messages fall back to the sum of LLM and tool time
	let agenticTotalTimeMs = $derived(
		hasAgenticStats
			? (agenticTimings!.totalMs ??
					agenticTimings!.toolsMs +
						agenticTimings!.llm.predicted_ms +
						agenticTimings!.llm.prompt_ms)
			: 0
	);

	let formattedAgenticTotalTime = $derived(formatPerformanceTime(agenticTotalTimeMs));

	const now = useNow(() => taskStartedAt !== null);

	// the whole reply, from the prompt to the answer: live while it runs, then as recorded
	let formattedTaskTime = $derived(
		taskStartedAt !== null
			? formatElapsedTime(now.current - taskStartedAt)
			: agenticTimings?.totalMs !== undefined
				? formatPerformanceTime(agenticTimings.totalMs)
				: undefined
	);

	const fixedFormatter = new Intl.NumberFormat(undefined, {
		maximumFractionDigits: 2,
		minimumFractionDigits: 2
	});
</script>

{#snippet viewButton(opts: {
	view: ChatMessageStatsView;
	icon: Component;
	label: string;
	tooltipText: string;
	disabled?: boolean;
})}
	{@const IconComponent = opts.icon}
	<Tooltip.Root>
		<Tooltip.Trigger>
			<!-- prevent another nested button element -->
			{#snippet child({ props })}
				<button
					{...props}
					class="inline-flex size-5 items-center justify-center rounded-sm transition-colors {activeView ===
					opts.view
						? 'bg-(--surface-lifted) text-(--fg-default) shadow-(--elevation-control)'
						: opts.disabled
							? 'cursor-not-allowed opacity-40'
							: 'hover:text-(--fg-default)'}"
					disabled={opts.disabled}
					onclick={() => !opts.disabled && (activeView = opts.view)}
					type="button"
				>
					<IconComponent class="size-icon-xs" />

					<span class="sr-only">{t(opts.label)}</span>
				</button>
			{/snippet}
		</Tooltip.Trigger>

		<Tooltip.Content>
			<p>{t(opts.tooltipText)}</p>
		</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

<!-- the view toggle and the numbers it switches between, with room between them: the row this
     sits in owns the spacing to anything else, so the numbers add no padding of their own -->
<div class="inline-flex items-center gap-1 text-caption text-muted-foreground">
	{#if isSwitchable}
		<div
			class="inline-flex items-center gap-0.5 rounded-md bg-(--surface-muted) p-0.5 shadow-(--elevation-inset)"
		>
			{#if hasPromptStats || isLive}
				{@render viewButton({
					icon: BookOpenText,
					label: 'Reading',
					tooltipText: 'Processing',
					view: ChatMessageStatsView.READING
				})}
			{/if}

			{@render viewButton({
				disabled: isGenerationDisabled,
				icon: Sparkles,
				label: 'Generation',
				tooltipText: isGenerationDisabled ? 'Waiting for tokens...' : 'Generation',
				view: ChatMessageStatsView.GENERATION
			})}

			{#if hasAgenticStats}
				{@render viewButton({
					icon: Wrench,
					label: 'Tools',
					tooltipText: 'Tool calls',
					view: ChatMessageStatsView.TOOLS
				})}

				{#if !hideSummary}
					{@render viewButton({
						icon: Layers,
						label: 'Summary',
						tooltipText: 'Agentic summary',
						view: ChatMessageStatsView.SUMMARY
					})}
				{/if}
			{/if}
		</div>
	{/if}

	<!-- the row this sits in owns the spacing, so the numbers add no padding of their own to the
	     gap between them and the model's name beside them -->
	<div class="flex items-center gap-1 max-md:pt-1">
		{#if activeView === ChatMessageStatsView.GENERATION && hasGenerationStats}
			<!-- the whole task first, what the turn cost end to end, then the inference that cost it -->
			{#if formattedTaskTime !== undefined}
				<ChatMessageStatisticsBadge
					class="bg-transparent"
					icon={Hourglass}
					tooltipLabel="Total task time, from the prompt to the answer"
					value={formattedTaskTime}
				/>
			{/if}

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={WholeWord}
				tooltipLabel="Decoded tokens"
				value="{predictedTokens?.toLocaleString()} tokens"
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Clock}
				tooltipLabel="Decode time"
				value={formattedTime}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Gauge}
				tooltipLabel={t('Decode speed')}
				value={t('{value} t/s', { value: fixedFormatter.format(tokensPerSecond) })}
			/>
		{:else if activeView === ChatMessageStatsView.TOOLS && hasAgenticStats}
			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Wrench}
				tooltipLabel="Tool calls executed"
				value={t('{value} calls', { value: agenticTimings!.toolCallsCount.toLocaleString() })}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Clock}
				tooltipLabel="Tool execution time"
				value={formattedAgenticToolsTime}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Gauge}
				tooltipLabel="Tool execution rate"
				value={t('{value} calls/s', { value: fixedFormatter.format(agenticToolsPerSecond) })}
			/>
		{:else if activeView === ChatMessageStatsView.SUMMARY && hasAgenticStats}
			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Clock}
				tooltipLabel="Total task time"
				value={formattedAgenticTotalTime}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Layers}
				tooltipLabel="Agentic turns (LLM calls)"
				value={t('{value} turns', { value: agenticTimings!.turns.toLocaleString() })}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={WholeWord}
				tooltipLabel={t('Total tokens decoded')}
				value={t('{value} tokens', { value: agenticTimings!.llm.predicted_n.toLocaleString() })}
			/>
		{:else if hasPromptStats && (mode === ChatMessageStatisticsMode.READING || isSwitchable)}
			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={WholeWord}
				tooltipLabel={t('Prefill tokens')}
				value={t('{value} tokens', { value: (promptTokens ?? 0).toLocaleString() })}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Clock}
				tooltipLabel="Prefill time"
				value={formattedPromptTime ?? '0s'}
			/>

			<ChatMessageStatisticsBadge
				class="bg-transparent"
				icon={Gauge}
				tooltipLabel={t('Prefill speed')}
				value={t('{value} tokens/s', { value: fixedFormatter.format(promptTokensPerSecond!) })}
			/>
		{/if}
	</div>
</div>
