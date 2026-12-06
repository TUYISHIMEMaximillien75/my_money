import crypto from 'node:crypto';
import readline from 'node:readline';

function hashPasscode(passcode) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

const arg = process.argv[2];

if (arg) {
  if (!arg.trim()) {
    console.error('Passcode cannot be empty.');
    process.exit(1);
  }
  console.log(hashPasscode(arg));
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  rl.question('Enter PIN or password to hash: ', (answer) => {
    rl.close();
    if (!answer.trim()) {
      console.error('Passcode cannot be empty.');
      process.exit(1);
    }
    console.log('\nAdd this to your .env or Vercel Environment Variables:\n');
    console.log(`APP_PASSCODE_HASH=${hashPasscode(answer)}`);
  });
}
