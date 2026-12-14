'use strict';

// Registration helper for the consolidated tools: a strict input object (a misspelled key fails loudly)
// and, for multi-action tools, per-action parameter checks whose errors say what was expected.
const { z } = require('zod');
const { jsonResult } = require('./common');

const present = (value) => value !== undefined && value !== null && value !== '';
const tick = (keys) => keys.map((k) => `\`${k}\``).join(', ');

/** One line per action, for tool descriptions. */
function describeActions(actions) {
  return Object.entries(actions)
    .map(([name, spec]) => {
      const parts = [`required: ${spec.required?.join(', ') || 'none'}`];
      if (spec.oneOf) parts.push(`exactly one of: ${spec.oneOf.join(', ')}`);
      if (spec.atLeastOneOf) parts.push(`at least one of: ${spec.atLeastOneOf.join(', ')}`);
      if (spec.optional?.length) parts.push(`optional: ${spec.optional.join(', ')}`);
      return `\`${name}\` (${parts.join('; ')})${spec.note ? ` ${spec.note}` : ''}`;
    })
    .join('; ');
}

function checkActionParams(actions, action, args) {
  const spec = actions[action];
  const required = spec.required || [];
  const alternatives = [...(spec.oneOf || []), ...(spec.atLeastOneOf || [])];
  const allowed = new Set([...required, ...alternatives, ...(spec.optional || [])]);
  const given = Object.keys(args).filter((k) => k !== 'action' && args[k] !== undefined);
  const problems = [];
  const missing = required.filter((k) => !present(args[k]));
  if (missing.length) problems.push(`missing required: ${tick(missing)}`);
  if (spec.oneOf && spec.oneOf.filter((k) => present(args[k])).length !== 1) problems.push(`provide exactly one of: ${tick(spec.oneOf)}`);
  if (spec.atLeastOneOf && !spec.atLeastOneOf.some((k) => present(args[k]))) problems.push(`provide at least one of: ${tick(spec.atLeastOneOf)}`);
  const stray = given.filter((k) => !allowed.has(k));
  if (stray.length) problems.push(`not valid for this action: ${tick(stray)}`);
  if (!problems.length) return;
  throw new Error(`Invalid params for action="${action}": ${problems.join('; ')}. Expected: ${describeActions({ [action]: spec })}.`);
}

/**
 * @param {object} def `{ name, description, shape, annotations, actions?, run }`. `run(args)` returns the
 * payload object; a thrown error or `{ error }` reaches the client as JSON.
 */
function registerTool(server, { name, description, shape, annotations, actions, run }) {
  const fields = actions
    ? { action: z.enum(Object.keys(actions)).describe('Which operation to run (see the tool description).'), ...shape }
    : shape;
  const keys = Object.keys(fields);
  const inputSchema = z
    .object(fields, {
      errorMap: (issue, ctx) => ({
        message:
          issue.code === 'unrecognized_keys'
            ? `Unknown parameter(s): ${issue.keys.join(', ')}. Valid parameters (snake_case): ${keys.join(', ') || 'none'}`
            : ctx.defaultError,
      }),
    })
    .strict();
  server.registerTool(name, { description, inputSchema, annotations }, async (args = {}) => {
    try {
      if (actions) checkActionParams(actions, args.action, args);
      return jsonResult(await run(args));
    } catch (err) {
      return { ...jsonResult({ error: err.message }), isError: true };
    }
  });
}

module.exports = { registerTool, describeActions, checkActionParams };
