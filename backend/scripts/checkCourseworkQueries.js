const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('../src/db/pool');
const requiredOperations = Object.freeze(['projection','selection','union','intersection','difference',
  'cross_join','conditional_join','natural_join','rename','grouping','sorting']);
const directory = path.resolve(__dirname, '../db/coursework');

function loadQueries(source = readFileSync(path.join(directory, 'queries.sql'), 'utf8')) {
  const sections = [...source.matchAll(/^-- query: ([A-Z][0-9]{2}); operations: ([a-z_,]+)\s*$/gm)];
  assert.ok(sections.length > 0, 'SQL metadata missing');
  const ids = new Set();
  const queries = sections.map((match, i) => {
    assert.ok(!ids.has(match[1]), 'Duplicate query ID');
    ids.add(match[1]);
    const sql = source.slice(match.index + match[0].length, sections[i+1]?.index ?? source.length)
      .replace(/^--.*$/gm, '').trim();
    const operations = match[2].split(',');
    assert.equal(new Set(operations).size, operations.length, 'Repeated operation');
    assert.ok(operations.every((name) => requiredOperations.includes(name)), 'Unknown operation');
    assert.match(sql, /^SELECT\b/i);
    assert.match(sql, /ORDER BY[\s\S]+;$/i);
    assert.equal(sql.split(';').length, 2, 'Exactly one statement per query');
    // Structural guard complements the human coverage explanation and real results.
    const syntax = { union: /\bUNION\b/, intersection: /\bINTERSECT\b/, difference: /\bEXCEPT\b/,
      cross_join: /\bCROSS JOIN\b/, conditional_join: /\bJOIN\b[\s\S]*\bON\b/,
      natural_join: /NATURAL JOIN \(SELECT\b/, rename: /\bAS\b/, selection: /\bWHERE\b/,
      projection: /^SELECT\b/, grouping: /\bGROUP BY\b/, sorting: /\bORDER BY\b/ };
    for (const operation of operations) assert.match(sql, syntax[operation], `${match[1]}: ${operation}`);
    return { id: match[1], operations, sql };
  });
  assert.ok(requiredOperations.every(name => queries.filter(query => query.operations.includes(name)).length >= 3),
    'Three distinct query IDs per operation required');
  return queries;
}
async function checkCoursework(db) {
  const queries = loadQueries();
  const coverage = Object.fromEntries(requiredOperations.map((name) => [name,
    queries.filter((query) => query.operations.includes(name)).map((query) => query.id)]));
  assert.ok(requiredOperations.every((name) => coverage[name].length >= 3), 'Three distinct query IDs per operation required');
  const expectedResults = JSON.parse(readFileSync(path.join(directory, 'expected-results.json'), 'utf8'));
  const actualResults = await db.withTransaction(async (client) => {
    const results = {};
    for (const query of queries) results[query.id] = (await client.query(query.sql)).rows;
    return results;
  }, { isolation: 'REPEATABLE READ READ ONLY' });
  assert.deepEqual(actualResults, expectedResults, 'Canonical results differ; checker never resets or seeds a database');
  return { coverage, actualResults, expectedResults };
}
if (require.main === module) {
  const db = createDatabase(process.env.COURSEWORK_DATABASE_URL || process.env.DATABASE_URL);
  checkCoursework(db).then(({ coverage }) => console.log(JSON.stringify({ ok: true, coverage }, null, 2)))
    .catch(() => { console.error('COURSEWORK_CHECK_FAILED: проверьте миграции, canonical seed и SQL-комплект'); process.exitCode = 1; })
    .finally(() => db.end());
}
module.exports = { requiredOperations, loadQueries, checkCoursework };
