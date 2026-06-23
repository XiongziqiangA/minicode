import { execSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const testDir = resolve(__dirname)
let passed = 0
let failed = 0

for (const file of readdirSync(testDir).filter(f => f.endsWith('.test.ts') && f !== 'run-tests.mjs')) {
  process.stdout.write('  ' + file + ' ... ')
  try {
    execSync('npx tsx ' + file, { cwd: testDir, stdio: 'pipe', timeout: 30000 })
    console.log('PASS')
    passed++
  } catch (e) {
    console.log('FAIL')
    const stderr = e.stderr ? String(e.stderr).trim() : ''
    console.error('    ' + (stderr.split('\n').pop() ?? ''))
    failed++
  }
}

console.log('\n' + (passed + failed) + ' tests, ' + passed + ' passed, ' + failed + ' failed')
process.exit(failed > 0 ? 1 : 0)
