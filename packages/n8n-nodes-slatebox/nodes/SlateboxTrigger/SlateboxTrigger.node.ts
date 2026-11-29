import type {
	IDataObject,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { slateboxApiRequest } from '../Slatebox/GenericFunctions';

// How many slate IDs the trigger remembers between polls. The list call returns at most 100
// slates, newest made first, so remembering more than that is enough to never repeat one.
const REMEMBER = 500;

/** A slate's creation time in milliseconds, or null when Slatebox does not know it. */
const createdAt = (slate: IDataObject): number | null => {
	const at = typeof slate.created === 'string' ? Date.parse(slate.created) : Number.NaN;
	return Number.isFinite(at) ? at : null;
};

/**
 * The slates in this poll that were made since the trigger started and not seen before.
 *
 * Only a slate made at or after `since` counts. `since` is set on the first poll from Slatebox's
 * own clock (the newest creation time it lists), so a slate that only now shows up in the list
 * (an old slate moved into the project, shared with you, or pushed up by a deletion) is not a new
 * slate, and neither is a slate whose creation time Slatebox does not know (made long ago).
 * On the first poll nothing is new, unless n8n is testing the node: then the newest slate comes
 * back as a sample.
 */
export function newSlates(
	slates: IDataObject[],
	state: { seen?: string[]; since?: number } | undefined,
	manual: boolean,
	now: number = Date.now(),
): { fresh: IDataObject[]; seen: string[]; since: number } {
	const dated = slates.filter((slate) => slate.shareId && createdAt(slate) !== null);
	const ids = dated.map((slate) => slate.shareId as string);
	if (!state?.seen || typeof state.since !== 'number') {
		const newest = dated.reduce<number | null>((max, slate) => {
			const at = createdAt(slate) as number;
			return max === null || at > max ? at : max;
		}, null);
		return {
			fresh: manual && dated.length ? [dated[0]] : [],
			seen: ids.slice(0, REMEMBER),
			// No slate yet: start from now (n8n's clock), the best there is.
			since: newest ?? now,
		};
	}
	const known = new Set(state.seen);
	const since = state.since;
	const fresh = dated.filter(
		(slate) => !known.has(slate.shareId as string) && (createdAt(slate) as number) >= since,
	);
	const merged = [...ids, ...state.seen.filter((id) => !ids.includes(id))].slice(0, REMEMBER);
	// Oldest first, so a workflow handles them in the order they were made.
	return { fresh: fresh.reverse(), seen: merged, since };
}

export class SlateboxTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Slatebox Trigger',
		name: 'slateboxTrigger',
		icon: { light: 'file:slatebox.svg', dark: 'file:slatebox.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{"New slate (" + $parameter["scope"] + ")"}}',
		description: 'Starts the workflow when a slate is made in Slatebox',
		defaults: { name: 'Slatebox Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'slateboxApi', required: true }],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				options: [
					{
						name: 'New Slate',
						value: 'newSlate',
						description: 'A slate is made (checked on the polling schedule)',
					},
				],
				default: 'newSlate',
			},
			{
				displayName: 'Scope',
				name: 'scope',
				type: 'options',
				options: [
					{ name: 'Mine', value: 'mine', description: 'Slates you own' },
					{ name: 'Team', value: 'team', description: 'Your team’s slates you may open' },
					{ name: 'Project', value: 'project', description: 'Slates in one project' },
				],
				default: 'mine',
			},
			{
				displayName: 'Project ID',
				name: 'projectId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { scope: ['project'] } },
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const scope = this.getNodeParameter('scope') as string;
		// Newest made first (sort "created"): a slate that was only edited never moves up the list.
		const qs: IDataObject = { scope, sort: 'created', limit: 100 };
		if (scope === 'project') qs.projectId = this.getNodeParameter('projectId') as string;

		const response = await slateboxApiRequest.call(this, 'GET', '/slates', undefined, qs);
		const slates = (response.slates as IDataObject[]) ?? [];

		const staticData = this.getWorkflowStaticData('node');
		const key = `new-slates:${scope}:${(qs.projectId as string) ?? ''}`;
		const { fresh, seen, since } = newSlates(
			slates,
			staticData[key] as { seen?: string[]; since?: number } | undefined,
			this.getMode() === 'manual',
		);
		staticData[key] = { seen, since };

		if (!fresh.length) return null;
		return [this.helpers.returnJsonArray(fresh)];
	}
}
