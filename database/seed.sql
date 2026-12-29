-- Optional sample seed data for local testing.
-- Password for all seeded accounts: Password@123

INSERT IGNORE INTO users (id, name, email, password_hash, role) VALUES
  (1, 'Dr. Ananya Sharma', 'ananya.sharma@clinic.local', '$2a$10$2wXzYc5p0Mo/r5qaAfhQq.aeh39w6PO8MEY1cHBHYR3imlnM2MrhW', 'DOCTOR'),
  (2, 'Dr. Rohan Mehta', 'rohan.mehta@clinic.local', '$2a$10$2wXzYc5p0Mo/r5qaAfhQq.aeh39w6PO8MEY1cHBHYR3imlnM2MrhW', 'DOCTOR'),
  (3, 'Priya Nair', 'priya.nair@clinic.local', '$2a$10$2wXzYc5p0Mo/r5qaAfhQq.aeh39w6PO8MEY1cHBHYR3imlnM2MrhW', 'PATIENT');

INSERT IGNORE INTO doctors (id, user_id, specialization) VALUES
  (1, 1, 'Cardiology'),
  (2, 2, 'Dermatology');

INSERT IGNORE INTO patients (id, user_id, date_of_birth, blood_group, allergies) VALUES
  (1, 3, '1996-05-14', 'O+', 'Penicillin');
