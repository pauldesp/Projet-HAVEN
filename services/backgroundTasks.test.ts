import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundTasksEnabled } from './backgroundTasks';

test('background tasks always run in production unless explicitly turned off', () => {
  assert.equal(backgroundTasksEnabled({ NODE_ENV: 'production' }), true);
  assert.equal(backgroundTasksEnabled({ NODE_ENV: 'production', HAVEN_BACKGROUND_TASKS: 'off' }), false);
});

test('background tasks are paused while developing, and can be turned on', () => {
  assert.equal(backgroundTasksEnabled({}), false);
  assert.equal(backgroundTasksEnabled({ NODE_ENV: 'development' }), false);
  assert.equal(backgroundTasksEnabled({ HAVEN_BACKGROUND_TASKS: 'ON ' }), true);
});
