'use strict';

module.exports = async function* quietReporter(source) {
  const startedAt = Date.now();
  let passCount = 0;
  let failCount = 0;
  let skipCount = 0;
  const failures = [];

  for await (const event of source) {
    if (event.type === 'test:pass') {
      if (event.data?.details?.type !== 'suite') {
        passCount += 1;
      }
    } else if (event.type === 'test:fail') {
      if (event.data?.details?.type !== 'suite') {
        failCount += 1;
        const name = event.data?.name || 'Unnamed test';
        const err = event.data?.details?.error;
        const detail =
          (err && (err.stack || err.message)) ||
          (typeof err === 'string' ? err : JSON.stringify(err));
        failures.push(`FAIL: ${name}\n${detail}\n`);
      }
    } else if (event.type === 'test:skip') {
      if (event.data?.details?.type !== 'suite') {
        skipCount += 1;
      }
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  if (failures.length > 0) {
    for (const block of failures) {
      yield `${block}\n`;
    }
    yield `[unit] FAIL: ${failCount} failed, ${passCount} passed, ${skipCount} skipped in ${elapsedSec}s\n`;
  } else {
    const total = passCount + skipCount;
    yield `[unit] PASS: ${passCount}/${total} (0 failed${skipCount ? `, ${skipCount} skipped` : ''}) in ${elapsedSec}s\n`;
  }
};
