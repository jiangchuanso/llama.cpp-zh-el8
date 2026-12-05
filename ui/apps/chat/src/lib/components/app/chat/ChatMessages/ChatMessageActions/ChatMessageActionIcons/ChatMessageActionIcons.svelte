<script lang="ts">
	import { Checkbox } from '@ggml-org/llama-ui/ui/checkbox';
	import { Input } from '@ggml-org/llama-ui/ui/input';
	import { Label } from '@ggml-org/llama-ui/ui/label';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ArrowRight, Copy, Edit, GitBranch, RefreshCw, Trash2 } from '@lucide/svelte';
	import {
		ActionIcon,
		ChatMessageActionIconsBranchingControls,
		DialogConfirmation
	} from '#lib/components/app/index.ts';
	import { SHARE_ACTION } from '#lib/constants/index.ts';
	import { getChatMessageActionsContext, getChatMessageEditContext } from '#lib/contexts/index.ts';
	import { conversationsStore } from '#lib/stores/index.ts';
	import { t } from '#lib/i18n/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		justify: 'start' | 'end';
		actionsPosition: 'left' | 'right';
		onRegenerate?: () => void;
		onContinue?: () => void;
		showRawOutputSwitch?: boolean;
		rawOutputEnabled?: boolean;
		onRawOutputToggle?: (enabled: boolean) => void;
	}

	// Under a message the actions are furniture: a size down from a button, quiet until the pointer
	// arrives, and a little further apart now that they carry no fill to separate them.
	const ACTION_ICON_PROPS = { class: 'size-5 text-muted-foreground hover:text-foreground' };

	let {
		actionsPosition,
		justify,
		onContinue,
		onRawOutputToggle,
		onRegenerate,
		rawOutputEnabled = false,
		showRawOutputSwitch = false
	}: Props = $props();

	const messageActions = getChatMessageActionsContext();
	const editCtx = getChatMessageEditContext();

	let forkName = $state('');
	let forkIncludeAttachments = $state(true);

	function handleConfirmDelete() {
		messageActions.confirmDelete();
		messageActions.setShowDeleteDialog(false);
	}

	// fills the fork form each time the dialog opens, from the icon or the
	// message's context menu
	$effect(() => {
		if (!messageActions.showForkDialog) return;

		untrack(() => {
			const conv = conversationsStore.activeConversation;
			forkName = t('Fork of {name}', { name: conv?.name ?? t('Conversation') });
			forkIncludeAttachments = true;
		});
	});

	function handleConfirmFork() {
		messageActions.forkConversation?.({
			includeAttachments: forkIncludeAttachments,
			name: forkName.trim()
		});
		messageActions.setShowForkDialog(false);
	}
</script>

<div class="relative {justify === 'start' ? 'mt-2' : ''} flex h-6 items-center justify-between">
	<div
		class="{actionsPosition === 'left'
			? 'left-0'
			: 'right-0'} flex items-center gap-2 opacity-100 transition-opacity"
	>
		{#if messageActions.siblingInfo && messageActions.siblingInfo.totalSiblings > 1}
			<ChatMessageActionIconsBranchingControls />
		{/if}

		<div
			class="pointer-events-auto inset-0 flex items-center gap-1.5 opacity-100 transition-all duration-150"
		>
			<ActionIcon {...ACTION_ICON_PROPS} icon={Copy} onclick={messageActions.copy} tooltip={t('Copy')} />

			<ActionIcon {...ACTION_ICON_PROPS} icon={Edit} onclick={editCtx.startEdit} tooltip={t('Edit')} />

			{#if onRegenerate}
				<ActionIcon
					{...ACTION_ICON_PROPS}
					icon={RefreshCw}
					onclick={() => onRegenerate()}
					tooltip={t('Regenerate')}
				/>
			{/if}

			{#if onContinue}
				<ActionIcon
					{...ACTION_ICON_PROPS}
					icon={ArrowRight}
					onclick={onContinue}
					tooltip={t('Continue')}
				/>
			{/if}

			{#if messageActions.forkConversation}
				<ActionIcon
					{...ACTION_ICON_PROPS}
					icon={GitBranch}
					onclick={() => messageActions.setShowForkDialog(true)}
					tooltip={t('Fork conversation')}
				/>
			{/if}

			{#if messageActions.share}
				<ActionIcon
					{...ACTION_ICON_PROPS}
					icon={SHARE_ACTION.icon}
					onclick={messageActions.share}
					tooltip={t(SHARE_ACTION.label)}
				/>
			{/if}

			<ActionIcon
				{...ACTION_ICON_PROPS}
				icon={Trash2}
				onclick={messageActions.requestDelete}
				tooltip={t('Delete')}
			/>
		</div>
	</div>

	{#if showRawOutputSwitch}
		<div class="flex items-center gap-2">
			<span class="text-caption text-muted-foreground">{t('Show raw output')}</span>

			<Switch
				checked={rawOutputEnabled}
				onCheckedChange={(checked) => onRawOutputToggle?.(checked)}
			/>
		</div>
	{/if}
</div>

<DialogConfirmation
	cancelText={t('Cancel')}
	confirmText={messageActions.deletionInfo && messageActions.deletionInfo.totalCount > 1
		? t('Delete {count} messages', { count: messageActions.deletionInfo.totalCount })
		: t('Delete')}
	description={messageActions.deletionInfo && messageActions.deletionInfo.totalCount > 1
		? t(
				'This will delete {count} messages including: {user} user messages and {assistant} assistant responses. All messages in this branch and their responses will be permanently removed. This action cannot be undone.',
				{
					assistant: messageActions.deletionInfo.assistantMessages,
					count: messageActions.deletionInfo.totalCount,
					user: messageActions.deletionInfo.userMessages
				}
			)
		: t('Are you sure you want to delete this message? This action cannot be undone.')}
	icon={Trash2}
	onCancel={() => messageActions.setShowDeleteDialog(false)}
	onConfirm={handleConfirmDelete}
	open={messageActions.showDeleteDialog}
	title={t('Delete Message')}
	variant="destructive"
/>

<DialogConfirmation
	cancelText={t('Cancel')}
	confirmText={t('Fork')}
	description={t('Create a new conversation branching from this message.')}
	icon={GitBranch}
	onCancel={() => messageActions.setShowForkDialog(false)}
	onConfirm={handleConfirmFork}
	open={messageActions.showForkDialog}
	title={t('Fork Conversation')}
>
	<div class="flex flex-col gap-4 py-2">
		<div class="flex flex-col gap-2">
			<Label for="fork-name">{t('Title')}</Label>

			<Input
				bind:value={forkName}
				class="text-foreground"
				id="fork-name"
				placeholder={t('Enter fork name')}
				type="text"
			/>
		</div>

		<div class="flex items-center gap-2">
			<Checkbox
				checked={forkIncludeAttachments}
				id="fork-attachments"
				onCheckedChange={(checked) => {
					forkIncludeAttachments = checked === true;
				}}
			/>

			<Label class="cursor-pointer text-body-sm font-normal" for="fork-attachments">
				{t('Include all attachments')}
			</Label>
		</div>
	</div>
</DialogConfirmation>
