import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	boardRowPlan,
	noteLines,
	outlineToMermaid,
	pickBoard,
	shareIdOf,
	slateboxApiRequest,
	stickyNotesPlan,
} from './GenericFunctions';

type Show = NonNullable<NonNullable<INodeProperties['displayOptions']>['show']>;

const slateLocator = (show: Show): INodeProperties => ({
	displayName: 'Slate',
	name: 'slate',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The slate to work on',
	displayOptions: { show },
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'searchSlates', searchable: true },
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. aBc123XyZ',
			validation: [
				{
					type: 'regex',
					properties: { regex: '^[A-Za-z0-9_-]+$', errorMessage: 'Not a slate ID' },
				},
			],
		},
		{
			displayName: 'By URL',
			name: 'url',
			type: 'string',
			placeholder: 'e.g. https://app.slatebox.com/canvas/aBc123XyZ',
			extractValue: { type: 'regex', regex: '/canvas/([A-Za-z0-9_-]+)' },
			validation: [
				{
					type: 'regex',
					properties: { regex: '.*/canvas/[A-Za-z0-9_-]+.*', errorMessage: 'Not a slate URL' },
				},
			],
		},
	],
});

const projectField = (show: Show): INodeProperties => ({
	displayName: 'Additional Fields',
	name: 'additionalFields',
	type: 'collection',
	placeholder: 'Add Field',
	default: {},
	displayOptions: { show },
	options: [
		{
			displayName: 'Project ID',
			name: 'projectId',
			type: 'string',
			default: '',
			description: 'Make the slate in this project or folder (you need to be an editor of it)',
		},
	],
});

export class Slatebox implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Slatebox',
		name: 'slatebox',
		icon: { light: 'file:slatebox.svg', dark: 'file:slatebox.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Make slates, add sticky notes and board rows, ask the Slatebox agent to draw, and make presentations',
		defaults: { name: 'Slatebox' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'slateboxApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Agent', value: 'agent' },
					{ name: 'Board', value: 'board' },
					{ name: 'Presentation', value: 'presentation' },
					{ name: 'Slate', value: 'slate' },
					{ name: 'Sticky Note', value: 'stickyNote' },
				],
				default: 'slate',
			},

			// ─── Operations ────────────────────────────────────────────────
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['slate'] } },
				options: [
					{
						name: 'Create From Outline',
						value: 'createFromOutline',
						description: 'Make a mind map slate from an indented outline',
						action: 'Create a slate from an outline',
					},
					{
						name: 'Create From Text',
						value: 'createFromText',
						description: 'Make a diagram slate from plain-text steps',
						action: 'Create a slate from text',
					},
					{
						name: 'Get Many',
						value: 'getAll',
						description: 'Find slates by name',
						action: 'Get many slates',
					},
					{
						name: 'Get Share Link',
						value: 'getShareLink',
						description: 'Get the address people open a slate at',
						action: 'Get a share link for a slate',
					},
				],
				default: 'createFromText',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['stickyNote'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						description: 'Add sticky notes to a slate, one per line',
						action: 'Create sticky notes',
					},
				],
				default: 'create',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['board'] } },
				options: [
					{
						name: 'Add Row',
						value: 'addRow',
						description: 'Add a card (a row) to a lane of a board on a slate',
						action: 'Add a row to a board',
					},
				],
				default: 'addRow',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['agent'] } },
				options: [
					{
						name: 'Ask To Draw',
						value: 'askToDraw',
						description: 'Ask the Slatebox agent to draw or change something on a slate',
						action: 'Ask the agent to draw on a slate',
					},
				],
				default: 'askToDraw',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['presentation'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						description: 'Make a presentation of a slate',
						action: 'Create a presentation',
					},
				],
				default: 'create',
			},

			// ─── Slate: create from text ───────────────────────────────────
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				typeOptions: { rows: 6 },
				default: '',
				required: true,
				placeholder: 'e.g. Field report → Triage → Support reply',
				description:
					'Plain text, up to 1,200 characters and 24 notes. Connect two steps with → or ->.',
				displayOptions: { show: { resource: ['slate'], operation: ['createFromText'] } },
			},
			projectField({ resource: ['slate'], operation: ['createFromText'] }),

			// ─── Slate: create from outline ────────────────────────────────
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. Q3 launch',
				description: 'The slate name and the central idea of the mind map',
				displayOptions: { show: { resource: ['slate'], operation: ['createFromOutline'] } },
			},
			{
				displayName: 'Outline',
				name: 'outline',
				type: 'string',
				typeOptions: { rows: 8 },
				default: '',
				required: true,
				placeholder: '- Goals\n  - Grow signups\n- Risks\n  - Late copy',
				description:
					'One idea per line. Indent with spaces or tabs to nest; Markdown bullets and numbers are fine.',
				displayOptions: { show: { resource: ['slate'], operation: ['createFromOutline'] } },
			},
			projectField({ resource: ['slate'], operation: ['createFromOutline'] }),

			// ─── Slate: get many ───────────────────────────────────────────
			{
				displayName: 'Scope',
				name: 'scope',
				type: 'options',
				options: [
					{ name: 'Mine', value: 'mine', description: 'Slates you own' },
					{ name: 'Team', value: 'team', description: 'Your team’s slates you may open' },
					{ name: 'Project', value: 'project', description: 'Every slate in a project' },
				],
				default: 'mine',
				displayOptions: { show: { resource: ['slate'], operation: ['getAll'] } },
			},
			{
				displayName: 'Project ID',
				name: 'projectId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['slate'], operation: ['getAll'], scope: ['project'] },
				},
			},
			{
				displayName: 'Name Contains',
				name: 'q',
				type: 'string',
				default: '',
				description: 'Only slates whose name contains this',
				displayOptions: { show: { resource: ['slate'], operation: ['getAll'] } },
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 50,
				description: 'Max number of results to return',
				displayOptions: { show: { resource: ['slate'], operation: ['getAll'] } },
			},

			// ─── Slate locator for operations on one slate ─────────────────
			slateLocator({
				resource: ['slate', 'stickyNote', 'board', 'agent', 'presentation'],
				operation: ['getShareLink', 'create', 'addRow', 'askToDraw'],
			}),

			// ─── Slate: get share link ─────────────────────────────────────
			{
				displayName: 'Turn On Link Sharing',
				name: 'turnOnLink',
				type: 'boolean',
				default: false,
				description:
					'Whether to turn on the slate’s link so anyone holding it can open the slate (you must own the slate)',
				displayOptions: { show: { resource: ['slate'], operation: ['getShareLink'] } },
			},
			{
				displayName: 'Link Role',
				name: 'linkRole',
				type: 'options',
				options: [
					{ name: 'Read', value: 'read' },
					{ name: 'Comment', value: 'comment' },
					{ name: 'Edit', value: 'edit' },
				],
				default: 'read',
				description: 'What people who open the link may do',
				displayOptions: {
					show: { resource: ['slate'], operation: ['getShareLink'], turnOnLink: [true] },
				},
			},

			// ─── Sticky notes ──────────────────────────────────────────────
			{
				displayName: 'Notes',
				name: 'notes',
				type: 'string',
				typeOptions: { rows: 6 },
				default: '',
				required: true,
				placeholder: 'Idea one\nIdea two',
				description: 'One sticky note per line, up to 50',
				displayOptions: { show: { resource: ['stickyNote'], operation: ['create'] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { resource: ['stickyNote'], operation: ['create'] } },
				options: [
					{
						displayName: 'Color',
						name: 'color',
						type: 'color',
						default: '#fbcc88',
						description: 'The notes’ fill color',
					},
					{
						displayName: 'Next To Note ID',
						name: 'nextTo',
						type: 'string',
						default: '',
						description: 'Put the first note to the right of this note',
					},
				],
			},

			// ─── Board: add row ────────────────────────────────────────────
			{
				displayName: 'Lane',
				name: 'lane',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'e.g. To do',
				description: 'The lane (column or stage) the row goes in, by name or ID',
				displayOptions: { show: { resource: ['board'], operation: ['addRow'] } },
			},
			{
				displayName: 'Label',
				name: 'label',
				type: 'string',
				default: '',
				required: true,
				description: 'What the row says, up to 80 characters',
				displayOptions: { show: { resource: ['board'], operation: ['addRow'] } },
			},
			{
				displayName: 'Additional Fields',
				name: 'boardFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['board'], operation: ['addRow'] } },
				options: [
					{
						displayName: 'Amount',
						name: 'amount',
						type: 'number',
						default: 0,
						description: 'On a pipeline or budget board: the deal amount or cost',
					},
					{
						displayName: 'Board',
						name: 'boardId',
						type: 'string',
						default: '',
						description:
							'The board’s ID or title, when the slate holds more than one board (main is the first)',
					},
				],
			},

			// ─── Agent: ask to draw ────────────────────────────────────────
			{
				displayName: 'Request',
				name: 'request',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				placeholder: 'e.g. Draw our onboarding flow as a flowchart',
				description: 'What the Slatebox agent should do, in plain words (up to 500 characters)',
				displayOptions: { show: { resource: ['agent'], operation: ['askToDraw'] } },
			},

			// ─── Presentation: create ──────────────────────────────────────
			{
				displayName: 'Options',
				name: 'presentationOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { resource: ['presentation'], operation: ['create'] } },
				options: [
					{
						displayName: 'Brief',
						name: 'brief',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
						description: 'What the presentation should focus on, in plain words',
					},
					{
						displayName: 'Style',
						name: 'style',
						type: 'options',
						options: [
							{ name: 'Blueprint', value: 'blueprint' },
							{ name: 'Calm', value: 'calm' },
							{ name: 'Editorial', value: 'editorial' },
							{ name: 'Journey', value: 'journey' },
							{ name: 'Neon', value: 'neon' },
							{ name: 'Sketch', value: 'sketch' },
							{ name: 'Stage', value: 'stage' },
							{ name: 'Voyage', value: 'voyage' },
						],
						default: 'voyage',
						description: 'The style it plays in. Leave it out and the agent chooses.',
					},
				],
			},
		],
	};

	methods = {
		listSearch: {
			async searchSlates(
				this: ILoadOptionsFunctions,
				filter?: string,
			): Promise<INodeListSearchResult> {
				const qs: IDataObject = { limit: 50 };
				if (filter) qs.q = filter;
				const response = await slateboxApiRequest.call(this, 'GET', '/slates', undefined, qs);
				const slates = (response.slates as IDataObject[]) ?? [];
				return {
					results: slates.map((slate) => ({
						name: (slate.name as string) || (slate.shareId as string),
						value: slate.shareId as string,
						url: slate.url as string,
					})),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const result = await runOperation.call(this, resource, operation, i);
				const rows = Array.isArray(result) ? result : [result];
				for (const json of rows) returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				// Both constructors hand back an error a request helper already wrapped.
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

function slateIdParam(this: IExecuteFunctions, i: number): string {
	const value = this.getNodeParameter('slate', i, '', { extractValue: true }) as string;
	const shareId = shareIdOf(value);
	if (!shareId) throw new NodeOperationError(this.getNode(), 'Choose a slate', { itemIndex: i });
	return shareId;
}

async function runOperation(
	this: IExecuteFunctions,
	resource: string,
	operation: string,
	i: number,
): Promise<IDataObject | IDataObject[]> {
	if (resource === 'slate' && operation === 'createFromText') {
		const text = this.getNodeParameter('text', i) as string;
		const fields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
		const body: IDataObject = { kind: 'diagram', brief: text };
		if (fields.projectId) body.projectId = fields.projectId;
		return await slateboxApiRequest.call(this, 'POST', '/slates', body);
	}

	if (resource === 'slate' && operation === 'createFromOutline') {
		const name = this.getNodeParameter('name', i) as string;
		const outline = this.getNodeParameter('outline', i) as string;
		const fields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
		let mermaid: string;
		try {
			mermaid = outlineToMermaid(name, outline);
		} catch (error) {
			throw new NodeOperationError(this.getNode(), (error as Error).message, { itemIndex: i });
		}
		const body: IDataObject = { mermaid, name: name.trim().slice(0, 200) || 'Outline' };
		if (fields.projectId) body.projectId = fields.projectId;
		return await slateboxApiRequest.call(this, 'POST', '/slates/mermaid', body);
	}

	if (resource === 'slate' && operation === 'getAll') {
		const scope = this.getNodeParameter('scope', i) as string;
		const qs: IDataObject = { scope, limit: this.getNodeParameter('limit', i) as number };
		const q = this.getNodeParameter('q', i, '') as string;
		if (q) qs.q = q;
		if (scope === 'project') qs.projectId = this.getNodeParameter('projectId', i) as string;
		const response = await slateboxApiRequest.call(this, 'GET', '/slates', undefined, qs);
		return (response.slates as IDataObject[]) ?? [];
	}

	if (resource === 'slate' && operation === 'getShareLink') {
		const shareId = slateIdParam.call(this, i);
		const slate = await slateboxApiRequest.call(this, 'GET', `/slates/${shareId}`, undefined, {
			fields: 'text',
			limit: 1,
		});
		const access = (slate.access as IDataObject) ?? {};
		const out: IDataObject = {
			shareId: slate.shareId ?? shareId,
			name: slate.name,
			url: slate.url,
			visibility: access.visibility,
			linkRole: access.linkRole ?? null,
			yourRole: access.yourRole,
			embed: slate.embed ?? null,
		};
		if (this.getNodeParameter('turnOnLink', i, false) as boolean) {
			const role = this.getNodeParameter('linkRole', i, 'read') as string;
			const invite = await slateboxApiRequest.call(this, 'POST', `/slates/${shareId}/invite`, {
				role,
			});
			out.url = invite.url;
			out.linkRole = invite.role;
			out.inviteId = invite.inviteId;
		}
		return out;
	}

	if (resource === 'stickyNote' && operation === 'create') {
		const shareId = slateIdParam.call(this, i);
		const notes = noteLines(this.getNodeParameter('notes', i) as string);
		if (!notes.length) {
			throw new NodeOperationError(this.getNode(), 'Write at least one note', { itemIndex: i });
		}
		if (notes.length > 50) {
			throw new NodeOperationError(this.getNode(), 'Add up to 50 sticky notes at a time', {
				itemIndex: i,
			});
		}
		const options = this.getNodeParameter('options', i, {}) as IDataObject;
		const slate = await slateboxApiRequest.call(this, 'GET', `/slates/${shareId}`, undefined, {
			fields: 'text',
			limit: 1,
		});
		const plan = stickyNotesPlan(notes, {
			color: (options.color as string) || undefined,
			nextTo: (options.nextTo as string) || undefined,
		});
		return await slateboxApiRequest.call(this, 'POST', `/slates/${shareId}/operations`, {
			userMessage: plan.message,
			expectedRevision: Number(slate.revision ?? 0),
			plan,
		});
	}

	if (resource === 'board' && operation === 'addRow') {
		const shareId = slateIdParam.call(this, i);
		const lane = this.getNodeParameter('lane', i) as string;
		const label = this.getNodeParameter('label', i) as string;
		const fields = this.getNodeParameter('boardFields', i, {}) as IDataObject;
		const amount = fields.amount === undefined ? undefined : Number(fields.amount);
		const save = async (revision: number, boardId?: string) => {
			const plan = boardRowPlan(lane, label, revision, { boardId, amount });
			return await slateboxApiRequest.call(this, 'POST', `/slates/${shareId}/operations`, {
				userMessage: plan.message,
				plan,
			});
		};
		const slate = await slateboxApiRequest.call(this, 'GET', `/slates/${shareId}`, undefined, {
			fields: 'text',
			limit: 1,
		});
		let picked: { boardId?: string; revision: number };
		try {
			picked = pickBoard(slate, (fields.boardId as string) || undefined);
		} catch (error) {
			throw new NodeOperationError(this.getNode(), (error as Error).message, { itemIndex: i });
		}
		try {
			return await save(picked.revision, picked.boardId);
		} catch (error) {
			// Someone moved a card on the board since it was read: read it again and try once more.
			if ((error as NodeApiError).context?.slateboxCode !== 'slate_changed') {
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
			const fresh = await slateboxApiRequest.call(this, 'GET', `/slates/${shareId}`, undefined, {
				fields: 'text',
				limit: 1,
			});
			const again = pickBoard(fresh, picked.boardId);
			return await save(again.revision, again.boardId);
		}
	}

	if (resource === 'agent' && operation === 'askToDraw') {
		const shareId = slateIdParam.call(this, i);
		const text = this.getNodeParameter('request', i) as string;
		return await slateboxApiRequest.call(this, 'POST', `/slates/${shareId}/agent-tasks`, {
			text,
			assignee: 'slatebox',
		});
	}

	if (resource === 'presentation' && operation === 'create') {
		const shareId = slateIdParam.call(this, i);
		const options = this.getNodeParameter('presentationOptions', i, {}) as IDataObject;
		const body: IDataObject = {};
		if (options.style) body.style = options.style;
		if (options.brief) body.brief = options.brief;
		return await slateboxApiRequest.call(this, 'POST', `/slates/${shareId}/presentation`, body);
	}

	throw new NodeOperationError(
		this.getNode(),
		`The operation "${operation}" is not known for "${resource}"`,
		{ itemIndex: i },
	);
}
