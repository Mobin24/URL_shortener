// Run with: node --test .claude/hooks/guard-git.test.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { check } from './guard-git.mjs'

const repo = (branch) => {
  const dir = mkdtempSync(join(tmpdir(), 'guard-git-'))
  execFileSync('git', ['init', '-q', '-b', branch, dir])
  return dir
}
const onMain = repo('main')
const onFeature = repo('feat/x')
after(() => {
  for (const dir of [onMain, onFeature]) rmSync(dir, { recursive: true })
})

const blocked = [
  [onFeature, 'git push --force'],
  [onFeature, 'git push -f origin feat/x'],
  [onFeature, 'git push -uf origin feat/x'],
  [onFeature, 'git push --force-with-lease origin feat/x'],
  [onFeature, 'git push origin +feat/x'],
  [onFeature, 'git push origin main'],
  [onFeature, 'git push origin "main"'],
  [onFeature, 'git push origin HEAD:main'],
  [onFeature, 'git push origin HEAD:refs/heads/master'],
  [onFeature, 'git push origin :main'],
  [onFeature, 'git push --all origin'],
  [onFeature, 'git checkout main && git push'],
  [onFeature, 'pnpm test; git push origin main'],
  [onFeature, `git -C ${onMain} push`],
  [onMain, 'git push'],
  [onMain, 'git push -u origin HEAD'],
  [onMain, 'GIT_TRACE=1 git push origin'],
  [onFeature, 'git commit --no-verify -m "x"'],
  [onFeature, 'git reset --hard HEAD~1'],
  [onFeature, 'git clean -fd'],
  [onFeature, 'git branch -D old'],
  [onFeature, 'git checkout -- .'],
  [onFeature, 'git restore .'],
  [onFeature, 'gh pr merge 3 --squash'],
  [onFeature, 'gh repo delete me/x'],
]
const allowed = [
  [onFeature, 'git push'],
  [onFeature, 'git push -u origin feat/x'],
  [onFeature, 'git push origin feat/main-page'],
  [onMain, 'git switch -c feat/y && git push -u origin HEAD'],
  [onMain, 'git commit -m "docs: never git push --force; use a PR && wait"'],
  [onFeature, 'git reset --soft HEAD~1'],
  [onFeature, 'git clean -n'],
  [onFeature, 'git branch -d merged'],
  [onFeature, 'git restore src/app.ts'],
  [onFeature, 'gh pr create --title "feat: x"'],
  [onFeature, 'echo git push origin main'],
]

for (const [cwd, command] of blocked) {
  test(`blocks: ${command}`, () => assert.ok(check(command, cwd)))
}
for (const [cwd, command] of allowed) {
  test(`allows: ${command}`, () => assert.equal(check(command, cwd), null))
}

const run = (input) => spawnSync(process.execPath, [join(import.meta.dirname, 'guard-git.mjs')], { input }).status
test('exit code 2 blocks', () => {
  assert.equal(run(JSON.stringify({ cwd: onMain, tool_input: { command: 'git push' } })), 2)
})
test('exit code 0 allows', () => {
  assert.equal(run(JSON.stringify({ cwd: onMain, tool_input: { command: 'git status' } })), 0)
})
test('unreadable input blocks', () => assert.equal(run('not json'), 2))
