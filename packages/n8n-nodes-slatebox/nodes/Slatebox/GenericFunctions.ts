import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type SlateboxContext = IExecuteFunctions | IPollFunctions | ILoadOptionsFunctions;

export const CREDENTIAL = 'slateboxApi';

/** The Slatebox address without a trailing slash, plus the API path. */
export function apiBase(baseUrl: unknown): string {
	const origin = `${(baseUrl as string) || 'https://app.slatebox.com'}`.trim().replace(/\/+$/, '');
	return `${origin}/api/v1`;
}

/**
 * A key Slatebox uses to run one intended write once (Idempotency-Key). Each call to
 * slateboxApiRequest that writes gets its own key unless the caller passes one, so a node that
 * n8n runs again (Retry On Fail) sends a new key: that run is a new write.
 */
export function idempotencyKey(): string {
	return `n8n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** The message Slatebox gave for a failed request ({ error: { code, message } }), if any. */
export function slateboxErrorOf(error: unknown): {
	code?: string;
	message?: string;
	details?: IDataObject;
} {
	const err = error as IDataObject & { response?: { body?: unknown; data?: unknown } };
	const candidates = [
		err?.response?.body,
		err?.response?.data,
		(err?.cause as IDataObject & { response?: { body?: unknown; data?: unknown } })?.response?.body,
		(err?.cause as IDataObject & { response?: { body?: unknown; data?: unknown } })?.response?.data,
		err?.error,
		err?.description,
	];
	for (let body of candidates) {
		if (typeof body === 'string') {
			try {
				body = JSON.parse(body);
			} catch {
				continue;
			}
		}
		const inner = (body as IDataObject | undefined)?.error as IDataObject | undefined;
		if (inner && typeof inner === 'object' && typeof inner.message === 'string') {
			return {
				code: typeof inner.code === 'string' ? inner.code : undefined,
				message: inner.message,
				details: (inner.details as IDataObject) ?? undefined,
			};
		}
	}
	return {};
}

export async function slateboxApiRequest(
	this: SlateboxContext,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
	headers?: IDataObject,
): Promise<IDataObject> {
	const credentials = await this.getCredentials(CREDENTIAL);
	const options: IHttpRequestOptions = {
		method,
		url: `${apiBase(credentials.baseUrl)}${path}`,
		headers: { Accept: 'application/json', ...(headers ?? {}) },
		json: true,
	};
	if (body !== undefined) options.body = body;
	if (qs && Object.keys(qs).length) options.qs = qs;
	if (
		method !== 'GET' &&
		method !== 'DELETE' &&
		!(options.headers as IDataObject)['Idempotency-Key']
	) {
		(options.headers as IDataObject)['Idempotency-Key'] = idempotencyKey();
	}
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			CREDENTIAL,
			options,
		)) as IDataObject;
	} catch (error) {
		const found = slateboxErrorOf(error);
		const apiError = new NodeApiError(this.getNode(), error as JsonObject, {
			message: found.message ?? (error as Error).message,
			description: found.code ? `Slatebox answered ${found.code}` : undefined,
		});
		// The code lets a caller react to one answer (slate_changed: read again and retry).
		if (found.code) apiError.context.slateboxCode = found.code;
		throw apiError;
	}
}

// ─── Outlines ────────────────────────────────────────────────────────────

// The characters Mermaid could read as syntax inside a quoted label, as Slatebox writes them
// (web/app/imports/api/common/mermaid/text.mjs). `#` first: every other code starts with it.
const CODES: Array<[string, string]> = [
	['#', '#35;'],
	['"', '#quot;'],
	['&', '#amp;'],
	['<', '#lt;'],
	['>', '#gt;'],
	['`', '#96;'],
	['|', '#124;'],
	['%', '#37;'],
	['\\', '#92;'],
];

export function mermaidLabel(text: string): string {
	let out = `${text ?? ''}`.replace(/\r\n?/g, '\n');
	for (const [from, to] of CODES) out = out.split(from).join(to);
	out = out.replace(/\n/g, '<br>');
	out = out.replace(/style/g, '#115;tyle').replace(/classDef/g, '#99;lassDef');
	return `"${out.trim() === '' ? ' ' : out}"`;
}

const BULLET = /^(?:[-*+•]|\d+[.)])\s+/;

/**
 * An indented outline (one idea per line; spaces, tabs or Markdown bullets show nesting) as a
 * Mermaid mind map with the title as its central idea. Every top-level line hangs off the title.
 */
export function outlineToMermaid(title: string, outline: string): string {
	const lines = `${outline ?? ''}`.replace(/\r\n?/g, '\n').split('\n');
	const out = ['mindmap', `  ${mermaidLabel(title.trim() || 'Outline')}`];
	const stack: number[] = [];
	let ideas = 0;
	for (const raw of lines) {
		const expanded = raw.replace(/\t/g, '    ');
		const text = expanded.trim().replace(BULLET, '').trim();
		if (!text) continue;
		const indent = expanded.length - expanded.trimStart().length;
		while (stack.length && stack[stack.length - 1] >= indent) stack.pop();
		stack.push(indent);
		ideas += 1;
		out.push(`${'  '.repeat(stack.length + 1)}${mermaidLabel(text)}`);
	}
	if (!ideas) throw new Error('The outline has no ideas: write one idea per line.');
	return out.join('\n');
}

/** Sticky-note text from a list, one note per line (blank lines skipped). */
export function noteLines(text: string): string[] {
	return `${text ?? ''}`
		.replace(/\r\n?/g, '\n')
		.split('\n')
		.map((line) => line.trim().replace(BULLET, '').trim())
		.filter(Boolean);
}

/** A canvas plan adding one sticky note per text, each to the right of the one before. */
export function stickyNotesPlan(
	texts: string[],
	options: { color?: string; nextTo?: string; prefix?: string } = {},
): IDataObject {
	const prefix = options.prefix ?? `n8n${Math.random().toString(36).slice(2, 8)}`;
	const operations: IDataObject[] = texts.map((text, index) => {
		const id = `${prefix}-${index + 1}`;
		const op: IDataObject = { kind: 'add_nodes', count: 1, ids: [id], preset: 'sticky', text };
		const relativeTo = index === 0 ? options.nextTo : `${prefix}-${index}`;
		if (relativeTo) op.placement = { relativeTo, direction: 'right', arrangement: 'row', gap: 24 };
		if (options.color) op.style = { backgroundColor: options.color };
		return op;
	});
	return {
		message: `Add ${texts.length} sticky note${texts.length === 1 ? '' : 's'}.`,
		operations,
	};
}

export interface BoardRef {
	id?: string;
	title?: string;
	kind?: string;
	revision?: number;
}

/**
 * The board a row goes on and the revision to send. A slate read carries every board in
 * boards[] (the first is main) and the first board's read in workshop.
 */
export function pickBoard(
	slate: IDataObject,
	boardId?: string,
): { boardId?: string; revision: number } {
	const boards = (Array.isArray(slate.boards) ? slate.boards : []) as BoardRef[];
	const workshop = slate.workshop as BoardRef | null | undefined;
	if (boardId) {
		const board = boards.find((b) => b.id === boardId || b.title === boardId);
		if (!board) {
			throw new Error(
				`This slate has no board "${boardId}". Its boards: ${boards.map((b) => `${b.id} (${b.title})`).join(', ') || 'none'}.`,
			);
		}
		return { boardId: board.id, revision: Number(board.revision ?? 0) };
	}
	if (boards.length > 1) {
		throw new Error(
			`This slate holds ${boards.length} boards; say which one in Board. Its boards: ${boards
				.map((b) => `${b.id} (${b.title})`)
				.join(', ')}.`,
		);
	}
	if (boards.length === 1) return { boardId: undefined, revision: Number(boards[0].revision ?? 0) };
	if (workshop && typeof workshop.revision === 'number') return { revision: workshop.revision };
	throw new Error('This slate has no board. Add a board (for example a team board) first.');
}

/** The add-a-row plan for a board: one add_card edit. */
export function boardRowPlan(
	lane: string,
	label: string,
	revision: number,
	extra: { boardId?: string; amount?: number } = {},
): IDataObject {
	const edit: IDataObject = { kind: 'add_card', lane, label };
	if (typeof extra.amount === 'number' && Number.isFinite(extra.amount)) edit.amount = extra.amount;
	const op: IDataObject = { kind: 'workshop_edits', expectedRevision: revision, edits: [edit] };
	if (extra.boardId) op.boardId = extra.boardId;
	return { message: `Add "${label}" to ${lane}.`, operations: [op] };
}

/** The shareId from a slate address (…/canvas/<shareId>) or the id itself. */
export function shareIdOf(value: string): string {
	const text = `${value ?? ''}`.trim();
	const match = text.match(/\/canvas\/([A-Za-z0-9_-]+)/);
	return match ? match[1] : text;
}
