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
// slates, newest first, so remembering more than that is enough to never repeat one.
const REMEMBER = 500;

/**
 * The slates in this poll that were not seen before. On the first poll every slate is
 * remembered and none is new (a trigger starts from now), unless n8n is testing the node: then
 * the newest slate comes back as a sample.
 */
export function newSlates(
	slates: IDataObject[],
	seen: string[] | undefined,
	manual: boolean,
): { fresh: IDataObject[]; seen: string[] } {
	const ids = slates.map((slate) => slate.shareId as string).filter(Boolean);
	if (!seen) {
		return { fresh: manual && slates.length ? [slates[0]] : [], seen: ids.slice(0, REMEMBER) };
	}
	const known = new Set(seen);
	const fresh = slates.filter((slate) => slate.shareId && !known.has(slate.shareId as string));
	const merged = [...ids, ...seen.filter((id) => !ids.includes(id))].slice(0, REMEMBER);
	// Oldest first, so a workflow handles them in the order they were made.
	return { fresh: fresh.reverse(), seen: merged };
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
		const qs: IDataObject = { scope, limit: 100 };
		if (scope === 'project') qs.projectId = this.getNodeParameter('projectId') as string;

		const response = await slateboxApiRequest.call(this, 'GET', '/slates', undefined, qs);
		const slates = (response.slates as IDataObject[]) ?? [];

		const staticData = this.getWorkflowStaticData('node');
		const key = `seen:${scope}:${(qs.projectId as string) ?? ''}`;
		const { fresh, seen } = newSlates(
			slates,
			staticData[key] as string[] | undefined,
			this.getMode() === 'manual',
		);
		staticData[key] = seen;

		if (!fresh.length) return null;
		return [this.helpers.returnJsonArray(fresh)];
	}
}
