import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { dist, httpError, makeContext, rl } from './context.mjs';

const { Slatebox } = dist('nodes/Slatebox/Slatebox.node.js');
const { SlateboxTrigger, newSlates } = dist('nodes/SlateboxTrigger/SlateboxTrigger.node.js');
const { SlateboxApi } = dist('credentials/SlateboxApi.credentials.js');

const BASE = 'https://slates.example.test/api/v1';
const run = (context) => new Slatebox().execute.call(context);

// The app's API description, when this package sits in the Slatebox repository: every request
// body the nodes send must use only fields the API accepts.
const openapiPath = fileURLToPath(
	new URL('../../../web/app/server/actions/generated/openapi.json', import.meta.url),
);
const openapi = existsSync(openapiPath) ? JSON.parse(readFileSync(openapiPath, 'utf8')) : null;

function resolve(schema) {
	if (schema?.$ref) return resolve(openapi.components.schemas[schema.$ref.split('/').pop()]);
	return schema;
}

function pathKey(url) {
	const path = url.slice(BASE.length);
	for (const key of Object.keys(openapi.paths)) {
		const pattern = new RegExp(`^${key.replace(/\{[^}]+\}/g, '[^/]+')}$`);
		if (pattern.test(path)) return key;
	}
	return null;
}

function assertBodyFits(request) {
	if (!openapi) return;
	const key = pathKey(request.url);
	assert.ok(key, `no API path for ${request.url}`);
	const operation = openapi.paths[key][request.method.toLowerCase()];
	assert.ok(operation, `no ${request.method} ${key} in the API`);
	if (request.body === undefined) return;
	const schema = resolve(operation.requestBody.content['application/json'].schema);
	const variants = schema.oneOf ? schema.oneOf.map(resolve) : [schema];
	const fits = variants.some(
		(variant) =>
			Object.keys(request.body).every((field) => field in (variant.properties ?? {})) &&
			(variant.required ?? []).every((field) => field in request.body),
	);
	assert.ok(
		fits,
		`${request.method} ${key} body ${JSON.stringify(request.body)} does not fit the API`,
	);
	// For headers the API requires (Idempotency-Key on POST /slates).
	for (const parameter of operation.parameters ?? []) {
		if (parameter.in === 'header' && parameter.required) {
			assert.ok(request.headers[parameter.name], `${key} needs the ${parameter.name} header`);
		}
	}
}

function assertPlanFits(plan) {
	if (!openapi) return;
	const schemas = openapi.components.schemas;
	const canvasOp = schemas.CanvasPlan.properties.operations.items;
	const editsOp = schemas.WorkshopEditsPlan.properties.operations.items;
	for (const op of plan.operations) {
		if (op.kind === 'workshop_edits') {
			for (const field of Object.keys(op))
				assert.ok(field in editsOp.properties, `workshop_edits.${field}`);
			const addCard = editsOp.properties.edits.items.oneOf.find(
				(e) => e.properties.kind.const === 'add_card',
			);
			for (const edit of op.edits) {
				for (const field of Object.keys(edit))
					assert.ok(field in addCard.properties, `add_card.${field}`);
			}
		} else {
			for (const field of Object.keys(op))
				assert.ok(field in canvasOp.properties, `${op.kind}.${field}`);
			assert.ok(canvasOp.properties.preset.enum.includes(op.preset));
		}
	}
}

function assertAuthenticated(context) {
	for (const request of context.requests) {
		assert.equal(request.credentialName, 'slateboxApi');
		assert.ok(request.url.startsWith(`${BASE}/`), request.url);
		if (request.method === 'POST')
			assert.match(request.headers['Idempotency-Key'], /^[!-~]{1,128}$/);
		assertBodyFits(request);
	}
}

test('Slate › Create From Text: POST /slates as a diagram brief', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'slate',
				operation: 'createFromText',
				text: 'Report → Reply',
				additionalFields: { projectId: 'p1' },
			},
		],
		replies: [
			{
				shareId: 's1',
				url: 'https://slates.example.test/canvas/s1',
				diagram: { name: 'x', nodeCount: 2 },
			},
		],
	});
	const [out] = await run(context);
	assert.deepEqual(out, [
		{
			json: {
				shareId: 's1',
				url: 'https://slates.example.test/canvas/s1',
				diagram: { name: 'x', nodeCount: 2 },
			},
			pairedItem: { item: 0 },
		},
	]);
	assert.equal(context.requests.length, 1);
	assert.equal(context.requests[0].method, 'POST');
	assert.equal(context.requests[0].url, `${BASE}/slates`);
	assert.deepEqual(context.requests[0].body, {
		kind: 'diagram',
		brief: 'Report → Reply',
		projectId: 'p1',
	});
	assertAuthenticated(context);
});

test('Slate › Create From Outline: draws a Mermaid mind map named after the title', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'slate',
				operation: 'createFromOutline',
				name: 'Plan',
				outline: '- A\n  - B',
				additionalFields: {},
			},
		],
		replies: [
			{ ok: true, mode: 'save', shareId: 's2', kind: 'mindmap', notes: 3, lines: 2, message: 'ok' },
		],
	});
	const [out] = await run(context);
	assert.equal(out[0].json.shareId, 's2');
	const [request] = context.requests;
	assert.equal(request.url, `${BASE}/slates/mermaid`);
	assert.deepEqual(request.body, {
		mermaid: 'mindmap\n  "Plan"\n    "A"\n      "B"',
		name: 'Plan',
	});
	assertAuthenticated(context);
});

test('Slate › Get Many: GET /slates with scope, name filter and limit; one item per slate', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'slate',
				operation: 'getAll',
				scope: 'project',
				projectId: 'p9',
				q: 'retro',
				limit: 10,
			},
		],
		replies: [
			{
				slates: [
					{ shareId: 'a', name: 'Retro 1' },
					{ shareId: 'b', name: 'Retro 2' },
				],
			},
		],
	});
	const [out] = await run(context);
	assert.deepEqual(
		out.map((row) => row.json.shareId),
		['a', 'b'],
	);
	assert.deepEqual(context.requests[0].qs, {
		scope: 'project',
		limit: 10,
		q: 'retro',
		projectId: 'p9',
	});
	assert.equal(context.requests[0].method, 'GET');
	assert.equal(context.requests[0].headers['Idempotency-Key'], undefined);
	assertAuthenticated(context);
});

test('Slate › Get Share Link: reads the slate; with link sharing on, turns on the link', async () => {
	const slate = {
		shareId: 's3',
		name: 'Board',
		url: 'https://slates.example.test/canvas/s3',
		access: {
			visibility: 'private',
			yourRole: 'EDIT',
			isOwner: true,
			canEdit: true,
			linkRole: null,
		},
		embed: null,
		revision: 5,
	};
	const plain = makeContext({
		params: [
			{
				resource: 'slate',
				operation: 'getShareLink',
				slate: rl('https://slates.example.test/canvas/s3', 'url'),
				turnOnLink: false,
			},
		],
		replies: [slate],
	});
	const [out] = await run(plain);
	assert.deepEqual(out[0].json, {
		shareId: 's3',
		name: 'Board',
		url: 'https://slates.example.test/canvas/s3',
		visibility: 'private',
		linkRole: null,
		yourRole: 'EDIT',
		embed: null,
	});
	assert.equal(plain.requests[0].url, `${BASE}/slates/s3`);

	const withLink = makeContext({
		params: [
			{
				resource: 'slate',
				operation: 'getShareLink',
				slate: rl('s3'),
				turnOnLink: true,
				linkRole: 'comment',
			},
		],
		replies: [
			slate,
			{
				shareId: 's3',
				inviteId: 'a'.repeat(32),
				role: 'comment',
				url: 'https://slates.example.test/i/abc',
			},
		],
	});
	const [linked] = await run(withLink);
	assert.equal(linked[0].json.url, 'https://slates.example.test/i/abc');
	assert.equal(linked[0].json.linkRole, 'comment');
	assert.equal(withLink.requests[1].url, `${BASE}/slates/s3/invite`);
	assert.deepEqual(withLink.requests[1].body, { role: 'comment' });
	assertAuthenticated(withLink);
});

test('Sticky Note › Create: reads the revision, then adds one sticky note per line', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'stickyNote',
				operation: 'create',
				slate: rl('s4', 'list'),
				notes: 'One\nTwo\n',
				options: { color: '#ffeeaa' },
			},
		],
		replies: [
			{ shareId: 's4', revision: 12 },
			{ ok: true, mode: 'save', shareId: 's4', revision: 13, message: 'Added' },
		],
	});
	const [out] = await run(context);
	assert.equal(out[0].json.revision, 13);
	const [read, write] = context.requests;
	assert.equal(read.method, 'GET');
	assert.equal(read.url, `${BASE}/slates/s4`);
	assert.equal(write.url, `${BASE}/slates/s4/operations`);
	assert.equal(write.body.expectedRevision, 12);
	assert.equal(write.body.plan.operations.length, 2);
	assert.deepEqual(
		write.body.plan.operations.map((op) => [op.kind, op.preset, op.text]),
		[
			['add_nodes', 'sticky', 'One'],
			['add_nodes', 'sticky', 'Two'],
		],
	);
	assertPlanFits(write.body.plan);
	assertAuthenticated(context);
});

test('Sticky Note › Create: more than 50 notes is refused before any request', async () => {
	const notes = Array.from({ length: 51 }, (_, i) => `n${i}`).join('\n');
	const context = makeContext({
		params: [{ resource: 'stickyNote', operation: 'create', slate: rl('s4'), notes, options: {} }],
	});
	await assert.rejects(run(context), /up to 50/);
	assert.equal(context.requests.length, 0);
});

test('Board › Add Row: adds a card to the lane with the board revision', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'board',
				operation: 'addRow',
				slate: rl('s5'),
				lane: 'Doing',
				label: 'Ship',
				boardFields: { boardId: 'Pipeline', amount: 500 },
			},
		],
		replies: [
			{
				shareId: 's5',
				revision: 30,
				boards: [
					{ id: 'main', title: 'Team', revision: 3 },
					{ id: 'b2', title: 'Pipeline', revision: 8 },
				],
			},
			{ ok: true, mode: 'save', shareId: 's5', revision: 31, report: { addedCards: ['c1'] } },
		],
	});
	const [out] = await run(context);
	assert.deepEqual(out[0].json.report, { addedCards: ['c1'] });
	const write = context.requests[1];
	assert.deepEqual(write.body.plan.operations, [
		{
			kind: 'workshop_edits',
			expectedRevision: 8,
			edits: [{ kind: 'add_card', lane: 'Doing', label: 'Ship', amount: 500 }],
			boardId: 'b2',
		},
	]);
	assert.equal(
		write.body.expectedRevision,
		undefined,
		'a board edit carries its revision in the plan',
	);
	assertPlanFits(write.body.plan);
	assertAuthenticated(context);
});

test('Board › Add Row: when the board changed since it was read, reads it again and retries once', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'board',
				operation: 'addRow',
				slate: rl('s6'),
				lane: 'To do',
				label: 'Call Ana',
				boardFields: {},
			},
		],
		replies: [
			{ shareId: 's6', boards: [{ id: 'main', title: 'Team', revision: 3 }] },
			httpError(409, 'slate_changed', 'Someone changed this board.'),
			{ shareId: 's6', boards: [{ id: 'main', title: 'Team', revision: 4 }] },
			{ ok: true, mode: 'save', shareId: 's6' },
		],
	});
	const [out] = await run(context);
	assert.equal(out[0].json.ok, true);
	assert.deepEqual(
		context.requests.map((r) => r.method),
		['GET', 'POST', 'GET', 'POST'],
	);
	assert.equal(context.requests[1].body.plan.operations[0].expectedRevision, 3);
	assert.equal(context.requests[3].body.plan.operations[0].expectedRevision, 4);
	assert.notEqual(
		context.requests[1].headers['Idempotency-Key'],
		context.requests[3].headers['Idempotency-Key'],
	);
});

test('Board › Add Row: a refusal other than slate_changed fails with Slatebox’s own words', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'board',
				operation: 'addRow',
				slate: rl('s6'),
				lane: 'Done',
				label: 'x',
				boardFields: {},
			},
		],
		replies: [
			{ shareId: 's6', boards: [{ id: 'main', title: 'Team', revision: 3 }] },
			httpError(409, 'edit_refused', 'Done holds 3 cards; it is full.'),
		],
	});
	await assert.rejects(run(context), (error) => {
		assert.equal(error.name, 'NodeApiError');
		assert.equal(error.message, 'Done holds 3 cards; it is full.');
		return true;
	});
	assert.equal(context.requests.length, 2);
});

test('Agent › Ask To Draw: starts the Slatebox agent on the slate', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'agent',
				operation: 'askToDraw',
				slate: rl('s7'),
				request: 'Draw our onboarding flow',
			},
		],
		replies: [{ ok: true, mode: 'save', task: { id: 't1', status: 'working' } }],
	});
	const [out] = await run(context);
	assert.equal(out[0].json.task.status, 'working');
	assert.equal(context.requests[0].url, `${BASE}/slates/s7/agent-tasks`);
	assert.deepEqual(context.requests[0].body, {
		text: 'Draw our onboarding flow',
		assignee: 'slatebox',
	});
	assertAuthenticated(context);
});

test('Presentation › Create: plans a presentation with the chosen style and brief', async () => {
	const context = makeContext({
		params: [
			{
				resource: 'presentation',
				operation: 'create',
				slate: rl('s8'),
				presentationOptions: { style: 'calm', brief: 'Lead with the numbers' },
			},
		],
		replies: [{ presentationId: 'pr1', version: 1, steps: [] }],
	});
	const [out] = await run(context);
	assert.equal(out[0].json.presentationId, 'pr1');
	assert.equal(context.requests[0].url, `${BASE}/slates/s8/presentation`);
	assert.deepEqual(context.requests[0].body, { style: 'calm', brief: 'Lead with the numbers' });
	assertAuthenticated(context);
});

test('continueOnFail: a failed item becomes an error row and the next item still runs', async () => {
	const context = makeContext({
		continueOnFail: true,
		params: [
			{ resource: 'agent', operation: 'askToDraw', slate: rl('gone'), request: 'x' },
			{ resource: 'agent', operation: 'askToDraw', slate: rl('s9'), request: 'y' },
		],
		replies: [httpError(404, 'not_found', 'No slate gone.'), { ok: true }],
	});
	const [out] = await run(context);
	assert.deepEqual(out, [
		{ json: { error: 'No slate gone.' }, pairedItem: { item: 0 } },
		{ json: { ok: true }, pairedItem: { item: 1 } },
	]);
});

test('Slate list search: the slate picker lists slates by name', async () => {
	const context = makeContext({
		replies: [
			{
				slates: [
					{ shareId: 'a', name: 'Alpha', url: 'u/a' },
					{ shareId: 'b', name: '', url: 'u/b' },
				],
			},
		],
	});
	const result = await new Slatebox().methods.listSearch.searchSlates.call(context, 'al');
	assert.deepEqual(result.results, [
		{ name: 'Alpha', value: 'a', url: 'u/a' },
		{ name: 'b', value: 'b', url: 'u/b' },
	]);
	assert.deepEqual(context.requests[0].qs, { limit: 50, q: 'al' });
});

const made = (shareId, created) => ({ shareId, created });

test('Trigger: the first poll remembers what exists; later polls return only new slates, oldest first', async () => {
	const trigger = new SlateboxTrigger();
	const staticData = {};
	const first = makeContext({
		params: [{ scope: 'mine' }],
		staticData,
		replies: [
			{ slates: [made('b', '2026-11-29T10:00:00.000Z'), made('a', '2026-11-28T10:00:00.000Z')] },
		],
	});
	assert.equal(await trigger.poll.call(first), null);
	// Newest made first: an edit never moves a slate up this list.
	assert.deepEqual(first.requests[0].qs, { scope: 'mine', sort: 'created', limit: 100 });

	const second = makeContext({
		params: [{ scope: 'mine' }],
		staticData,
		replies: [
			{
				slates: [
					made('d', '2026-11-29T10:02:00.000Z'),
					made('c', '2026-11-29T10:01:00.000Z'),
					made('b', '2026-11-29T10:00:00.000Z'),
					made('a', '2026-11-28T10:00:00.000Z'),
				],
			},
		],
	});
	const [rows] = await trigger.poll.call(second);
	assert.deepEqual(
		rows.map((row) => row.json.shareId),
		['c', 'd'],
	);

	const third = makeContext({
		params: [{ scope: 'mine' }],
		staticData,
		replies: [
			{ slates: [made('d', '2026-11-29T10:02:00.000Z'), made('c', '2026-11-29T10:01:00.000Z')] },
		],
	});
	assert.equal(await trigger.poll.call(third), null);
});

test('Trigger: a slate that only now shows up in the list, or has no creation time, is not new', async () => {
	const trigger = new SlateboxTrigger();
	const staticData = {};
	const first = makeContext({
		params: [{ scope: 'project', projectId: 'p1' }],
		staticData,
		replies: [{ slates: [made('b', '2026-11-29T10:00:00.000Z')] }],
	});
	assert.equal(await trigger.poll.call(first), null);
	assert.deepEqual(first.requests[0].qs, {
		scope: 'project',
		sort: 'created',
		limit: 100,
		projectId: 'p1',
	});

	const second = makeContext({
		params: [{ scope: 'project', projectId: 'p1' }],
		staticData,
		replies: [
			{
				slates: [
					made('new', '2026-11-29T10:05:00.000Z'),
					made('b', '2026-11-29T10:00:00.000Z'),
					// Made last year, moved into the project today: not a new slate.
					made('moved', '2025-06-01T10:00:00.000Z'),
					// Made before Slatebox kept creation times: never new.
					made('undated', null),
				],
			},
		],
	});
	const [rows] = await trigger.poll.call(second);
	assert.deepEqual(
		rows.map((row) => row.json.shareId),
		['new'],
	);
});

test('Trigger: testing the node returns the newest slate as a sample', async () => {
	const context = makeContext({
		mode: 'manual',
		params: [{ scope: 'team' }],
		replies: [
			{
				slates: [
					{ shareId: 'new', name: 'Newest', created: '2026-11-29T10:00:00.000Z' },
					made('old', '2026-11-01T10:00:00.000Z'),
				],
			},
		],
	});
	const [rows] = await new SlateboxTrigger().poll.call(context);
	assert.deepEqual(
		rows.map((row) => row.json.shareId),
		['new'],
	);
});

test('Trigger: memory stays bounded', () => {
	const seen = Array.from({ length: 500 }, (_, i) => `old${i}`);
	const since = Date.parse('2026-11-29T10:00:00.000Z');
	const { fresh, seen: next } = newSlates(
		[made('x', '2026-11-29T10:01:00.000Z')],
		{ seen, since },
		false,
	);
	assert.deepEqual(fresh, [made('x', '2026-11-29T10:01:00.000Z')]);
	assert.equal(next.length, 500);
	assert.equal(next[0], 'x');
});

test('Trigger: with no slates yet, it starts from now', () => {
	const now = Date.parse('2026-11-29T12:00:00.000Z');
	const start = newSlates([], undefined, false, now);
	assert.deepEqual(start, { fresh: [], seen: [], since: now });
	const later = newSlates(
		[made('x', '2026-11-29T12:01:00.000Z'), made('y', '2026-11-29T11:00:00.000Z')],
		start,
		false,
	);
	assert.deepEqual(
		later.fresh.map((slate) => slate.shareId),
		['x'],
	);
});

test('Credential: bearer token header and a test call to /me on the chosen server', () => {
	const credential = new SlateboxApi();
	assert.equal(credential.name, 'slateboxApi');
	assert.deepEqual(credential.authenticate, {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiToken}}' } },
	});
	assert.equal(credential.test.request.url, '/me');
	assert.match(credential.test.request.baseURL, /\$credentials\.baseUrl/);
	const token = credential.properties.find((p) => p.name === 'apiToken');
	assert.equal(token.typeOptions.password, true);
	assert.equal(
		credential.properties.find((p) => p.name === 'baseUrl').default,
		'https://app.slatebox.com',
	);
});

test('Package: no runtime dependencies, every listed file is built, nodes usable as tools', () => {
	const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
	assert.equal(pkg.dependencies, undefined);
	assert.ok(pkg.keywords.includes('n8n-community-node-package'));
	assert.equal(pkg.license, 'MIT');
	for (const file of [...pkg.n8n.credentials, ...pkg.n8n.nodes]) {
		assert.ok(existsSync(fileURLToPath(new URL(`../${file}`, import.meta.url))), file);
	}
	assert.equal(new Slatebox().description.usableAsTool, true);
	assert.deepEqual(new SlateboxTrigger().description.inputs, []);
});

// The Dependabot alerts on this folder's lock (zod, css-what, glob, minimatch, qs, stream-json, uuid)
// are all in the build tooling (@n8n/node-cli) or the n8n-workflow peer that npm installs here for
// types. None of it ships: the tarball is dist/ only, and dist loads nothing but its own files and
// n8n-workflow, which the user's n8n provides. README, "Dependency alerts".
test('Package: dist loads only its own files and n8n-workflow, so no tooling dependency ships', () => {
	const distDir = fileURLToPath(new URL('../dist', import.meta.url));
	const files = readdirSync(distDir, { recursive: true }).filter((f) => /\.js$/.test(f));
	assert.ok(files.length >= 4, 'the build wrote dist');
	const loaded = new Set();
	for (const file of files) {
		const src = readFileSync(join(distDir, file), 'utf8');
		for (const m of src.matchAll(
			/\brequire\(\s*["']([^"']+)["']\s*\)|\bimport\(\s*["']([^"']+)["']/g,
		)) {
			loaded.add(m[1] ?? m[2]);
		}
	}
	const outside = [...loaded].filter((spec) => !spec.startsWith('.') && spec !== 'n8n-workflow');
	assert.deepEqual(outside, [], 'dist must not load packages the published tarball does not carry');
	assert.ok(loaded.has('n8n-workflow'));
});
