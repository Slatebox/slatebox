// Checks the Make app's definitions without Make or a network:
//   1. the files: makecomapp.json names every file, every file it names exists and parses, and every
//      connection, webhook, RPC and group a component names exists;
//   2. Make's own editor schemas (vendored in editor-schemas/), with Ajv when it is installed;
//   3. each module, RPC, webhook and connection rendered with a model of IML (iml.mjs) against
//      recorded Slatebox answers: the requests must fit Slatebox's API description
//      (web/app/server/actions/generated/openapi.json) and the outputs must match the interfaces.
// Run from the repository root: node --test packages/make-slatebox/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { expressions, parses, render } from './iml.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'src');
const REPO = join(HERE, '..', '..', '..');
const ORIGIN = 'https://slates.example.test';
const CLOUD = 'https://app.slatebox.com';

const stripComments = (text) => text.replace(/^\s*\/\/.*$/gm, '');
const load = (rel) => JSON.parse(stripComments(readFileSync(join(SRC, rel), 'utf8')));
const app = load('makecomapp.json');
const base = load(app.generalCodeFiles.base);
const code = (type, id, kind) => {
	const rel = app.components[type][id]?.codeFiles?.[kind];
	return rel ? load(rel) : undefined;
};

function filesUnder(dir, found = []) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) filesUnder(path, found);
		else found.push(relative(SRC, path));
	}
	return found;
}

// ─── 1. files ────────────────────────────────────────────────────────────────────────────

test('makecomapp.json names every file, and every file it names exists and parses', () => {
	const named = new Set(Object.values(app.generalCodeFiles).filter(Boolean));
	for (const [type, components] of Object.entries(app.components)) {
		for (const [id, component] of Object.entries(components)) {
			assert.ok(component, `${type} ${id} is only reserved`);
			for (const [kind, rel] of Object.entries(component.codeFiles)) {
				if (rel === null) continue;
				assert.ok(existsSync(join(SRC, rel)), `${type} ${id} ${kind}: ${rel} is missing`);
				named.add(rel);
				if (rel.endsWith('.json') || rel.endsWith('.jsonc')) assert.doesNotThrow(() => load(rel), rel);
			}
		}
	}
	// Only the OAuth common data example is outside makecomapp.json (common data stays in Make).
	const extra = filesUnder(SRC).filter((rel) => !named.has(rel) && rel !== 'makecomapp.json');
	assert.deepEqual(extra, ['connections/slatebox-oauth/common.example.json']);
});

test('components name connections, webhooks, RPCs and groups that exist', () => {
	const { connection, webhook, module: modules, rpc } = app.components;
	for (const [type, components] of Object.entries({ webhook, module: modules, rpc })) {
		for (const [id, component] of Object.entries(components)) {
			assert.ok(connection[component.connection], `${type} ${id}: connection ${component.connection}`);
			if (component.altConnection) assert.ok(connection[component.altConnection], `${type} ${id}: altConnection`);
		}
	}
	for (const [id, component] of Object.entries(modules)) {
		if (component.moduleType === 'instant_trigger') assert.ok(webhook[component.webhook], `${id} needs its webhook`);
		else assert.equal(component.webhook, undefined, `${id} is not an instant trigger`);
		assert.ok(component.label && component.description, `${id} needs a label and a description`);
	}
	// Every rpc:// a parameter names exists, and an RPC that reads parameters.shareId (or, in its path, projectId) sits beside one.
	const all = [];
	for (const [id] of Object.entries(modules)) all.push([id, [...(code('module', id, 'staticParams') || []), ...(code('module', id, 'mappableParams') || [])]]);
	for (const [id] of Object.entries(webhook)) all.push([id, code('webhook', id, 'params')]);
	const flat = (params) => params.flatMap((p) => [p, ...flat((Array.isArray(p.options) ? p.options : []).flatMap((o) => o.nested || []))]);
	for (const [id, params] of all) {
		const names = flat(params).map((p) => p.name);
		for (const param of flat(params)) {
			if (typeof param.options !== 'string') continue;
			const rpcId = param.options.replace(/^rpc:\/\//, '');
			assert.ok(rpc[rpcId], `${id}.${param.name}: rpc ${rpcId}`);
			const rpcCode = code('rpc', rpcId, 'communication');
			if (JSON.stringify(rpcCode).includes('parameters.shareId')) assert.ok(names.includes('shareId'), `${id}.${param.name}: ${rpcId} needs a shareId field`);
			if (rpcCode.url.includes('parameters.projectId')) assert.ok(names.includes('projectId'), `${id}.${param.name}: ${rpcId} needs a projectId field`);
		}
	}
	const groups = load(app.generalCodeFiles.groups);
	const grouped = groups.flatMap((group) => group.modules);
	assert.deepEqual([...grouped].sort(), Object.keys(modules).sort(), 'each module is in exactly one group');
	assert.equal(new Set(grouped).size, grouped.length);
	// Make's review asks for a universal module, and limits on searches and triggers.
	assert.ok(Object.values(modules).some((m) => m.moduleType === 'universal'));
	for (const [id, component] of Object.entries(modules)) {
		if (!['search', 'trigger'].includes(component.moduleType)) continue;
		const params = [...code('module', id, 'staticParams'), ...code('module', id, 'mappableParams')];
		assert.ok(params.some((p) => p.name === 'limit'), `${id} needs a limit`);
		assert.equal(code('module', id, 'communication').response.limit, '{{parameters.limit}}', `${id} applies its limit`);
	}
});

test('every IML expression parses, and no secret is in the files', () => {
	let count = 0;
	for (const rel of filesUnder(SRC).filter((r) => r.endsWith('.jsonc') || r.endsWith('.json'))) {
		for (const expression of expressions(load(rel))) {
			assert.doesNotThrow(() => parses(expression), `${rel}: {{${expression}}}`);
			count += 1;
		}
		const text = readFileSync(join(SRC, rel), 'utf8');
		assert.doesNotMatch(text, /sb[otrs]_[A-Za-z0-9_-]{16,}/, `${rel} holds a token`);
	}
	assert.ok(count > 100, `only ${count} expressions found`);
});

test('copy: agent, not AI; US spelling', () => {
	for (const rel of [...filesUnder(SRC), '../README.md']) {
		if (!/\.(jsonc?|md)$/.test(rel)) continue;
		const text = readFileSync(join(SRC, rel), 'utf8');
		// "AI control" is the name of an existing Admin page; new copy says agent.
		assert.doesNotMatch(text.replace(/AI control/g, ''), /\bAI\b/, `${rel} says AI`);
		assert.doesNotMatch(text, /\b(colour|organis|behaviour|licence)/i, `${rel} uses UK spelling`);
	}
});

// ─── 2. Make's editor schemas ─────────────────────────────────────────────────────────────

function loadAjv() {
	for (const from of [import.meta.url, pathToFileURL(join(REPO, 'noop.js')).href, pathToFileURL(join(process.cwd(), 'noop.js')).href]) {
		try {
			return createRequire(from)('ajv');
		} catch {
			// try the next place
		}
	}
	return null;
}

// The VS Code extension's jsonValidation: file name → schema.
const EDITOR_SCHEMAS = [
	[/\.(params|mappable-params|interface|static-params)\.iml\.jsonc?$/, 'parameters.json'],
	[/\.oauth-communication\.iml\.jsonc?$/, 'api-oauth.json'],
	[/\.(communication|attach|detach)\.iml\.jsonc?$/, 'api.json'],
	[/\.samples\.iml\.jsonc?$/, 'samples.json'],
	[/\.scope-list\.iml\.jsonc?$/, 'scopes.json'],
	[/\.(default-scope|required-scope)\.iml\.jsonc?$/, 'scope.json'],
	[/\.epoch\.iml\.jsonc?$/, 'epoch.json'],
	[/(^|\/)base\.iml\.jsonc?$/, 'base.json'],
	[/(^|\/)groups\.json$/, 'groups.json'],
	[/(^|\/)makecomapp\.json$/, 'makecomapp.schema.json'],
];

test('every file passes Make’s editor schemas', (t) => {
	const AjvModule = loadAjv();
	if (!AjvModule) {
		t.skip('Ajv is not installed here (npm install at the repository root provides it)');
		return;
	}
	const Ajv = AjvModule.default ?? AjvModule;
	// strict: false and unicodeRegExp: false, as Make's own validate.mjs: the schemas need them.
	const ajv = new Ajv({ allErrors: true, strict: false, unicodeRegExp: false });
	const dir = join(HERE, 'editor-schemas');
	for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) ajv.addSchema(JSON.parse(readFileSync(join(dir, name), 'utf8')), name);
	const warnings = [];
	let validated = 0;
	const receivers = new Set(Object.values(app.components.webhook).map((w) => w.codeFiles.communication));
	for (const rel of filesUnder(SRC)) {
		// A webhook's receiver communication is not a request; Make's editor has no schema for it.
		if (receivers.has(rel)) continue;
		const match = EDITOR_SCHEMAS.find(([pattern]) => pattern.test(rel));
		if (!match) continue;
		const validate = ajv.getSchema(match[1]);
		validated += 1;
		if (!validate(load(rel))) warnings.push(`${rel} (${match[1]}): ${ajv.errorsText(validate.errors)}`);
	}
	assert.deepEqual(warnings, []);
	assert.ok(validated >= 80, `validated ${validated} files`);
	t.diagnostic(`${validated} files validated against Make's editor schemas`);
});

// ─── 3. requests against Slatebox's API ──────────────────────────────────────────────────

const openapiPath = join(REPO, 'web/app/server/actions/generated/openapi.json');
const openapi = JSON.parse(readFileSync(openapiPath, 'utf8'));

// What feat/zapier-api adds to /api/v1 (the contract this app is built against), until it is on
// main: slates.list takes sort (and lists created), slates.importMermaid takes outline instead of
// mermaid. Added only where the API description does not have them yet.
const pending = [];
{
	const list = openapi.paths['/slates'].get;
	if (!list.parameters.some((p) => p.name === 'sort')) {
		list.parameters.push({ in: 'query', name: 'sort', required: false, schema: { type: 'string', enum: ['updated', 'created'], default: 'updated' } });
		pending.push('GET /slates sort');
	}
	const mermaid = openapi.paths['/slates/mermaid'].post.requestBody.content['application/json'].schema;
	if (!mermaid.properties.outline) {
		mermaid.properties.outline = { type: 'string', minLength: 1, maxLength: 100000 };
		mermaid.required = (mermaid.required || []).filter((field) => field !== 'mermaid');
		pending.push('POST /slates/mermaid outline');
	}
}
// The recipe webhook actions are Slatebox Enterprise (enterprise/server/recipes/actions.mjs) and are
// not in the MIT API description: their inputs, as defined there.
const ID = { type: 'string', minLength: 1, maxLength: 64 };
openapi.paths['/recipes/hooks'] ??= {
	post: {
		'x-action': 'recipes.hooks.add',
		parameters: [{ in: 'header', name: 'Idempotency-Key', schema: { type: 'string' } }],
		requestBody: {
			content: {
				'application/json': {
					schema: {
						type: 'object',
						additionalProperties: false,
						required: ['direction'],
						properties: {
							instanceId: ID,
							projectId: ID,
							direction: { type: 'string', enum: ['outbound', 'inbound', 'intercept'] },
							url: { type: 'string', maxLength: 2000 },
							events: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 80 } },
							point: { type: 'string', enum: ['graph.ready', 'output.ready', 'writeback.proposed'] },
							failMode: { type: 'string', enum: ['open', 'closed'] },
						},
					},
				},
			},
		},
	},
};
openapi.paths['/projects/{projectId}/recipes'] ??= {
	get: { 'x-action': 'recipes.list', parameters: [{ in: 'path', name: 'projectId', required: true, schema: ID }] },
};
openapi.paths['/recipes/hooks/{hookId}'] ??= {
	delete: { 'x-action': 'recipes.hooks.remove', parameters: [{ in: 'path', name: 'hookId', required: true, schema: ID }, { in: 'header', name: 'Idempotency-Key', schema: { type: 'string' } }] },
};

const resolveRef = (schema) => (schema?.$ref ? resolveRef(openapi.components.schemas[schema.$ref.split('/').pop()]) : schema);

/** The JSON Schema subset the API description uses; returns the problems found. */
function check(schemaIn, value, at = '') {
	const schema = resolveRef(schemaIn);
	if (!schema || schema === true) return [];
	const problems = [];
	if (schema.oneOf || schema.anyOf) {
		const variants = (schema.oneOf || schema.anyOf).map((variant) => check(variant, value, at));
		if (!variants.some((p) => !p.length)) problems.push(`${at || '/'} fits none of its ${variants.length} forms: ${variants.map((p) => p[0]).join(' | ')}`);
	}
	for (const part of schema.allOf || []) problems.push(...check(part, value, at));
	if ('const' in schema && value !== schema.const) problems.push(`${at} is ${JSON.stringify(value)}, not ${JSON.stringify(schema.const)}`);
	if (schema.enum && !schema.enum.includes(value)) problems.push(`${at} ${JSON.stringify(value)} is not one of ${schema.enum.join(', ')}`);
	if (schema.type) {
		const types = [].concat(schema.type);
		const typeOf = Array.isArray(value) ? 'array' : value === null ? 'null' : Number.isInteger(value) ? 'integer' : typeof value;
		const fits = types.some((type) => type === typeOf || (type === 'number' && typeOf === 'integer'));
		if (!fits) return [...problems, `${at} is ${typeOf}, not ${types.join('|')}`];
	}
	if (typeof value === 'string') {
		if (schema.minLength !== undefined && value.length < schema.minLength) problems.push(`${at} is shorter than ${schema.minLength}`);
		if (schema.maxLength !== undefined && value.length > schema.maxLength) problems.push(`${at} is longer than ${schema.maxLength}`);
		if (schema.pattern && !new RegExp(schema.pattern).test(value)) problems.push(`${at} does not match ${schema.pattern}`);
	}
	if (typeof value === 'number') {
		if (schema.minimum !== undefined && value < schema.minimum) problems.push(`${at} is below ${schema.minimum}`);
		if (schema.maximum !== undefined && value > schema.maximum) problems.push(`${at} is above ${schema.maximum}`);
	}
	if (Array.isArray(value)) {
		if (schema.minItems !== undefined && value.length < schema.minItems) problems.push(`${at} has fewer than ${schema.minItems} items`);
		if (schema.maxItems !== undefined && value.length > schema.maxItems) problems.push(`${at} has more than ${schema.maxItems} items`);
		if (schema.items) value.forEach((item, index) => problems.push(...check(schema.items, item, `${at}/${index}`)));
	}
	if (value && typeof value === 'object' && !Array.isArray(value)) {
		for (const field of schema.required || []) if (!(field in value)) problems.push(`${at}/${field} is required`);
		for (const [field, item] of Object.entries(value)) {
			if (schema.properties?.[field]) problems.push(...check(schema.properties[field], item, `${at}/${field}`));
			else if (schema.additionalProperties === false) problems.push(`${at}/${field} is not allowed`);
			else if (typeof schema.additionalProperties === 'object') problems.push(...check(schema.additionalProperties, item, `${at}/${field}`));
		}
	}
	return problems;
}

function operationFor(method, path) {
	for (const [key, operations] of Object.entries(openapi.paths)) {
		const names = [...key.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
		const match = path.match(new RegExp(`^${key.replace(/\{[^}]+\}/g, '([^/]+)')}$`));
		if (match && operations[method.toLowerCase()]) return { key, operation: operations[method.toLowerCase()], pathParams: Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(match[i + 1])])) };
	}
	return null;
}

/** A rendered request must be one Slatebox's API describes, with fields it accepts. */
function assertFitsApi(request) {
	const url = new URL(request.url);
	assert.equal(url.origin, ORIGIN, `${request.url} leaves the connection's server`);
	assert.ok(url.pathname.startsWith('/api/v1/'), request.url);
	const found = operationFor(request.method, url.pathname.slice('/api/v1'.length));
	assert.ok(found, `${request.method} ${url.pathname} is not in Slatebox's API`);
	const { operation, pathParams, key } = found;
	const declared = operation.parameters || [];
	for (const [name, value] of Object.entries(pathParams)) {
		const parameter = declared.find((p) => p.in === 'path' && p.name === name);
		assert.ok(parameter, `${key}: path ${name}`);
		assert.deepEqual(check(parameter.schema, value, name), [], `${key}: path ${name}`);
	}
	for (const [name, value] of Object.entries(request.qs || {})) {
		const parameter = declared.find((p) => p.in === 'query' && p.name === name);
		assert.ok(parameter, `${request.method} ${key}: query ${name} is not accepted`);
		assert.deepEqual(check(parameter.schema, value, name), [], `${key}: query ${name}`);
	}
	if (request.method !== 'GET') {
		const accepts = declared.some((p) => p.in === 'header' && p.name === 'Idempotency-Key');
		if (accepts) assert.match(request.headers['idempotency-key'] || '', /^[!-~]{1,128}$/, `${key}: Idempotency-Key`);
	}
	const schema = operation.requestBody?.content?.['application/json']?.schema;
	if (request.body !== undefined) {
		assert.ok(schema, `${key} takes no body`);
		assert.deepEqual(check(schema, request.body), [], `${request.method} ${key} body ${JSON.stringify(request.body)}`);
	} else if (operation.requestBody?.required) assert.fail(`${key} needs a body`);
	return found;
}

let uuidCount = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++uuidCount).padStart(12, '0')}`;
const NOW = '2026-11-29T12:00:00.000Z';
const CONNECTIONS = {
	token: { apiToken: 'test-token-value', baseUrl: ORIGIN },
	oauth: { accessToken: 'test-access-value', refreshToken: 'test-refresh-value', baseUrl: undefined },
};

/**
 * Runs a module's (or RPC's) communication: renders each request with Base, answers it with the
 * next reply, and returns the requests sent and the output, as Make would show it.
 */
function perform(communication, { parameters = {}, replies = [], connection = CONNECTIONS.token, extra = {} }) {
	const requests = [];
	const scope = { parameters, connection, temp: {}, now: NOW, uuid, common: {}, ...extra };
	let output;
	const queue = [...replies];
	for (const spec of [].concat(communication)) {
		if (spec.condition !== undefined && !render(spec.condition, scope)) continue;
		const { response = {}, ...requestSpec } = spec;
		if (requestSpec.temp) Object.assign(scope.temp, render(requestSpec.temp, scope));
		const relativeUrl = render(requestSpec.url, scope);
		const baseUrl = render(base.baseUrl, scope);
		const headers = Object.fromEntries(Object.entries({ ...render(base.headers, scope), ...render(requestSpec.headers || {}, scope) }).map(([k, v]) => [k.toLowerCase(), v]));
		const request = {
			url: /^https?:/.test(relativeUrl) ? relativeUrl : baseUrl + relativeUrl,
			method: render(requestSpec.method || 'GET', scope),
			headers,
			qs: render(requestSpec.qs, scope),
			body: render(requestSpec.body, scope),
		};
		requests.push(request);
		const reply = queue.shift() ?? { body: {} };
		const answered = { ...scope, body: reply.body, statusCode: reply.status ?? 200, headers: reply.headers ?? {} };
		if (response.temp) Object.assign(scope.temp, render(response.temp, answered));
		if (response.iterate) {
			// iterate: an IML string, or { container, condition } (Make keeps the items whose condition is truthy).
			const spec = typeof response.iterate === 'object' ? response.iterate : { container: response.iterate };
			const items = (render(spec.container, answered) || []).filter((item) => spec.condition === undefined || Boolean(render(spec.condition, { ...answered, item })));
			const limit = response.limit !== undefined ? render(response.limit, answered) : Infinity;
			output = items.slice(0, limit).map((item) => (response.output ? render(response.output, { ...answered, item }) : item));
			if (response.trigger) output.trigger = items.map((item) => render(response.trigger, { ...answered, item }));
		} else if (response.output !== undefined) output = render(response.output, answered);
	}
	assert.equal(queue.length, 0, 'every recorded reply was asked for');
	return { requests, output };
}

const moduleCommunication = (id) => code('module', id, 'communication');
const interfaceNames = (id) => code('module', id, 'interface').map((field) => field.name);

/** Output keys must be fields of the interface (Make shows only those to the next module). */
function assertOutputFitsInterface(id, output) {
	const names = interfaceNames(id);
	for (const item of [].concat(output)) for (const field of Object.keys(item || {})) assert.ok(names.includes(field), `${id}: output ${field} is not in the interface`);
	const sample = code('module', id, 'samples');
	for (const field of Object.keys(sample)) assert.ok(names.includes(field), `${id}: sample ${field} is not in the interface`);
}

// Which Slatebox action each request calls: an automation service's sign-in (OAuth) may call
// only AUTOMATION_ACTIONS (web/app/server/oauth/integrations.mjs on feat/zapier-api).
const ACTION_OF = {
	'GET /me': 'account.get',
	'GET /slates': 'slates.list',
	'GET /slates/{shareId}': 'slates.get',
	'POST /slates/mermaid': 'slates.importMermaid',
	'POST /slates/{shareId}/operations': 'slates.applyOperations',
	'GET /slates/{shareId}/comments': 'comments.list',
	'POST /slates/{shareId}/comments': 'comments.add',
	'GET /slates/{shareId}/agent-tasks': 'agentTasks.list',
	'POST /slates/{shareId}/agent-tasks': 'agentTasks.create',
	'POST /slates/{shareId}/presentation': 'presentations.createForSlate',
	'GET /projects': 'projects.list',
	'GET /projects/{projectId}/recipes': 'recipes.list',
	'POST /recipes/hooks': 'recipes.hooks.add',
	'DELETE /recipes/hooks/{hookId}': 'recipes.hooks.remove',
};
const CONTRACT_ACTIONS = ['account.get', 'slates.list', 'slates.get', 'slates.importMermaid', 'slates.applyOperations', 'comments.list', 'comments.add', 'agentTasks.list', 'agentTasks.create', 'presentations.create', 'presentations.createForSlate', 'projects.list', 'recipes.mine', 'recipes.list', 'recipes.runs', 'recipes.hooks.add', 'recipes.hooks.remove'];
const CONTRACT_SCOPES = ['slates:read', 'slates:write', 'projects:read', 'recipes:read', 'recipes:write'];
const integrationsPath = join(REPO, 'web/app/server/oauth/integrations.mjs');
// Read from the source, not imported: the module pulls in the server's token code.
const integrationsSource = existsSync(integrationsPath) ? readFileSync(integrationsPath, 'utf8') : null;
const listIn = (name) => {
	const found = integrationsSource?.match(new RegExp(`export const ${name} = Object\\.freeze\\(\\[([\\s\\S]*?)\\]\\)`));
	return found ? [...found[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : null;
};
const integrations = integrationsSource && { AUTOMATION_ACTIONS: listIn('AUTOMATION_ACTIONS'), AUTOMATION_SCOPES: listIn('AUTOMATION_SCOPES'), hasMake: /\bmake: policy\(/.test(integrationsSource) };
if (integrations) assert.ok(integrations.AUTOMATION_ACTIONS?.length && integrations.AUTOMATION_SCOPES?.length, 'AUTOMATION_ACTIONS and AUTOMATION_SCOPES are read from integrations.mjs');
const AUTOMATION_ACTIONS = integrations?.AUTOMATION_ACTIONS ?? CONTRACT_ACTIONS;
const AUTOMATION_SCOPES = integrations?.AUTOMATION_SCOPES ?? CONTRACT_SCOPES;
const called = new Set();

function sent(requests) {
	for (const request of requests) {
		const { key } = assertFitsApi(request);
		const action = ACTION_OF[`${request.method} ${key}`];
		assert.ok(action, `${request.method} ${key}: which action is it?`);
		assert.ok(AUTOMATION_ACTIONS.includes(action), `${action} is not one an automation service may call`);
		called.add(action);
	}
	return requests;
}

const slate = (extra = {}) => ({
	shareId: 's1',
	revision: 7,
	name: 'Launch plan',
	description: '',
	url: `${ORIGIN}/canvas/s1`,
	nodeCount: 2,
	access: { visibility: 'private', yourRole: 'EDIT', isOwner: true, canEdit: true, linkRole: null },
	nodes: [{ id: 'n1', text: 'Kickoff' }, { id: 'n2', text: '' }],
	boards: [
		{ id: 'main', title: 'Team board', kind: 'lanes', revision: 4 },
		{ id: 'b2', title: 'Pipeline', kind: 'pipeline', revision: 9 },
	],
	...extra,
});
const listed = { slates: [
	{ shareId: 's2', name: 'Newer', visibility: 'private', owner: 'you', created: '2026-11-29T10:00:00.000Z', updated: '2026-11-29T11:00:00.000Z', url: `${ORIGIN}/canvas/s2` },
	{ shareId: 's1', name: 'Older', visibility: 'public', owner: 'team', projectId: 'p1', created: null, updated: '2026-11-20T10:00:00.000Z', url: `${ORIGIN}/canvas/s1` },
] };

test('Create a Slate from an Outline: POST /slates/mermaid with the outline', () => {
	const drawn = { ok: true, shareId: 's9', url: `${ORIGIN}/canvas/s9`, revision: 1, kind: 'mindmap', notes: 3, lines: 2, frames: 0, created: ['a', 'b', 'c'], warnings: [], message: 'Drew the outline as a mind map: 3 notes, 2 lines.' };
	const { requests, output } = perform(moduleCommunication('createSlateFromOutline'), {
		parameters: { name: 'Q1', outline: '- Goals\n  - Grow\n- Risks', projectId: 'p1' },
		replies: [{ status: 201, body: drawn }],
	});
	sent(requests);
	assert.equal(requests[0].url, `${ORIGIN}/api/v1/slates/mermaid`);
	assert.deepEqual(requests[0].body, { outline: '- Goals\n  - Grow\n- Risks', name: 'Q1', projectId: 'p1' });
	assert.equal(requests[0].headers.authorization, 'Bearer test-token-value');
	assert.deepEqual(output, drawn);
	assertOutputFitsInterface('createSlateFromOutline', output);
	// Empty fields are not sent.
	const bare = perform(moduleCommunication('createSlateFromOutline'), { parameters: { outline: 'One idea' }, replies: [{ body: drawn }] });
	assert.deepEqual(sent(bare.requests)[0].body, { outline: 'One idea' });
});

test('Draw a Mermaid Diagram: a new slate, or beside a slate', () => {
	const mermaid = 'flowchart LR\n  A --> B';
	const fresh = perform(moduleCommunication('drawMermaid'), { parameters: { mermaid, name: 'Flow' }, replies: [{ body: { ok: true } }] });
	assert.deepEqual(sent(fresh.requests)[0].body, { mermaid, name: 'Flow' });
	const beside = perform(moduleCommunication('drawMermaid'), { parameters: { mermaid, shareId: 's1' }, replies: [{ body: { ok: true } }] });
	assert.deepEqual(sent(beside.requests)[0].body, { mermaid, shareId: 's1' });
});

test('Add a Sticky Note: reads the revision, then adds one sticky note', () => {
	const saved = { ok: true, shareId: 's1', revision: 8, message: 'Add a sticky note.' };
	const { requests, output } = perform(moduleCommunication('addStickyNote'), {
		parameters: { shareId: 's1', text: 'Call Dana', color: '#ffd966', nextTo: 'n1' },
		replies: [{ body: slate() }, { body: saved }],
	});
	sent(requests);
	assert.equal(requests[0].method, 'GET');
	assert.deepEqual(requests[0].qs, { fields: 'text', limit: 1 });
	assert.equal(requests[1].url, `${ORIGIN}/api/v1/slates/s1/operations`);
	assert.deepEqual(requests[1].body, {
		userMessage: 'Add a sticky note.',
		expectedRevision: 7,
		plan: {
			message: 'Add a sticky note.',
			operations: [{ kind: 'add_nodes', count: 1, preset: 'sticky', text: 'Call Dana', style: { backgroundColor: '#ffd966' }, placement: { relativeTo: 'n1', direction: 'right', gap: 24 } }],
		},
	});
	assert.deepEqual(output, saved);
	assertOutputFitsInterface('addStickyNote', output);
	// Without a color or a note to start beside: the engine's defaults (the sticky color, beside the
	// rightmost note); the plan still fits the API.
	const plain = perform(moduleCommunication('addStickyNote'), { parameters: { shareId: 's1', text: 'Plain' }, replies: [{ body: slate() }, { body: saved }] });
	assert.deepEqual(sent(plain.requests)[1].body.plan.operations[0], { kind: 'add_nodes', count: 1, preset: 'sticky', text: 'Plain', style: {}, placement: { direction: 'right', gap: 24 } });
});

test('Add a Card to a Board: sends the chosen board’s own revision', () => {
	const { requests } = perform(moduleCommunication('addBoardCard'), {
		parameters: { shareId: 's1', boardId: 'b2', lane: 'Won', label: 'Acme', amount: 1200 },
		replies: [{ body: slate() }, { body: { ok: true, shareId: 's1', revision: 8 } }],
	});
	sent(requests);
	assert.deepEqual(requests[1].body, {
		userMessage: 'Add "Acme" to Won.',
		plan: {
			message: 'Add "Acme" to Won.',
			operations: [{ kind: 'workshop_edits', boardId: 'b2', expectedRevision: 9, edits: [{ kind: 'add_card', lane: 'Won', label: 'Acme', amount: 1200 }] }],
		},
	});
	assert.equal(requests[1].body.expectedRevision, undefined, 'a workshop plan carries its revision in the plan only');
	const noAmount = perform(moduleCommunication('addBoardCard'), { parameters: { shareId: 's1', boardId: 'main', lane: 'To do', label: 'Write it up' }, replies: [{ body: slate() }, { body: { ok: true } }] });
	assert.deepEqual(sent(noAmount.requests)[1].body.plan.operations[0], { kind: 'workshop_edits', boardId: 'main', expectedRevision: 4, edits: [{ kind: 'add_card', lane: 'To do', label: 'Write it up' }] });
});

test('Add a Comment, Ask the Slatebox Agent, Create a Presentation', () => {
	const comment = perform(moduleCommunication('addComment'), { parameters: { shareId: 's1', noteId: 'n1', text: '@Slatebox tidy this up' }, replies: [{ body: { commentId: 'c1', noteId: 'n1', author: 'A', text: 'x', resolved: false, agentTask: 't1' } }] });
	assert.deepEqual(sent(comment.requests)[0].body, { noteId: 'n1', text: '@Slatebox tidy this up' });
	assertOutputFitsInterface('addComment', comment.output);

	const task = { id: 't1', shareId: 's1', status: 'submitted', text: 'Group these', assignee: 'slatebox', askedBy: 'A', claimedBy: null, yours: false, log: [] };
	const asked = perform(moduleCommunication('askAgent'), { parameters: { shareId: 's1', text: 'Group these', nodeId: 'n2' }, replies: [{ body: { ok: true, mode: 'save', task } }] });
	assert.deepEqual(sent(asked.requests)[0].body, { text: 'Group these', assignee: 'slatebox', nodeId: 'n2' });
	assert.deepEqual(asked.output, task);

	const deck = perform(moduleCommunication('createPresentation'), { parameters: { shareId: 's1', style: 'editorial' }, replies: [{ body: { presentationId: 'p1', version: 1, name: 'x', published: false, style: 'editorial', steps: [] } }] });
	assert.deepEqual(sent(deck.requests)[0].body, { style: 'editorial' });
	assertOutputFitsInterface('createPresentation', deck.output);
	const picked = perform(moduleCommunication('createPresentation'), { parameters: { shareId: 's1' }, replies: [{ body: {} }] });
	assert.deepEqual(sent(picked.requests)[0].body, {});
	const styles = code('module', 'createPresentation', 'mappableParams').find((p) => p.name === 'style').options.map((o) => o.value);
	assert.deepEqual(styles, openapi.paths['/slates/{shareId}/presentation'].post.requestBody.content['application/json'].schema.properties.style.enum);
});

test('Get a Slate: its name, address, access and boards', () => {
	const { requests, output } = perform(moduleCommunication('getSlate'), { parameters: { shareId: 'a b' }, replies: [{ body: slate() }] });
	assert.equal(requests[0].url, `${ORIGIN}/api/v1/slates/a%20b`, 'the slate ID is encoded');
	sent(perform(moduleCommunication('getSlate'), { parameters: { shareId: 's1' }, replies: [{ body: slate() }] }).requests);
	assert.equal(output.revision, 7);
	assert.equal(output.boards.length, 2);
	assertOutputFitsInterface('getSlate', output);
});

test('Search Slates, List Comments, List Agent Tasks: one bundle per item, up to the limit', () => {
	const found = perform(moduleCommunication('searchSlates'), { parameters: { scope: 'project', projectId: 'p1', q: 'plan', sort: 'created', limit: 1 }, replies: [{ body: listed }] });
	sent(found.requests);
	assert.deepEqual(found.requests[0].qs, { scope: 'project', projectId: 'p1', q: 'plan', sort: 'created', limit: 1 });
	assert.equal(found.output.length, 1);
	assert.equal(found.output[0].shareId, 's2');
	assertOutputFitsInterface('searchSlates', found.output);

	const comments = perform(moduleCommunication('listComments'), { parameters: { shareId: 's1', unresolved: true, limit: 50 }, replies: [{ body: { comments: [{ commentId: 'c1', noteId: 'n1', author: 'A', yours: false, text: 'hi', resolved: false, created: '2026-11-29T10:00:00Z' }] } }] });
	sent(comments.requests);
	assert.equal(comments.output[0].created, '2026-11-29T10:00:00.000Z');
	assertOutputFitsInterface('listComments', comments.output);

	const tasks = perform(moduleCommunication('listAgentTasks'), { parameters: { shareId: 's1', all: false, limit: 5 }, replies: [{ body: { shareId: 's1', tasks: [{ id: 't1', shareId: 's1', status: 'completed', text: 'x', assignee: 'slatebox', askedBy: 'A', claimedBy: null, yours: false, log: [] }] } }] });
	sent(tasks.requests);
	assertOutputFitsInterface('listAgentTasks', tasks.output);
});

test('Watch New Slates: the newest made first, by creation time', () => {
	const params = Object.fromEntries(code('module', 'watchNewSlates', 'staticParams').filter((p) => 'default' in p).map((p) => [p.name, p.default]));
	const { requests, output } = perform(moduleCommunication('watchNewSlates'), { parameters: { ...params, scope: 'mine' }, replies: [{ body: listed }] });
	sent(requests);
	assert.deepEqual(requests[0].qs, { scope: 'mine', sort: 'created', limit: 100 });
	// A slate whose creation time Slatebox does not know (made long ago) is never a new slate,
	// even when it was edited a moment ago: it is not dated by its last edit.
	assert.deepEqual(output.trigger, [{ id: 's2', date: '2026-11-29T10:00:00.000Z', type: 'date', order: 'desc' }]);
	assert.deepEqual(output.map((row) => row.shareId), ['s2']);
	const edited = { slates: [{ ...listed.slates[1], updated: '2026-11-29T11:59:00.000Z' }] };
	assert.equal(perform(moduleCommunication('watchNewSlates'), { parameters: { ...params, scope: 'mine' }, replies: [{ body: edited }] }).output.length, 0);
	assertOutputFitsInterface('watchNewSlates', output);
	const epoch = code('module', 'watchNewSlates', 'epoch');
	assert.equal(epoch.response.iterate.condition, '{{item.created}}', 'the epoch offers only dated slates');
	assert.deepEqual(render(epoch.response.output, { item: listed.slates[0] }), { label: 'Newer', date: '2026-11-29T10:00:00.000Z' });
});

test('Recipe events: attach adds a webhook on one recipe for Make’s URL, detach removes it', () => {
	const id = 'recipeEvents';
	const hookUrl = 'https://hook.us1.make.com/abc123';
	const attach = code('webhook', id, 'attach');
	const added = perform(attach, {
		parameters: { projectId: 'p1', instanceId: 'ri1', events: ['run.finished', 'approval.needed'] },
		extra: { webhook: { id: 77, url: hookUrl } },
		replies: [{ status: 201, body: { hook: { hookId: 'rh_1', direction: 'outbound', state: 'active' }, secret: 'not-kept' } }],
	});
	sent(added.requests);
	// One recipe, never a whole project: the only webhook an app that signs in may add
	// (enterprise/server/recipes/service.mjs hooksAdd refuses a project-wide one with not_for_this_app).
	assert.deepEqual(added.requests[0].body, { direction: 'outbound', instanceId: 'ri1', url: hookUrl, events: ['run.finished', 'approval.needed'] });
	assert.deepEqual(render(attach.response.data, { body: { hook: { hookId: 'rh_1' } } }), { externalHookId: 'rh_1' });
	assert.ok(attach.log.sanitize.includes('response.body.secret'), 'the hook secret never reaches Make’s logs');
	const all = perform(attach, { parameters: { projectId: 'p1', instanceId: 'ri1' }, extra: { webhook: { url: hookUrl } }, replies: [{ body: { hook: { hookId: 'rh_2' } } }] });
	assert.deepEqual(sent(all.requests)[0].body, { direction: 'outbound', instanceId: 'ri1', url: hookUrl });
	const picked = code('webhook', id, 'params');
	assert.equal(picked.find((p) => p.name === 'instanceId')?.required, true, 'a recipe is required');
	assert.equal(picked.find((p) => p.name === 'instanceId')?.options, 'rpc://listRecipes');
	// The event names offered are the ones a recipe sends (enterprise/common/recipes/events.mjs).
	const offered = code('webhook', id, 'params').find((p) => p.name === 'events').options.map((o) => o.value);
	const eventsPath = join(REPO, 'enterprise/common/recipes/events.mjs');
	if (existsSync(eventsPath)) {
		const source = readFileSync(eventsPath, 'utf8');
		for (const name of offered) assert.match(source, new RegExp(`'${name.replace('.', '\\.')}'`), name);
	}

	const detach = code('webhook', id, 'detach');
	const removed = perform(detach, { extra: { webhook: { externalHookId: 'rh_1' } }, replies: [{ body: { removed: true } }] });
	sent(removed.requests);
	assert.equal(removed.requests[0].method, 'DELETE');
	assert.equal(removed.requests[0].url, `${ORIGIN}/api/v1/recipes/hooks/rh_1`);
	// A hook already gone (removed in Slatebox) still detaches.
	assert.equal(render(detach.response.valid, { statusCode: 404 }), true);

	// The receiver: one bundle per delivery, with the delivery ID to drop repeats.
	const envelope = { id: 'ev1', type: 'run.finished', at: '2026-11-29T10:00:00Z', project: { id: 'p1' }, instance: { id: 'ri1', recipeId: 'x', name: 'X' }, run: { id: 'r1', trigger: { kind: 'cron' } }, data: { state: 'done' } };
	const bundle = render(code('webhook', id, 'communication').output, { body: envelope, headers: { 'slatebox-delivery': 'dl_1' } });
	assert.deepEqual(bundle, { deliveryId: 'dl_1', ...envelope, at: '2026-11-29T10:00:00.000Z' });
	assertOutputFitsInterface('watchRecipeEvents', bundle);
	// Attach and detach carry the connection themselves (to the same server as every module).
	for (const spec of [attach, detach]) assert.ok(spec.url.startsWith("{{ifempty(connection.baseUrl, 'https://app.slatebox.com')}}/api/v1/"), spec.url);
	assert.equal(render(attach.url, { connection: CONNECTIONS.oauth }), `${CLOUD}/api/v1/recipes/hooks`);
});

test('RPCs: slates, projects, recipes, boards and notes for the pickers', () => {
	const pick = (id, options) => {
		const result = perform(code('rpc', id, 'communication'), options);
		sent(result.requests);
		return result;
	};
	assert.deepEqual(pick('listSlates', { replies: [{ body: listed }] }).output, [{ label: 'Newer', value: 's2' }, { label: 'Older', value: 's1' }]);
	assert.deepEqual(pick('listSlates', { parameters: { scope: 'project', projectId: 'p1' }, replies: [{ body: listed }] }).requests[0].qs, { scope: 'project', projectId: 'p1', limit: 100 });
	assert.deepEqual(pick('listProjects', { replies: [{ body: { projects: [{ projectId: 'p1', name: 'Sales' }] } }] }).output, [{ label: 'Sales', value: 'p1' }]);
	const recipes = pick('listRecipes', { parameters: { projectId: 'p1' }, replies: [{ body: { recipes: [{ instanceId: 'ri1', recipeId: 'github-architecture', name: 'Architecture map' }, { instanceId: 'ri2', recipeId: 'slack-digest', name: '' }] } }] });
	assert.equal(recipes.requests[0].url, `${ORIGIN}/api/v1/projects/p1/recipes`);
	assert.deepEqual(recipes.output, [{ label: 'Architecture map', value: 'ri1' }, { label: 'slack-digest', value: 'ri2' }]);
	assert.deepEqual(pick('listBoards', { parameters: { shareId: 's1' }, replies: [{ body: slate() }] }).output, [{ label: 'Team board', value: 'main' }, { label: 'Pipeline', value: 'b2' }]);
	assert.deepEqual(pick('listNotes', { parameters: { shareId: 's1' }, replies: [{ body: slate() }] }).output, [{ label: 'Kickoff', value: 'n1' }, { label: 'n2', value: 'n2' }]);
});

test('Make an API Call: a path under /api/v1 on the connection’s server, signed by it', () => {
	const universal = moduleCommunication('makeApiCall');
	const { requests, output } = perform(universal, {
		parameters: { url: '/slates/s1/comments', method: 'POST', headers: [{ key: 'Idempotency-Key', value: 'k1' }], qs: [], body: { noteId: 'n1', text: 'hi' } },
		replies: [{ status: 201, body: { commentId: 'c1' }, headers: { 'content-type': 'application/json' } }],
	});
	assertFitsApi(requests[0]);
	assert.equal(requests[0].headers.authorization, 'Bearer test-token-value', 'mapped headers keep the connection’s sign-in');
	assert.equal(requests[0].headers['idempotency-key'], 'k1');
	assert.deepEqual(output, { body: { commentId: 'c1' }, headers: { 'content-type': 'application/json' }, statusCode: 201 });
	const pattern = new RegExp(code('module', 'makeApiCall', 'mappableParams').find((p) => p.name === 'url').validate.pattern);
	assert.ok(pattern.test('/me'));
	for (const away of ['https://elsewhere.example/x', '//elsewhere.example/x', 'me']) assert.ok(!pattern.test(away), away);
});

test('Base: Slatebox Cloud by default, the token’s server when set, and Slatebox’s own error words', () => {
	assert.equal(render(base.baseUrl, { connection: CONNECTIONS.oauth }), `${CLOUD}/api/v1`);
	assert.equal(render(base.baseUrl, { connection: CONNECTIONS.token }), `${ORIGIN}/api/v1`);
	assert.equal(render(base.headers.authorization, { connection: CONNECTIONS.oauth }), 'Bearer test-access-value');
	const error = { error: { code: 'slate_changed', message: 'Someone moved a card.' } };
	assert.equal(render(base.response.error.message, { statusCode: 400, body: error }), '[400] Someone moved a card. (slate_changed)');
	assert.equal(render(base.response.error.message, { statusCode: 502, body: '' }), '[502] Slatebox could not do that.');
	assert.ok(base.log.sanitize.includes('request.headers.authorization'));
});

test('API token connection: checked against GET /api/v1/me on the server given', () => {
	const connection = app.components.connection.slateboxToken;
	assert.equal(connection.connectionType, 'basic');
	const params = code('connection', 'slateboxToken', 'params');
	assert.equal(params.find((p) => p.name === 'apiToken').type, 'password');
	const address = new RegExp(params.find((p) => p.name === 'baseUrl').validate.pattern);
	for (const good of [CLOUD, 'https://slates.acme.example', 'https://10.0.0.5:8443']) assert.ok(address.test(good), good);
	for (const bad of ['http://slates.acme.example', 'https://slates.acme.example/', 'https://x.example/api', 'https://x.example?y']) assert.ok(!address.test(bad), bad);
	const check = code('connection', 'slateboxToken', 'communication');
	const scope = { parameters: { apiToken: 'test-token-value', baseUrl: ORIGIN } };
	const request = { url: render(check.url, scope), method: check.method, headers: render(check.headers, scope) };
	assert.equal(request.url, `${ORIGIN}/api/v1/me`);
	assert.equal(request.headers.authorization, 'Bearer test-token-value');
	sent([{ ...request, qs: undefined, body: undefined }]);
	assert.deepEqual(render(check.response.metadata, { body: { id: 'u1', name: 'Alex' } }), { type: 'text', value: 'Alex' });
	assert.ok(check.log.sanitize.includes('request.headers.authorization'));
});

test('Sign-in (OAuth) connection: the Zapier design, as client slatebox-make', () => {
	const oauth = code('connection', 'slateboxOauth', 'communication');
	const scopes = code('connection', 'slateboxOauth', 'defaultScope');
	assert.deepEqual(Object.keys(code('connection', 'slateboxOauth', 'scopeList')), scopes);
	for (const scope of scopes) assert.ok(AUTOMATION_SCOPES.includes(scope), `${scope} is not an automation scope`);
	const resource = `${CLOUD}/api/v1/integrations/make`;

	// authorize: PKCE S256 over a fresh verifier, the scopes, Make's redirect.
	const scope = { oauth: { scope: scopes, localRedirectUri: 'https://www.make.com/oauth/cb/app' }, temp: {}, common: { clientSecret: 'test-secret' }, now: NOW, uuid };
	Object.assign(scope.temp, render(oauth.authorize.temp, scope));
	assert.ok(scope.temp.code_verifier.length >= 43 && scope.temp.code_verifier.length <= 128, 'RFC 7636 verifier length');
	assert.match(scope.temp.code_verifier, /^[A-Za-z0-9._~-]+$/);
	const qs = render(oauth.authorize.qs, scope);
	assert.equal(qs.client_id, 'slatebox-make');
	assert.ok(qs.client_id.startsWith('slatebox-'), 'a reserved integration client id');
	assert.equal(qs.code_challenge, createHash('sha256').update(scope.temp.code_verifier).digest('base64url'));
	assert.equal(qs.code_challenge_method, 'S256');
	assert.equal(qs.scope, scopes.join(' '));
	assert.equal(qs.resource, resource);
	assert.equal(oauth.authorize.url, `${CLOUD}/oauth/authorize`);

	// token: client_secret_post with the verifier; the access token's expiry drives refresh.
	scope.temp.code = 'test-code';
	const token = render(oauth.token.body, scope);
	assert.deepEqual(token, { grant_type: 'authorization_code', code: 'test-code', code_verifier: scope.temp.code_verifier, redirect_uri: 'https://www.make.com/oauth/cb/app', client_id: 'slatebox-make', client_secret: 'test-secret', resource });
	assert.equal(oauth.token.type, 'urlencoded');
	const issued = { access_token: 'a1', token_type: 'Bearer', expires_in: 3600, refresh_token: 'r1', scope: scopes.join(' ') };
	const data = render(oauth.token.response.data, { ...scope, body: issued });
	assert.deepEqual(data, { accessToken: 'a1', refreshToken: 'r1', expires: '2026-11-29T13:00:00.000Z' });

	// refresh: the integration's refresh token is stable (it slides), so it is kept when the answer repeats it.
	assert.equal(render(oauth.refresh.condition, { data: { expires: '2026-11-29T12:04:00.000Z' }, now: NOW }), true);
	assert.equal(render(oauth.refresh.condition, { data: { expires: '2026-11-29T13:00:00.000Z' }, now: NOW }), false);
	const refreshed = render(oauth.refresh.response.data, { data: { refreshToken: 'r1' }, now: NOW, body: { access_token: 'a2', expires_in: 3600, refresh_token: 'r1' } });
	assert.deepEqual(refreshed, { accessToken: 'a2', refreshToken: 'r1', expires: '2026-11-29T13:00:00.000Z' });

	// info and invalidate.
	assert.equal(render(oauth.info.headers.authorization, { connection: { accessToken: 'a1' } }), 'Bearer a1');
	sent([{ url: oauth.info.url.replace(CLOUD, ORIGIN), method: 'GET', headers: {} }]);
	assert.equal(oauth.invalidate.url, `${CLOUD}/oauth/revoke`);
	for (const step of ['token', 'refresh', 'info', 'invalidate']) assert.ok(oauth[step].log?.sanitize?.length, `${step} sanitizes its secrets`);
	for (const secret of ['request.body.client_secret', 'response.body.access_token', 'response.body.refresh_token']) assert.ok(oauth.token.log.sanitize.includes(secret), secret);
});

test('every Slatebox action the app calls is one an automation service may call', (t) => {
	// (This test runs last: the module tests above record what they call.)
	assert.ok(called.size >= 12, [...called].join(', '));
	for (const action of called) assert.ok(AUTOMATION_ACTIONS.includes(action), action);
	if (pending.length) t.diagnostic(`built against feat/zapier-api, not yet on main here: ${pending.join('; ')}`);
	if (integrations && !integrations.hasMake) t.diagnostic('web/app/server/oauth/integrations.mjs has no make policy yet: the sign-in connection waits for it');
	if (!integrations) t.diagnostic('web/app/server/oauth/integrations.mjs is not here yet: checked against the feat/zapier-api contract copy');
});
