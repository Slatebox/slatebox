import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { dist, httpError } from './context.mjs';

const {
	apiBase,
	boardRowPlan,
	idempotencyKey,
	mermaidLabel,
	noteLines,
	outlineToMermaid,
	pickBoard,
	shareIdOf,
	slateboxErrorOf,
	stickyNotesPlan,
} = dist('nodes/Slatebox/GenericFunctions.js');

// The app's own Mermaid reader, when this package sits in the Slatebox repository.
const parserPath = fileURLToPath(
	new URL('../../../web/app/imports/api/common/mermaid/parse.mjs', import.meta.url),
);
const appParser = existsSync(parserPath) ? await import(pathToFileURL(parserPath).href) : null;

test('apiBase: trims slashes and adds /api/v1, defaulting to Slatebox Cloud', () => {
	assert.equal(apiBase('https://slates.example.test/'), 'https://slates.example.test/api/v1');
	assert.equal(apiBase(' https://a.test// '), 'https://a.test/api/v1');
	assert.equal(apiBase(''), 'https://app.slatebox.com/api/v1');
});

test('idempotencyKey: printable ASCII, at most 128 characters, different each time', () => {
	const a = idempotencyKey();
	const b = idempotencyKey();
	assert.match(a, /^[!-~]{1,128}$/);
	assert.notEqual(a, b);
});

test('outlineToMermaid: nests by indentation under the title and strips bullets', () => {
	const mermaid = outlineToMermaid(
		'Q3 launch',
		'- Goals\n  - Grow signups\n  - Keep churn flat\n- Risks\n\t1. Late copy\n',
	);
	assert.equal(
		mermaid,
		[
			'mindmap',
			'  "Q3 launch"',
			'    "Goals"',
			'      "Grow signups"',
			'      "Keep churn flat"',
			'    "Risks"',
			'      "Late copy"',
		].join('\n'),
	);
});

test('outlineToMermaid: an empty outline is refused in plain words', () => {
	assert.throws(() => outlineToMermaid('Title', '\n  \n'), /no ideas/);
});

test('mermaidLabel: syntax characters are written as Mermaid entity codes', () => {
	assert.equal(
		mermaidLabel('Say "hi" (now) #1 | a<b'),
		'"Say #quot;hi#quot; (now) #35;1 #124; a#lt;b"',
	);
	assert.equal(mermaidLabel(''), '" "');
});

test(
	'outlineToMermaid: the app reads the outline back as the same tree',
	{ skip: !appParser && 'app parser not present' },
	() => {
		const outline = [
			'Plan (draft) [v2]',
			'  Owner: "Ana" & team',
			'    50% done | #3',
			'  Next {soon}',
			'Risks',
			'  style matters',
		].join('\n');
		const model = appParser.parseMermaid(outlineToMermaid('Roadmap', outline));
		const tree = (node) => [node.text, ...(node.children.length ? [node.children.map(tree)] : [])];
		const root = model.model?.root ?? model.root;
		assert.deepEqual(tree(root), [
			'Roadmap',
			[
				['Plan (draft) [v2]', [['Owner: "Ana" & team', [['50% done | #3']]], ['Next {soon}']]],
				['Risks', [['style matters']]],
			],
		]);
	},
);

test('noteLines: one note per non-empty line, bullets removed', () => {
	assert.deepEqual(noteLines('- one\r\n\n * two \n3. three\n'), ['one', 'two', 'three']);
});

test('stickyNotesPlan: one sticky add per note, each placed right of the one before', () => {
	const plan = stickyNotesPlan(['a', 'b', 'c'], { prefix: 'p', color: '#ffeeaa', nextTo: 'title' });
	assert.equal(plan.message, 'Add 3 sticky notes.');
	assert.deepEqual(plan.operations, [
		{
			kind: 'add_nodes',
			count: 1,
			ids: ['p-1'],
			preset: 'sticky',
			text: 'a',
			placement: { relativeTo: 'title', direction: 'right', arrangement: 'row', gap: 24 },
			style: { backgroundColor: '#ffeeaa' },
		},
		{
			kind: 'add_nodes',
			count: 1,
			ids: ['p-2'],
			preset: 'sticky',
			text: 'b',
			placement: { relativeTo: 'p-1', direction: 'right', arrangement: 'row', gap: 24 },
			style: { backgroundColor: '#ffeeaa' },
		},
		{
			kind: 'add_nodes',
			count: 1,
			ids: ['p-3'],
			preset: 'sticky',
			text: 'c',
			placement: { relativeTo: 'p-2', direction: 'right', arrangement: 'row', gap: 24 },
			style: { backgroundColor: '#ffeeaa' },
		},
	]);
	const one = stickyNotesPlan(['solo'], { prefix: 'q' });
	assert.deepEqual(one.operations, [
		{ kind: 'add_nodes', count: 1, ids: ['q-1'], preset: 'sticky', text: 'solo' },
	]);
	assert.match(stickyNotesPlan(['x']).operations[0].ids[0], /^[A-Za-z0-9_-]{1,64}$/);
});

test('pickBoard: one board, a named board, several boards, none', () => {
	assert.deepEqual(pickBoard({ boards: [{ id: 'main', title: 'Team', revision: 4 }] }), {
		boardId: undefined,
		revision: 4,
	});
	const two = {
		boards: [
			{ id: 'main', title: 'Team', revision: 4 },
			{ id: 'b2', title: 'Pipeline', revision: 9 },
		],
	};
	assert.deepEqual(pickBoard(two, 'Pipeline'), { boardId: 'b2', revision: 9 });
	assert.deepEqual(pickBoard(two, 'main'), { boardId: 'main', revision: 4 });
	assert.throws(() => pickBoard(two), /holds 2 boards.*main \(Team\), b2 \(Pipeline\)/);
	assert.throws(() => pickBoard(two, 'nope'), /no board "nope"/);
	assert.deepEqual(pickBoard({ workshop: { revision: 2 } }), { revision: 2 });
	assert.throws(() => pickBoard({ boards: [] }), /no board/);
});

test('boardRowPlan: one add_card edit with the board revision', () => {
	assert.deepEqual(boardRowPlan('Doing', 'Ship it', 7, { boardId: 'b2', amount: 1200 }), {
		message: 'Add "Ship it" to Doing.',
		operations: [
			{
				kind: 'workshop_edits',
				expectedRevision: 7,
				edits: [{ kind: 'add_card', lane: 'Doing', label: 'Ship it', amount: 1200 }],
				boardId: 'b2',
			},
		],
	});
	assert.deepEqual(boardRowPlan('To do', 'x', 0).operations[0], {
		kind: 'workshop_edits',
		expectedRevision: 0,
		edits: [{ kind: 'add_card', lane: 'To do', label: 'x' }],
	});
});

test('shareIdOf: an address or a bare ID', () => {
	assert.equal(shareIdOf('https://app.slatebox.com/canvas/aB_9-x?present=1'), 'aB_9-x');
	assert.equal(shareIdOf(' aB_9-x '), 'aB_9-x');
});

test('slateboxErrorOf: reads Slatebox error bodies wherever the HTTP layer put them', () => {
	assert.deepEqual(
		slateboxErrorOf(httpError(409, 'slate_changed', 'Changed since.', { revision: 3 })),
		{
			code: 'slate_changed',
			message: 'Changed since.',
			details: { revision: 3 },
		},
	);
	const asText = new Error('x');
	asText.response = {
		body: JSON.stringify({ error: { code: 'not_found', message: 'No such slate.' } }),
	};
	assert.equal(slateboxErrorOf(asText).code, 'not_found');
	assert.deepEqual(slateboxErrorOf(new Error('socket hang up')), {});
});
