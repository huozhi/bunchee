import { execFile, spawn, type ChildProcess } from 'child_process'
import { promisify } from 'util'
import type { RollupWatcher } from 'rollup'
import { logger } from '../logger'

type OnSuccess = string | (() => void | Promise<void>)

const run = promisify(execFile)

/** How long a command may take to exit after SIGTERM before it is killed. */
const KILL_TIMEOUT = 3000

/**
 * Graphs of one package rebuild separately, and one edit can touch several of
 * them, such as the JS and the declarations. The build counts as done once all
 * of them have been idle for this long.
 */
const SETTLE_DELAY = 100

export function spawnCommand(command: string, cwd: string): ChildProcess {
  return spawn(command, { shell: true, stdio: 'inherit', cwd })
}

/** Calls `callback` after each build in which every watcher succeeded. */
export function onWatchersSuccess(
  watchers: RollupWatcher[],
  callback: () => void,
) {
  const pending = new Set(watchers)
  let timer: NodeJS.Timeout | undefined

  for (const watcher of watchers) {
    let failed = false
    watcher.on('event', (event) => {
      if (event.code === 'START') {
        failed = false
        pending.add(watcher)
        clearTimeout(timer)
      } else if (event.code === 'ERROR') {
        failed = true
      } else if (event.code === 'END' && !failed) {
        // Rollup emits END after ERROR too. A failed watcher stays pending
        // until a later build of it succeeds.
        pending.delete(watcher)
        if (pending.size === 0) {
          clearTimeout(timer)
          timer = setTimeout(callback, SETTLE_DELAY)
        }
      }
    })
  }
}

/**
 * Runs `onSuccess` again on every call, one run at a time. A command that is
 * still running, such as a server, is stopped first.
 */
export function createSuccessRunner(onSuccess: OnSuccess, cwd: string) {
  let child: ChildProcess | undefined
  let queue = Promise.resolve()
  let queued = false

  async function next() {
    queued = false
    try {
      if (typeof onSuccess === 'function') {
        await onSuccess()
        return
      }
      if (child) await stopCommand(child)
      child = spawnCommand(onSuccess, cwd)
      child.on('error', (error) => logger.error(error))
    } catch (error) {
      logger.error(error)
    }
  }

  return () => {
    // A run that has not started yet will already see the latest build.
    if (queued) return
    queued = true
    queue = queue.then(next)
  }
}

const hasExited = (child: ChildProcess) =>
  child.exitCode !== null || child.signalCode !== null

async function stopCommand(child: ChildProcess) {
  if (hasExited(child) || child.pid === undefined) return
  const exited = new Promise<void>((resolve) => {
    child.once('exit', () => resolve())
  })

  if (process.platform === 'win32') {
    await run('taskkill', ['/pid', String(child.pid), '/T', '/F']).catch(() =>
      child.kill(),
    )
    await exited
    return
  }

  // The command runs in a shell, and stopping the shell alone can leave what
  // it started running, for example the server in `setup && node server.js`.
  const pids = await processTree(child.pid)
  signal(pids, 'SIGTERM')
  const deadline = Date.now() + KILL_TIMEOUT
  while (pids.some(isAlive)) {
    if (Date.now() > deadline) {
      signal(pids, 'SIGKILL')
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  await exited
}

/** A process and its descendants; just the process if `ps` is not available. */
async function processTree(root: number): Promise<number[]> {
  const pids = [root]
  try {
    const { stdout } = await run('ps', ['-A', '-o', 'pid=,ppid='])
    const rows = stdout
      .trim()
      .split('\n')
      .map((line) => line.trim().split(/\s+/).map(Number))
    for (const parent of pids) {
      for (const [pid, ppid] of rows) if (ppid === parent) pids.push(pid)
    }
  } catch {}
  return pids
}

function signal(pids: number[], name: NodeJS.Signals) {
  for (const pid of pids) {
    try {
      process.kill(pid, name)
    } catch {
      // Already gone.
    }
  }
}

function isAlive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
