require('dotenv').config();
const app = require('./src/app');
const { PORT } = require('./src/config/env');
const { testConnection } = require('./src/config/db');
const { startReminderJob } = require('./src/jobs/reminderJob');

const startServer = async () => {
  await testConnection();

  app.listen(PORT, () => {
    console.log(`\n🌸  Classic Ladies Salon API is running`);
    console.log(`📡  Port     : ${PORT}`);
    console.log(`🌍  Env      : ${process.env.NODE_ENV || 'development'}`);
    console.log(`❤️   Health   : http://localhost:${PORT}/health\n`);
  });

  // Start daily reminder cron job
  startReminderJob();
};

startServer().catch((err) => {
  console.error('❌ Failed to start server:', err.message);
  process.exit(1);
});
