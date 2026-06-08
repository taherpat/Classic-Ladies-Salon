// Run: node scripts/hashPassword.js
// Paste the output into your .env as OWNER_PASSWORD_HASH

const bcrypt = require('bcryptjs');
const readline = require('readline');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

rl.question('Enter owner password (min 8 chars): ', async (password) => {
  if (!password || password.length < 8) {
    console.error('\n❌ Password must be at least 8 characters.');
    process.exit(1);
  }
  console.log('\n⏳ Generating hash...');
  const hash = await bcrypt.hash(password, 12);
  console.log('\n✅ Add this to your .env:\n');
  console.log(`OWNER_PASSWORD_HASH=${hash}`);
  console.log('\n⚠️  Never commit your .env to Git.\n');
  rl.close();
});
