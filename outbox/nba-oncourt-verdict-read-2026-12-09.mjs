// Runs check 19's own executor lines (scripts/verify-staged-items.mjs 1045-1060) against the lab checkout, importing the verdict functions from the relay's source file (not a copy).
import { readdirSync, readFileSync } from 'node:fs'
import { nbaOncourtThresholds, nbaLivePayload, nbaLiveLogFiles, NBA_LIVE_LOGS_FROM } from '../scripts/staged-verdicts.mjs'
const dir = process.env.LAB_DIR ? process.env.LAB_DIR + '/outbox' : '/home/user/field-laboratory/outbox'
const files = nbaLiveLogFiles(readdirSync(dir))
const p = nbaLivePayload(files.map((f) => ({ f, t: readFileSync(`${dir}/${f}`, 'utf8') })))
console.log('logs_from', NBA_LIVE_LOGS_FROM)
console.log('files', JSON.stringify(files))
console.log('payload', JSON.stringify(p))
console.log('status', nbaOncourtThresholds(p))
