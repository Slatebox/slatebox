// The schemas of the two agent tools, exec and describe. One definition serves the exec.run
// action (POST /api/v1/exec), the hosted /mcp endpoint, the local MCP package and the CLI:
// generated/exec-tool.json is rendered from here.
import { EXEC_LIMITS } from '../exec/limits.mjs'

export const CONFIRM_PATTERN = '^cf_[A-Za-z0-9]{24}$'
export const KEY_PATTERN = '^[!-~]{1,128}$'
export const EXEC_ID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'

// exec.run's own input. The registry owns `mode`; the tool schema adds it back (below).
export const execRunInput = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'One sentence a person can approve: what this script does.',
    },
    code: {
      type: 'string',
      minLength: 1,
      maxLength: EXEC_LIMITS.codeBytes,
      description: 'JavaScript or TypeScript function body. Top-level await and return.',
    },
    confirm: {
      type: 'string',
      pattern: CONFIRM_PATTERN,
      description: 'The confirmation id from a confirmation_required result, once the person agreed.',
    },
    idempotencyKey: {
      type: 'string',
      pattern: KEY_PATTERN,
      description: 'Reuse to retry or confirm the same script; its saved calls replay instead of repeating.',
    },
  },
  required: ['intent', 'code'],
  additionalProperties: false,
}

export const execModeProperty = {
  type: 'string',
  enum: ['save', 'preview'],
  default: 'save',
  description: 'preview runs every write in the script as a preview and saves nothing.',
}

export const execToolInput = {
  ...execRunInput,
  properties: {
    intent: execRunInput.properties.intent,
    code: execRunInput.properties.code,
    mode: execModeProperty,
    confirm: execRunInput.properties.confirm,
    idempotencyKey: execRunInput.properties.idempotencyKey,
  },
}

const callRecord = {
  type: 'object',
  properties: {
    n: { type: 'integer' },
    method: { type: 'string' },
    mode: { type: ['string', 'null'] },
    ok: { type: 'boolean' },
    status: { type: 'integer' },
    code: { type: 'string' },
    held: { type: 'boolean' },
    replayed: { type: 'boolean' },
    ms: { type: 'integer' },
    pending: {
      type: 'boolean',
      description: 'Still running when the script ended, so it may yet save. Rerun with the same idempotencyKey.',
    },
  },
  // A finished call has ok and status; a call still running when the script ended has pending.
  anyOf: [{ required: ['ok', 'status'] }, { required: ['pending'] }],
  required: ['n', 'method'],
}

const reason = {
  type: 'object',
  properties: {
    n: { type: 'integer' },
    rule: {
      type: 'string',
      enum: ['removes', 'rewrites_text', 'others_notes', 'widens_audience', 'widens_access', 'breaks_board_rule'],
    },
    shareId: { type: 'string' },
    count: { type: 'integer' },
    // breaks_board_rule: the board's rules each card moved anyway breaks, in the board's words (show them to the person).
    // removes: what goes back and what stays, when the call can say (recipes.undoRun).
    rules: { type: 'array', items: { type: 'string' } },
  },
  required: ['rule'],
}

export const execOutput = {
  type: 'object',
  properties: {
    execId: { type: 'string' },
    status: { type: 'string', enum: ['completed', 'failed', 'confirmation_required'] },
    mode: { type: 'string', enum: ['save', 'preview'] },
    idempotencyKey: { type: 'string' },
    result: { description: 'The JSON value the script returned (completed only).' },
    truncated: { type: 'object', properties: { chars: { type: 'integer' } }, required: ['chars'] },
    logs: { type: 'array', items: { type: 'string' } },
    calls: { type: 'array', items: callRecord },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' },
        message: { type: 'string' },
        line: { type: 'integer' },
        column: { type: 'integer' },
        status: { type: 'integer' },
        details: {},
      },
      required: ['code', 'message'],
    },
    confirmation: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        expiresAt: { type: 'string' },
        reasons: { type: 'array', items: reason },
      },
      required: ['id', 'expiresAt', 'reasons'],
    },
    usage: {
      type: 'object',
      properties: {
        calls: { type: 'integer' },
        maxCalls: { type: 'integer' },
        operations: { type: 'integer' },
        notesCreated: { type: 'integer' },
        wallMs: { type: 'integer' },
        cpuMs: { type: 'integer' },
      },
      required: ['calls', 'maxCalls'],
    },
  },
  required: ['execId', 'status', 'mode', 'idempotencyKey', 'logs', 'calls', 'usage'],
}

// describe's input (2026-12-04, the describe trim): none for the index; area, q (or query) or methods for full types.
export const DESCRIBE_INCLUDES = Object.freeze(['instance'])
export const describeInput = {
  type: 'object',
  properties: {
    area: { type: 'string', maxLength: 80, description: 'An area from the index, such as slates or ai.prompts: its methods with full declarations.' },
    q: { type: 'string', maxLength: 200, description: 'Words to find methods by name, title or summary.' },
    query: { type: 'string', maxLength: 200, description: 'The same as q.' },
    methods: {
      type: 'array',
      maxItems: 12,
      items: { type: 'string', maxLength: 80 },
      description: 'Method names, such as slates.applyOperations, to return their full declarations.',
    },
    include: {
      type: 'array',
      maxItems: DESCRIBE_INCLUDES.length,
      items: { type: 'string', enum: [...DESCRIBE_INCLUDES] },
      description: 'instance adds this server\'s descriptor: canvas and board vocabularies, routes, capabilities (large).',
    },
  },
  additionalProperties: false,
}

// One shape for the index and a detailed answer: the index has areas (no methods), a detailed answer methods and types.
export const describeOutput = {
  type: 'object',
  properties: {
    contract: { type: 'string' },
    rules: { type: 'string' },
    limits: { type: 'object' },
    areas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          area: { type: 'string' },
          purpose: { type: 'string' },
          methods: { type: 'object', additionalProperties: { type: 'string' }, description: 'Method name to title.' },
        },
        required: ['area', 'methods'],
      },
    },
    methods: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          kind: { type: 'string' },
          flags: { type: 'array', items: { type: 'string' } },
          scope: { type: ['string', 'null'] },
          modes: { type: 'array', items: { type: 'string' } },
          dts: { type: 'string' },
        },
        required: ['name', 'title', 'summary', 'kind', 'dts'],
      },
    },
    types: { type: 'string' },
    errors: { type: 'array', items: { type: 'object' } },
    recipes: {
      type: 'array',
      items: { type: 'object', properties: { title: { type: 'string' }, code: { type: 'string' } } },
    },
    makes: {
      type: 'array',
      description: 'What Slatebox makes here (a diagram, a board, an infographic, a presentation, a course): what a person says for it in Ask Slatebox, and the methods an agent calls.',
      items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, say: { type: 'string' }, methods: { type: 'array', items: { type: 'string' } } } },
    },
    more: { type: 'array', items: { type: 'string' }, description: 'Methods past the size bound: ask for them with methods.' },
    truncated: { type: 'boolean' },
    next: { type: 'string' },
    instance: { type: 'object' },
  },
  required: ['contract', 'rules'],
}
