-- LUNULA — демо-данные: 3 мастера, 6 услуг, 6 свотчей, график Пн–Сб.

INSERT OR IGNORE INTO services (id, slug, name_ru, duration_min, price_rub, buffer_min, active, sort) VALUES
  (1, 'classic',      'Классический маникюр',                 30,  1700, 15, 1, 10),
  (2, 'gel',          'Маникюр + гель-лак',                   60,  2900, 15, 1, 20),
  (3, 'spa',          'Спа-маникюр',                          75,  2900, 15, 1, 30),
  (4, 'japanese',     'Японский маникюр',                     60,  2600, 15, 1, 40),
  (5, 'pedicure',     'Педикюр + покрытие лаком',             60,  3100, 15, 1, 50),
  (6, 'all-inclusive','«Всё включено»: уход, гель-лак, педикюр', 150, 5900, 15, 1, 60);

INSERT OR IGNORE INTO masters (id, slug, name_ru, role, bio, active, sort) VALUES
  (1, 'anya',  'Аня',  'master', 'Чистые линии и спокойный темп.',      1, 10),
  (2, 'margo', 'Марго', 'master', 'Гель-лак и укрепление, любит графику.', 1, 20),
  (3, 'kira',  'Кира',  'master', 'Уход, спа и японские техники.',       1, 30);

INSERT OR IGNORE INTO master_services (master_id, service_id) VALUES
  (1, 1), (1, 2), (1, 3), (1, 4), (1, 6),
  (2, 1), (2, 2), (2, 5), (2, 6),
  (3, 1), (3, 2), (3, 3), (3, 4), (3, 5), (3, 6);

INSERT OR IGNORE INTO designs (id, slug, name_ru, swatch_hex, image_path, active, sort) VALUES
  (1, 'milk',      'Молочный',        '#F1E7DD', NULL, 1, 10),
  (2, 'oxblood',   'Бордо',           '#6E1F2A', NULL, 1, 20),
  (3, 'graphite',  'Графит',          '#3A3A3A', NULL, 1, 30),
  (4, 'sage',      'Шалфей',          '#A8B3A0', NULL, 1, 40),
  (5, 'champagne', 'Шампань',         '#D9C7A7', NULL, 1, 50),
  (6, 'noir',      'Чёрный глянец',   '#141414', NULL, 1, 60);

-- Пн–Сб 10:00–21:00 (weekday: 0 = воскресенье).
INSERT OR IGNORE INTO working_hours (master_id, weekday, start_min, end_min, active) VALUES
  (1, 1, 600, 1260, 1), (1, 2, 600, 1260, 1), (1, 3, 600, 1260, 1),
  (1, 4, 600, 1260, 1), (1, 5, 600, 1260, 1), (1, 6, 600, 1260, 1),
  (2, 1, 600, 1260, 1), (2, 2, 600, 1260, 1), (2, 3, 600, 1260, 1),
  (2, 4, 600, 1260, 1), (2, 5, 600, 1260, 1), (2, 6, 600, 1260, 1),
  (3, 1, 600, 1260, 1), (3, 2, 600, 1260, 1), (3, 3, 600, 1260, 1),
  (3, 4, 600, 1260, 1), (3, 5, 600, 1260, 1), (3, 6, 600, 1260, 1);
