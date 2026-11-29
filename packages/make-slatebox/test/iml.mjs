// A small model of Make's IML, for the tests only: enough of it to render the requests this app's
// files describe and check them against Slatebox's API. It is not Make's engine. What it assumes:
//   - A string that is one {{expression}} keeps the expression's type; text around expressions
//     makes a string.
//   - A key whose value is undefined (a parameter left empty) is not sent, as Make ignores empty
//     values on apps platform version 2.
//   - An object key "{{...}}" spreads the collection its value evaluates to.
//   - Function arguments are separated by commas; strings are single-quoted.
import { createHash, randomUUID } from 'node:crypto';

const FUNCTIONS = {
	ifempty: (value, fallback) => (value === undefined || value === null || value === '' ? fallback : value),
	if: (condition, yes, no) => (condition ? yes : no),
	first: (list) => (Array.isArray(list) ? list[0] : undefined),
	// map(array, key, filterKey, filterValues): the key of each item whose filterKey is one of the values.
	map: (list, key, filterKey, ...values) => {
		if (!Array.isArray(list)) return [];
		const wanted = values.flat();
		return list.filter((item) => filterKey === undefined || wanted.includes(item?.[filterKey])).map((item) => item?.[key]);
	},
	join: (list, separator) => (Array.isArray(list) ? list.join(separator) : list),
	encodeURL: (value) => encodeURIComponent(`${value ?? ''}`),
	parseDate: (value) => {
		if (value === undefined || value === null || value === '') return undefined;
		const at = new Date(value);
		return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
	},
	addSeconds: (date, n) => new Date(new Date(date).getTime() + Number(n) * 1000).toISOString(),
	addMinutes: (date, n) => new Date(new Date(date).getTime() + Number(n) * 60000).toISOString(),
	addDays: (date, n) => new Date(new Date(date).getTime() + Number(n) * 86400000).toISOString(),
	substring: (text, start, end) => (text === undefined || text === null ? undefined : `${text}`.substring(start, end)),
	toCollection: (list, key, value) => (Array.isArray(list) ? Object.fromEntries(list.map((item) => [item[key], item[value]])) : undefined),
	sha256: (text, encoding = 'hex') => createHash('sha256').update(`${text}`).digest(encoding),
	// base64url of what sha256(…, 'base64') gives: the same digest, URL-safe and unpadded (RFC 7636 S256).
	base64url: (text) => `${text}`.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
};

function tokenize(source) {
	const tokens = [];
	let i = 0;
	while (i < source.length) {
		const ch = source[i];
		if (/\s/.test(ch)) i += 1;
		else if (ch === "'") {
			let j = i + 1;
			let text = '';
			while (j < source.length && source[j] !== "'") text += source[j++];
			if (source[j] !== "'") throw new SyntaxError(`unterminated string in ${source}`);
			tokens.push({ type: 'string', value: text });
			i = j + 1;
		} else if (/[0-9]/.test(ch)) {
			const match = source.slice(i).match(/^[0-9]+(\.[0-9]+)?/);
			tokens.push({ type: 'number', value: Number(match[0]) });
			i += match[0].length;
		} else if (/[A-Za-z_$]/.test(ch)) {
			const match = source.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
			tokens.push({ type: 'name', value: match[0] });
			i += match[0].length;
		} else if (ch === '`') {
			const end = source.indexOf('`', i + 1);
			tokens.push({ type: 'name', value: source.slice(i + 1, end) });
			i = end + 1;
		} else {
			const op = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||'].find((candidate) => source.startsWith(candidate, i)) || ch;
			if (!'.,()+-<>!'.includes(op[0]) && !['===', '!==', '==', '!=', '<=', '>=', '&&', '||'].includes(op)) throw new SyntaxError(`unexpected ${ch} in ${source}`);
			tokens.push({ type: 'op', value: op });
			i += op.length;
		}
	}
	return tokens;
}

function parse(source) {
	const tokens = tokenize(source);
	let at = 0;
	const peek = () => tokens[at];
	const take = (value) => {
		const token = tokens[at];
		if (value !== undefined && token?.value !== value) throw new SyntaxError(`expected ${value} in ${source}`);
		at += 1;
		return token;
	};
	const binary = (next, ops) => () => {
		let left = next();
		while (peek()?.type === 'op' && ops.includes(peek().value)) {
			const op = take().value;
			left = { op, left, right: next() };
		}
		return left;
	};
	const primary = () => {
		const token = take();
		if (!token) throw new SyntaxError(`unexpected end of ${source}`);
		if (token.type === 'string' || token.type === 'number') return { literal: token.value };
		if (token.value === '(') {
			const inner = or();
			take(')');
			return inner;
		}
		if (token.value === '!') return { op: 'not', left: primary() };
		if (token.type !== 'name') throw new SyntaxError(`unexpected ${token.value} in ${source}`);
		if (peek()?.value === '(') {
			take('(');
			const args = [];
			while (peek()?.value !== ')') {
				args.push(or());
				if (peek()?.value === ',') take(',');
			}
			take(')');
			return { call: token.value, args };
		}
		const path = [token.value];
		while (peek()?.value === '.') {
			take('.');
			path.push(take().value);
		}
		return { path };
	};
	const additive = binary(primary, ['+', '-']);
	const compare = binary(additive, ['<', '>', '<=', '>=', '==', '===', '!=', '!==']);
	const and = binary(compare, ['&&']);
	const or = binary(and, ['||']);
	const tree = or();
	if (at !== tokens.length) throw new SyntaxError(`unexpected ${tokens[at].value} in ${source}`);
	return tree;
}

function run(node, scope) {
	if ('literal' in node) return node.literal;
	if (node.path) {
		const [head, ...rest] = node.path;
		if (head === 'now' && !rest.length) return scope.now;
		if (head === 'uuid' && !rest.length) return scope.uuid ? scope.uuid() : randomUUID();
		if (!(head in scope)) throw new ReferenceError(`${head} is not available here (${node.path.join('.')})`);
		return rest.reduce((value, key) => (value === undefined || value === null ? undefined : value[key]), scope[head]);
	}
	if (node.call) {
		const fn = FUNCTIONS[node.call];
		if (!fn) throw new ReferenceError(`IML function ${node.call} is not modeled`);
		return fn(...node.args.map((arg) => run(arg, scope)));
	}
	const left = run(node.left, scope);
	switch (node.op) {
		case 'not': return !left;
		case '&&': return left && run(node.right, scope);
		case '||': return left || run(node.right, scope);
		default: {
			const right = run(node.right, scope);
			switch (node.op) {
				case '+': return left + right;
				case '-': return left - right;
				case '<': return left < right;
				case '>': return left > right;
				case '<=': return left <= right;
				case '>=': return left >= right;
				case '==': case '===': return left === right;
				case '!=': case '!==': return left !== right;
				default: throw new SyntaxError(`operator ${node.op}`);
			}
		}
	}
}

const WHOLE = /^\{\{([\s\S]+)\}\}$/;
const PART = /\{\{([\s\S]+?)\}\}/g;

/** Every expression in a value (for the static check that each one parses). */
export function expressions(value, found = []) {
	if (typeof value === 'string') for (const match of value.matchAll(PART)) found.push(match[1]);
	else if (Array.isArray(value)) value.forEach((item) => expressions(item, found));
	else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
		if (key !== '{{...}}') expressions(key, found);
		expressions(item, found);
	}
	return found;
}

export const parses = (expression) => parse(expression);

/** Renders a value of an IML file in scope (parameters, connection, temp, body, item …). */
export function render(value, scope) {
	if (typeof value === 'string') {
		const whole = value.match(WHOLE);
		if (whole && !whole[1].includes('}}')) return run(parse(whole[1]), scope);
		return value.replace(PART, (_, expression) => {
			const out = run(parse(expression), scope);
			return out === undefined || out === null ? '' : `${out}`;
		});
	}
	if (Array.isArray(value)) return value.map((item) => render(item, scope));
	if (value && typeof value === 'object') {
		const out = {};
		for (const [key, item] of Object.entries(value)) {
			const rendered = render(item, scope);
			if (key === '{{...}}') Object.assign(out, rendered || {});
			else if (rendered !== undefined) out[render(key, scope)] = rendered;
		}
		return out;
	}
	return value;
}
