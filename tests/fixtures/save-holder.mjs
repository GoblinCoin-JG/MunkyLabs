import { trySaveLock } from '../../server/saveLock.ts'
const release = await trySaveLock(process.argv[2])
if (!release) throw Error('Could not acquire project')
process.once('message', () => process.exit(37))
process.send('acquired')
