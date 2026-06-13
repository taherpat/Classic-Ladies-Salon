// reminderJob.js — Daily appointment reminder cron job
//
// Runs every day at 10:00 AM IST
// Finds all approved bookings for TOMORROW and sends WhatsApp reminders
// Started in server.js on boot

const cron = require('node-cron');
const { query } = require('../config/db');
const { sendAppointmentReminder } = require('../services/twilioService');

const startReminderJob = () => {
  // 10:00 AM IST every day
  // node-cron with timezone handles DST automatically
  cron.schedule('0 10 * * *', async () => {
    console.log('\n⏰ [Reminder Job] Running daily reminder check...');

    try {
      // Find tomorrow's approved bookings (in IST)
      const result = await query(`
        SELECT
          b.id, b.booking_ref, b.customer_name, b.customer_phone,
          b.appointment_date, b.start_time::text,
          s.name AS service_name
        FROM bookings b
        JOIN services s ON b.service_id = s.id
        WHERE b.appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date + INTERVAL '1 day'
          AND b.status = 'approved'
      `);

      if (result.rows.length === 0) {
        console.log('   No appointments tomorrow — nothing to remind.');
        return;
      }

      console.log(`   Found ${result.rows.length} appointment(s) for tomorrow. Sending reminders...`);

      for (const booking of result.rows) {
        const sid = await sendAppointmentReminder(booking);
        if (sid) {
          console.log(`   ✅ Reminded: ${booking.booking_ref} — ${booking.customer_name}`);
        } else {
          console.log(`   ❌ Failed:   ${booking.booking_ref} — ${booking.customer_name}`);
        }
        // Small delay between messages to avoid Twilio rate limits
        await new Promise(r => setTimeout(r, 500));
      }

      console.log('   ✅ Reminder job complete.\n');
    } catch (err) {
      console.error('❌ [Reminder Job] Error:', err.message);
    }
  }, {
    timezone: 'Asia/Kolkata',
  });

  console.log('⏰ Reminder job scheduled — runs daily at 10:00 AM IST');
};

module.exports = { startReminderJob };
