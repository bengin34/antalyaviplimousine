-- ============================================================
-- Seed route pricing
-- Run AFTER 001_initial_schema.sql
-- Adjust prices to match your actual rates before going live.
-- ============================================================

INSERT INTO routes (from_location, to_location, vehicle_type, price_eur, duration_min, distance_km) VALUES
  ('airport', 'belek',      'vito',    45.00,  35,  45),
  ('airport', 'belek',      'vclass',  75.00,  35,  45),
  ('airport', 'side',       'vito',    55.00,  55,  65),
  ('airport', 'side',       'vclass',  90.00,  55,  65),
  ('airport', 'kemer',      'vito',    60.00,  60,  50),
  ('airport', 'kemer',      'vclass',  95.00,  60,  50),
  ('airport', 'alanya',     'vito',    100.00, 120, 125),
  ('airport', 'alanya',     'vclass', 150.00, 120, 125),
  ('airport', 'alanya_bati', 'vito', 75.00, 100, 105),
  ('airport', 'alanya_bati', 'vclass', 95.00, 100, 105),
  ('airport', 'alanya_merkez', 'vito', 95.00, 120, 125),
  ('airport', 'alanya_merkez', 'vclass', 100.00, 120, 125),
  ('airport', 'alanya_dogu', 'vito', 100.00, 130, 138),
  ('airport', 'alanya_dogu', 'vclass', 110.00, 130, 138),
  ('airport', 'kargicak', 'vito', 110.00, 145, 150),
  ('airport', 'kargicak', 'vclass', 120.00, 145, 150),
  ('airport', 'demirtas', 'vito', 125.00, 165, 170),
  ('airport', 'demirtas', 'vclass', 135.00, 165, 170),
  ('airport', 'tekirova',   'vito',    80.00,  75,  75),
  ('airport', 'tekirova',   'vclass', 120.00,  75,  75),
  ('airport', 'kumluca',    'vito',   125.00,  80,  90),
  ('airport', 'kumluca',    'vclass', 175.00,  80,  90),
  ('airport', 'kas',        'vito',   175.00, 165, 185),
  ('airport', 'kas',        'vclass', 255.00, 165, 185),
  ('airport', 'manavgat',   'vito',    55.00,  65,  75),
  ('airport', 'manavgat',   'vclass',  90.00,  65,  75),
  ('airport', 'kizilagac',  'vito',    75.00,  75,  85),
  ('airport', 'kizilagac',  'vclass', 120.00,  75,  85),
  ('airport', 'bogazkent',  'vito',    50.00,  45,  48),
  ('airport', 'bogazkent',  'vclass',  85.00,  45,  48),
  ('airport', 'antalya',    'vito',    40.00,  25,  15),
  ('airport', 'antalya',    'vclass',  65.00,  25,  15),
  ('airport', 'bodrum',     'vito',   285.00, 300, 380),
  ('airport', 'bodrum',     'vclass', 335.00, 300, 380),
  ('airport', 'dalaman',    'vito',   185.00, 210, 235),
  ('airport', 'dalaman',    'vclass', 270.00, 210, 235),
  ('airport', 'fethiye',    'vito',   185.00, 180, 205),
  ('airport', 'fethiye',    'vclass', 270.00, 180, 205),
  ('airport', 'pamukkale',  'vito',   255.00, 180, 245),
  ('airport', 'pamukkale',  'vclass', 305.00, 180, 245),
  ('airport', 'kapadokya',  'vito',   335.00, 480, 540),
  ('airport', 'kapadokya',  'vclass', 355.00, 480, 540)
ON CONFLICT (from_location, to_location, vehicle_type)
DO UPDATE SET
  price_eur = EXCLUDED.price_eur,
  duration_min = EXCLUDED.duration_min,
  distance_km = EXCLUDED.distance_km;
