// Creates the first Admin login (there is no public sign-up).
//
//   npm run create-admin -- <username> "<Full Name>" [temporary-password]
//
// Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and WORKER_EMAIL_DOMAIN from .env.local.
// The admin must choose a new password at first login.
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY
const domain = process.env.WORKER_EMAIL_DOMAIN || 'workers.euroasia.internal'

const [rawUsername, fullName, givenPassword] = process.argv.slice(2)

function fail(msg) {
  console.error(`\n✖ ${msg}\n`)
  process.exit(1)
}

if (!url || !serviceKey) fail('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.')
if (!rawUsername || !fullName) fail('Usage: npm run create-admin -- <username> "<Full Name>" [temporary-password]')

const username = rawUsername.trim().toLowerCase()
if (!/^[a-z0-9._]{3,32}$/.test(username)) fail('Username: 3-32 characters, lowercase letters, numbers, dot or underscore.')

const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const password = givenPassword ?? Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join('')
if (password.length < 8) fail('The temporary password needs at least 8 characters.')

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

const { data: role, error: roleError } = await admin.from('roles').select('id').eq('key', 'admin').single()
if (roleError || !role) fail(`Could not find the admin role. Did you run supabase/schema.sql? (${roleError?.message ?? 'no row'})`)

const { data: taken } = await admin.from('workers').select('id').eq('username', username).maybeSingle()
if (taken) fail(`The username "${username}" already exists.`)

const { data: created, error: authError } = await admin.auth.admin.createUser({
  email: `${username}@${domain}`,
  password,
  email_confirm: true,
  user_metadata: { username, full_name: fullName },
})
if (authError || !created?.user) fail(`Could not create the login: ${authError?.message ?? 'unknown error'}`)

const { error: insertError } = await admin.from('workers').insert({
  id: created.user.id,
  username,
  full_name: fullName.trim(),
  role_id: role.id,
  must_change_password: true,
})
if (insertError) {
  await admin.auth.admin.deleteUser(created.user.id)
  fail(`Could not create the worker row: ${insertError.message}`)
}

console.log('\n✔ Admin created\n')
console.log(`  Username:           ${username}`)
console.log(`  Temporary password: ${password}`)
console.log('\n  Log in at /login. You will be asked to choose your own password.\n')
