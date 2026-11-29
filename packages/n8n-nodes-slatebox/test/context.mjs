// A stand-in for the n8n execution context: node parameters per item, the credential, and an
// HTTP layer that records every request and answers from a list of canned replies. No network.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const dist = (path) => require(`../dist/${path}`);

export const CREDENTIALS = Object.freeze({
	apiToken: 'sbp_test_token_not_real',
	baseUrl: 'https://slates.example.test/',
});

/** An error shaped like the one n8n's request helper throws for an HTTP error answer. */
export function httpError(status, code, message, details) {
	const error = new Error(`Request failed with status code ${status}`);
	error.httpCode = String(status);
	error.response = { status, data: { error: { code, message, ...(details && { details }) } } };
	return error;
}

/**
 * replies: functions (request) => body, or values; one per request, in order. An Error value
 * (or a function that throws) fails that request.
 */
export function makeContext({
	params = [{}],
	replies = [],
	mode = 'trigger',
	continueOnFail = false,
	staticData = {},
} = {}) {
	const requests = [];
	const queue = [...replies];
	const items = params.map(() => ({ json: {} }));
	const node = {
		id: 'node-1',
		name: 'Slatebox',
		type: 'n8n-nodes-slatebox.slatebox',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};
	const context = {
		requests,
		staticData,
		getInputData: () => items,
		getNode: () => node,
		getMode: () => mode,
		continueOnFail: () => continueOnFail,
		getCredentials: async (name) => {
			if (name !== 'slateboxApi') throw new Error(`unexpected credential ${name}`);
			return { ...CREDENTIALS };
		},
		getWorkflowStaticData: () => staticData,
		getNodeParameter(name, indexOrFallback, fallback, options) {
			// Trigger nodes call getNodeParameter(name[, fallback]); action nodes pass the item index.
			const index = typeof indexOrFallback === 'number' ? indexOrFallback : 0;
			const values = params[index] ?? {};
			let value = Object.prototype.hasOwnProperty.call(values, name) ? values[name] : fallback;
			if (value === undefined && typeof indexOrFallback !== 'number') value = indexOrFallback;
			if (value === undefined) throw new Error(`missing parameter ${name}`);
			if (options?.extractValue && value && typeof value === 'object' && '__rl' in value) {
				if (value.mode === 'url') {
					const match = `${value.value}`.match(/\/canvas\/([A-Za-z0-9_-]+)/);
					return match ? match[1] : '';
				}
				return value.value;
			}
			return value;
		},
		helpers: {
			returnJsonArray: (rows) => rows.map((json) => ({ json })),
			async httpRequestWithAuthentication(credentialName, options) {
				requests.push({ credentialName, ...options, headers: { ...(options.headers ?? {}) } });
				if (!queue.length) throw new Error(`no reply queued for ${options.method} ${options.url}`);
				const reply = queue.shift();
				const value = typeof reply === 'function' ? await reply(options) : reply;
				if (value instanceof Error) throw value;
				return structuredClone(value);
			},
		},
	};
	return context;
}

export const rl = (value, mode = 'id') => ({ __rl: true, mode, value });
