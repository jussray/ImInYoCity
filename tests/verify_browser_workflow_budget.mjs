import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/philly-browser-proof.yml', import.meta.url), 'utf8');

test('Philly browser proof has a finite runner budget and retains every real verification lane', () => {
  assert.match(workflow, /^permissions:\n  contents: read$/m);
  assert.match(workflow, /^  pull_request:\s*$/m);
  assert.match(workflow, /^  workflow_dispatch:\s*$/m);
  assert.equal(workflow.match(/^    timeout-minutes: \d+$/gm)?.length, 1);
  assert.match(workflow, /^  browser-proof:\n    runs-on: ubuntu-latest\n(?:    #[^\n]*\n)*    timeout-minutes: 25$/m);
  assert.doesNotMatch(workflow, /continue-on-error/);
  const required = [
    'uses: actions/checkout@v4',
    'uses: actions/setup-python@v5',
    'uses: actions/setup-node@v4',
    'python -m pip install playwright Pillow',
    'python -m playwright install chromium',
    'node scripts/build.mjs',
    'node --test tests/verify_browser_workflow_budget.mjs',
    'node tests/verify_playable_vehicle.mjs',
    'node tests/verify_playable_tree.mjs',
    'node tests/verify_playable_character.mjs',
    'node tests/verify_playable_architecture.mjs',
    'node tests/verify_playable_street.mjs',
    'node tests/verify_playable_lighting.mjs',
    'node tests/verify_active_combat.mjs',
    'node tests/verify_dialogue_lifetime.mjs',
    'node tests/verify_timestep.mjs',
    'python tests/verify_game.py',
    'python tests/verify_service_worker.py',
    'python tests/verify_camera_clearance.py',
    'python tests/verify_fallback_boot.py',
    'python tests/verify_nova_dialogue.py',
    'python tests/verify_hud_layout.py',
    'python tests/verify_cinema_view.py',
    'uses: actions/upload-artifact@v4',
  ];
  let previous = -1;
  for (const check of required) {
    const offset = workflow.indexOf(check);
    assert.ok(offset > previous, check);
    assert.equal(offset, workflow.lastIndexOf(check), check);
    previous = offset;
  }
  assert.match(workflow, /- uses: actions\/upload-artifact@v4\n        if: always\(\)/);
  assert.equal(workflow.match(/^\s*if:\s*/gm)?.length, 1, 'only artifact upload may be conditional');
});
