import assert from 'node:assert/strict';
import test from 'node:test';

import { CONTROL_CENTER_ACTIONS, ControlCenterTreeModel } from '../src/presentation/controlCenter.js';

test('expõe ações administrativas de memória, MongoDB e captura sem entradas paralelas de chat', () => {
  const actions = new ControlCenterTreeModel().getChildren();
  assert.equal(actions, CONTROL_CENTER_ACTIONS);
  assert.ok(actions.every((action) => action.command !== 'workbench.action.chat.open'));
  assert.ok(actions.every((action) => action.command !== 'aiDevAssistant.queryLocalMemory'));
  assert.ok(actions.some((action) => action.command === 'aiDevAssistant.mongodbStatus'));
  assert.ok(actions.some((action) => action.command === 'aiDevAssistant.migrateLegacyMongoIndexes'));
  assert.ok(actions.some((action) => action.command === 'aiDevAssistant.showStoredMemories'));
  assert.ok(actions.some((action) => action.command === 'aiDevAssistant.enableAutomaticInteractionCapture'));
  assert.ok(actions.some((action) => action.command === 'aiDevAssistant.disableAutomaticInteractionCapture'));
});

test('mantém ações explícitas e não executa efeitos ao construir o modelo', () => {
  const model = new ControlCenterTreeModel();
  assert.equal(typeof model.getChildren, 'function');
  assert.ok(CONTROL_CENTER_ACTIONS.every((action) => action.command.length > 0 && action.label.length > 0));
});
