// DEMO MODE: runs the whole app on this computer with sample data, without a Supabase project.
//
//   npm run demo            start (creates the demo database the first time)
//   npm run demo -- --reset wipe the demo data and start fresh
//
// Needs PostgreSQL and PostgREST from Homebrew:  brew install postgresql@17 postgrest
// Data lives in .demo/ in this folder. Nothing here touches your real Supabase project.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { startGateway, hashPassword } from '../demo/gateway.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, '.demo')
const pgdata = join(dir, 'pgdata')
const PG_PORT = 54330
const REST_PORT = 54331
const API_PORT = 54321
const APP_PORT = Number(process.env.PORT || 3000)
const DB = 'demo'

function fail(msg) {
  console.error(`\n✖ ${msg}\n`)
  process.exit(1)
}

function findBin(name, candidates) {
  for (const c of candidates) if (c && existsSync(join(c, name))) return join(c, name)
  const which = spawnSync('which', [name], { encoding: 'utf8' })
  return which.status === 0 ? which.stdout.trim() : null
}

const pgDirs = ['/opt/homebrew/opt/postgresql@17/bin', '/opt/homebrew/opt/postgresql@16/bin', '/usr/local/opt/postgresql@17/bin', '/opt/homebrew/bin', '/usr/local/bin']
const pg = Object.fromEntries(['initdb', 'pg_ctl', 'psql', 'createdb'].map((n) => [n, findBin(n, pgDirs)]))
const postgrest = findBin('postgrest', ['/opt/homebrew/bin', '/usr/local/bin'])
if (!pg.initdb || !pg.pg_ctl || !pg.psql) fail('PostgreSQL is not installed. Run:  brew install postgresql@17')
if (!postgrest) fail('PostgREST is not installed. Run:  brew install postgrest')

if (process.argv.includes('--reset')) {
  if (existsSync(join(pgdata, 'postmaster.pid'))) spawnSync(pg.pg_ctl, ['-D', pgdata, 'stop', '-m', 'fast'], { stdio: 'ignore', env: pgEnv })
  rmSync(dir, { recursive: true, force: true })
  console.log('Demo data wiped.')
}
mkdirSync(dir, { recursive: true })

const secretFile = join(dir, 'jwt-secret')
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'))
const jwtSecret = readFileSync(secretFile, 'utf8').trim()

// Postgres refuses to start on macOS without a valid locale in the environment.
const pgEnv = { ...process.env, LC_ALL: 'C', LANG: 'C' }
const run = (bin, args, opts = {}) => {
  const r = spawnSync(bin, args, { encoding: 'utf8', env: pgEnv, ...opts })
  if (r.status !== 0) fail(`${bin.split('/').pop()} ${args.join(' ')}\n${r.stderr || r.stdout}`)
  return r.stdout
}
const psql = (args, input) => run(pg.psql, ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'postgres', '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-o', '/dev/null', ...args], { input })

// 1. Database
const fresh = !existsSync(join(pgdata, 'PG_VERSION'))
if (fresh) {
  console.log('Creating the demo database (first run only)…')
  run(pg.initdb, ['-D', pgdata, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--locale=C'])
}
const status = spawnSync(pg.pg_ctl, ['-D', pgdata, 'status'], { encoding: 'utf8', env: pgEnv })
if (status.status !== 0) {
  run(pg.pg_ctl, ['-D', pgdata, '-l', join(dir, 'postgres.log'), '-w', '-o', `-p ${PG_PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, 'start'])
}
if (fresh) {
  run(pg.createdb, ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'postgres', DB])
  psql(['-f', join(root, 'demo', 'auth.sql')])
  psql(['-f', join(root, 'supabase', 'schema.sql')])
  const users = [
    ['d0000000-0000-0000-0000-000000000001', 'inshaf', 'Inshaf', 'Inshaf@123'],
    ['d0000000-0000-0000-0000-000000000002', 'nimali', 'Nimali Fernando', 'demo1234'],
    ['d0000000-0000-0000-0000-000000000003', 'ruwan', 'Ruwan Silva', 'demo1234'],
    ['d0000000-0000-0000-0000-000000000004', 'dilani', 'Dilani Perera', 'demo1234'],
    ['d0000000-0000-0000-0000-000000000005', 'kamal', 'Kamal Perera', 'demo1234'],
  ]
  const domain = process.env.WORKER_EMAIL_DOMAIN || 'workers.euroasia.internal'
  const q = (s) => `'${String(s).replace(/'/g, "''")}'`
  psql([], users.map(([id, u, name, pw]) =>
    `insert into auth.users(id, email, encrypted_password, raw_user_meta_data) values (${q(id)}, ${q(`${u}@${domain}`)}, ${q(hashPassword(pw))}, ${q(JSON.stringify({ username: u, full_name: name }))});`,
  ).join('\n'))
  psql(['-f', join(root, 'demo', 'seed.sql')])
  console.log('Sample data loaded.')
}

// 2. PostgREST (the same REST layer Supabase runs)
const conf = join(dir, 'postgrest.conf')
writeFileSync(conf, [
  `db-uri = "postgres://authenticator:demo-authenticator@127.0.0.1:${PG_PORT}/${DB}"`,
  `db-schemas = "public, demo_auth"`,
  `db-anon-role = "anon"`,
  `jwt-secret = "${jwtSecret}"`,
  `server-host = "127.0.0.1"`,
  `server-port = ${REST_PORT}`,
  `db-pool = 10`,
  `log-level = "error"`,
].join('\n'))
const children = []
const rest = spawn(postgrest, [conf], { stdio: ['ignore', 'inherit', 'inherit'] })
children.push(rest)

async function waitFor(url, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  fail(`Timed out waiting for ${url}`)
}
await waitFor(`http://127.0.0.1:${REST_PORT}/`)

// 3. Sign-in + API gateway
const { server, keys } = await startGateway({ port: API_PORT, postgrestUrl: `http://127.0.0.1:${REST_PORT}`, jwtSecret })

// 4. The app
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${API_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: keys.anon,
  SUPABASE_SERVICE_ROLE_KEY: keys.service,
  NEXT_PUBLIC_APP_URL: `http://localhost:${APP_PORT}`,
  NEXT_PUBLIC_DEMO_MODE: '1',
  CRON_SECRET: 'demo',
}
const next = spawn(join(root, 'node_modules', '.bin', 'next'), ['dev', '-p', String(APP_PORT)], { cwd: root, env, stdio: 'inherit' })
children.push(next)

console.log(`
  Euro Asia demo is starting at http://localhost:${APP_PORT}

  Log in as:  inshaf / Inshaf@123   Admin
              nimali / demo1234     Booking staff
              ruwan  / demo1234     Operations
              dilani / demo1234     Accountant
              kamal  / demo1234     Driver

  Press Ctrl+C to stop. Your demo data is kept in .demo/ (npm run demo -- --reset to start over).
`)

let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  for (const c of children) c.kill('SIGTERM')
  server.close()
  spawnSync(pg.pg_ctl, ['-D', pgdata, 'stop', '-m', 'fast'], { stdio: 'ignore', env: pgEnv })
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
next.on('exit', stop)
rest.on('exit', (code) => {
  if (!stopping) {
    console.error(`PostgREST stopped (code ${code}).`)
    stop()
  }
})
