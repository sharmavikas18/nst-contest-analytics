import { generateHash } from '../src/auth.ts';
let input='';
for await(const chunk of process.stdin)input+=chunk;
console.log(JSON.stringify({...await generateHash(input.replace(/\r?\n$/,'')),role:process.argv.includes('--admin')?'admin':'member'}));
