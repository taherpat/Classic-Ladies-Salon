-- ============================================================
-- Classic Ladies Salon — Services Seed Data
-- Run: npm run db:seed
-- Note: Prices are placeholders — update after confirming with Priyanka
-- ============================================================

INSERT INTO services (name, duration_minutes, price_min, price_max, category) VALUES
  -- Threading
  ('Threading & Eyebrows',   15,   80,    200, 'threading'),

  -- Waxing
  ('Waxing',                 30,  300,    700, 'waxing'),

  -- Nails
  ('Manicure & Nail Art',    30,  400,    900, 'nails'),
  ('Pedicure',               45,  500,   1000, 'nails'),

  -- Skin & Facials
  ('Facial & Cleanup',       45,  800,   2000, 'skin'),
  ('Korean Facial',          60, 1500,   3000, 'skin'),
  ('Japanese Facial',        60, 1800,   3500, 'skin'),

  -- Hair
  ('Haircut & Styling',      60,  500,   1200, 'hair'),
  ('Hair Colour',            60, 1000,   3000, 'hair'),
  ('Hair Treatment',         60,  800,   2500, 'hair'),
  ('Keratin / Smoothening',  90, 3000,   6000, 'hair'),

  -- Makeup
  ('Party Makeup',           60, 1500,   3000, 'makeup'),
  ('Bridal Makeup',         120, 5000,  10000, 'makeup')

ON CONFLICT DO NOTHING;

-- Verify
SELECT id, name, duration_minutes, category FROM services ORDER BY category, duration_minutes;
