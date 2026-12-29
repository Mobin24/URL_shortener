// PreToolUse hook: stops Claude from running git and gh commands that lose work
// or skip review. It prevents accidents; it is not a security boundary. Branch
// protection on GitHub is what actually enforces the rules.
// Exit 0 allows the command, exit 2 blocks it and shows stderr to Claude.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const PROTECTED = new Set(['main', 'master'])

// Split a shell command into simple commands, each a list of words. Operators
// inside quotes are text, so a commit message may mention "git push --force".
function parse(input) {
  const commands = [[]]
  let word = null
  let quote = null
  const endWord = () => {
    if (word !== null) commands.at(-1).push(word)
    word = null
  }
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (quote) {
      if (c === quote) quote = null
      else if (c === '\\' && quote === '"') word += input[++i] ?? ''
      else word += c
    } else if (c === '"' || c === "'") {
      quote = c
      word ??= ''
    } else if (c === '\\') {
      const next = input[++i] ?? ''
      if (next !== '\n') word = (word ?? '') + next
    } else if (/[;|&\n()]/.test(c)) {
      endWord()
      commands.push([])
    } else if (/\s/.test(c)) {
      endWord()
    } else {
      word = (word ?? '') + c
    }
  }
  endWord()
  return commands.filter((words) => words.length > 0)
}

function currentBranch(cwd) {
  try {
    return execFileSync('git', ['symbolic-ref', '--short', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null // detached HEAD, or not a repository
  }
}

// The first push has to create main, because there is nothing to open a pull
// request against yet. If the remote cannot be read, assume it is not empty.
function remoteIsEmpty(remote, cwd) {
  try {
    const heads = execFileSync('git', ['ls-remote', '--heads', remote], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 7000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' },
    })
    return heads.trim() === ''
  } catch {
    return false
  }
}

const hasShort = (args, letter) => args.some((a) => new RegExp(`^-[a-zA-Z]*${letter}`).test(a))

function checkPush(args, branch, cwd) {
  if (hasShort(args, 'f') || args.some((a) => a.startsWith('--force') || a === '--mirror')) {
    return 'Force pushing can erase commits.'
  }
  if (args.includes('--all') || args.includes('--branches')) {
    return 'Push one named branch, not all of them.'
  }
  const [remote = 'origin', ...refs] = args.filter((a) => !a.startsWith('-'))
  if (refs.some((r) => r.startsWith('+'))) return 'Force pushing can erase commits.'
  const targets = refs.length > 0 ? refs.map((r) => r.split(':').at(-1)) : ['HEAD']
  for (const target of targets) {
    const name = target === 'HEAD' || target === '@' ? branch : target.replace(/^refs\/heads\//, '')
    if (PROTECTED.has(name) && !remoteIsEmpty(remote, cwd)) {
      return `Do not push to ${name}. Push a branch and open a pull request.`
    }
  }
  return null
}

export function check(command, cwd) {
  let branch
  for (const words of parse(command)) {
    while (/^\w+=/.test(words[0] ?? '') || ['sudo', 'env', 'command', 'time'].includes(words[0])) {
      words.shift()
    }
    const [program, ...rest] = words

    if (program === 'gh') {
      if (rest[0] === 'pr' && rest[1] === 'merge') return 'Only the user merges pull requests.'
      if (rest[0] === 'repo' && rest[1] === 'delete') return 'Only the user deletes repositories.'
    }
    if (program !== 'git') continue

    let dir = cwd
    while (rest[0]?.startsWith('-')) {
      const flag = rest.shift()
      if (flag === '-C') dir = rest.shift()
      else if (flag === '-c') rest.shift()
    }
    const [sub, ...args] = rest

    if (sub === 'checkout' || sub === 'switch') {
      // Later commands in the same line run on the branch chosen here.
      const name = args.filter((a) => !a.startsWith('-'))[0]
      if (name && name !== '.') branch = name
    }
    if (['commit', 'push', 'merge'].includes(sub) && args.includes('--no-verify')) {
      return 'Do not skip git hooks. Fix what they report.'
    }
    if (sub === 'push') {
      const problem = checkPush(args, branch ?? currentBranch(dir), dir)
      if (problem) return problem
    }
    if (sub === 'reset' && args.includes('--hard')) return 'reset --hard discards uncommitted work.'
    if (sub === 'clean' && (hasShort(args, 'f') || args.includes('--force'))) {
      return 'clean -f deletes untracked files.'
    }
    if (sub === 'branch' && (hasShort(args, 'D') || (args.includes('--delete') && args.includes('--force')))) {
      return 'branch -D deletes a branch even if it is not merged.'
    }
    if ((sub === 'checkout' || sub === 'restore') && args.includes('.')) {
      return `${sub} . discards uncommitted work.`
    }
  }
  return null
}

if (process.argv[1] === import.meta.filename) {
  try {
    const { tool_input, cwd } = JSON.parse(readFileSync(0, 'utf8'))
    const problem = check(tool_input.command, cwd)
    if (problem) {
      console.error(`Blocked by .claude/hooks/guard-git.mjs: ${problem} Ask the user if it is really needed.`)
      process.exitCode = 2
    }
  } catch (error) {
    // Any other exit code would let the command through.
    console.error(`guard-git.mjs could not check this command: ${error.message}`)
    process.exitCode = 2
  }
}
