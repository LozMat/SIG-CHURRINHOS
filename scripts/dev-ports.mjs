import { report } from './dev-config.mjs'

if (!(await report(true))) process.exitCode = 1
