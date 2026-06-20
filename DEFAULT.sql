CREATE DATABASE IF NOT EXISTS fusion_angul CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fusion_angul;
CREATE TABLE IF NOT EXISTS staff (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    employee_id     VARCHAR(20) UNIQUE NOT NULL,
    name            VARCHAR(120) NOT NULL,
    email           VARCHAR(150) UNIQUE NOT NULL,
    password        VARCHAR(255) NOT NULL,
    phone           VARCHAR(15),
    designation     VARCHAR(80) NOT NULL,
    department      VARCHAR(80) NOT NULL,
    join_date       DATE NOT NULL,
    dob             DATE,
    address         TEXT,
    bank_name       VARCHAR(100),
    bank_account    VARCHAR(30),
    bank_ifsc       VARCHAR(15),
    pf_number       VARCHAR(30),
    esi_number      VARCHAR(30),
    uan             VARCHAR(20),
    pan             VARCHAR(12),
    basic_salary    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    is_active       TINYINT(1) NOT NULL DEFAULT 1,
    profile_photo   VARCHAR(255),
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS salary_records (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    staff_id        INT NOT NULL,
    salary_month    VARCHAR(7) NOT NULL,
    month_label     VARCHAR(20) NOT NULL,
    gross_salary    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    basic           DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    hra             DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    medical_allow   DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    conveyance      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    special_allow   DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    other_earnings  DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    pf_employee     DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    pf_employer     DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    esi_employee    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    esi_employer    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    tds             DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    advance_deduct  DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    lwp_deduct      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    other_deduct    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    total_deduct    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    net_salary      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    days_worked     INT NOT NULL DEFAULT 0,
    total_days      INT NOT NULL DEFAULT 26,
    days_absent     INT NOT NULL DEFAULT 0,
    half_days       INT NOT NULL DEFAULT 0,
    status          ENUM('pending','paid','hold') NOT NULL DEFAULT 'pending',
    payment_date    DATE,
    payment_mode    VARCHAR(50) DEFAULT 'Bank Transfer',
    remarks         TEXT,
    created_by      INT,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
    UNIQUE KEY unique_salary (staff_id, salary_month)
);
CREATE TABLE IF NOT EXISTS attendance (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    staff_id        INT NOT NULL,
    att_date        DATE NOT NULL,
    status          ENUM('present','absent','half_day','holiday','sunday','leave') NOT NULL DEFAULT 'present',
    check_in        TIME,
    check_out       TIME,
    remarks         VARCHAR(200),
    marked_by       INT,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
    UNIQUE KEY unique_attendance (staff_id, att_date)
);
CREATE TABLE IF NOT EXISTS advances (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    staff_id        INT NOT NULL,
    amount          DECIMAL(10,2) NOT NULL,
    advance_date    DATE NOT NULL,
    reason          TEXT,
    recovered       DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    status          ENUM('active','recovered','partial') DEFAULT 'active',
    approved_by     INT,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS admins (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    email           VARCHAR(150) UNIQUE NOT NULL,
    password        VARCHAR(255) NOT NULL,
    role            ENUM('superadmin','admin') DEFAULT 'admin',
    is_active       TINYINT(1) DEFAULT 1,
    last_login      TIMESTAMP NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT NOT NULL,
    user_type       ENUM('staff','admin') NOT NULL,
    session_token   VARCHAR(255) UNIQUE NOT NULL,
    expires_at      TIMESTAMP NOT NULL,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_log (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    admin_id        INT,
    action          VARCHAR(100),
    target_type     VARCHAR(50),
    target_id       INT,
    details         TEXT,
    ip_address      VARCHAR(45),
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO admins (name, email, password, role) VALUES
('Restaurant Admin', 'admin@fusionangul.com',
 '$2b$12$3UK8MpQomUW5ypPONOKCgO4lpK7ajkTdEzmOgO.xTnruwlag1398O',
 'superadmin');
INSERT INTO staff (employee_id, name, email, password, phone, designation, department,
    join_date, bank_name, bank_account, bank_ifsc, pf_number, esi_number, uan, pan, basic_salary)
VALUES
('FA-2024-001','Ravi Kumar Sahu','ravi@fusionangul.com',
 '$2y$12$Qe8G5vKlZ9Mw3TrX2nJ4OuWsT3bHfBsLc6iNkRmWjV7eAt0CgPy.',
 '9876543210','Head Chef','Kitchen','2024-01-10',
 'State Bank of India','20123456789','SBIN0001234','OD/ANL/00123/001',
 '12-98-765432-000-0001','100987654321','ABCDE1234F', 18000.00),
('FA-2024-002','Priya Mishra','priya@fusionangul.com',
 '$2y$12$Qe8G5vKlZ9Mw3TrX2nJ4OuWsT3bHfBsLc6iNkRmWjV7eAt0CgPy.',
 '9876543211','Sous Chef','Kitchen','2024-02-15',
 'Punjab National Bank','30987654321','PUNB0002345','OD/ANL/00123/002',
 '12-98-765432-000-0002','100987654322','BCDEF2345G', 16000.00),
('FA-2024-003','Amit Das','amit@fusionangul.com',
 '$2y$12$Qe8G5vKlZ9Mw3TrX2nJ4OuWsT3bHfBsLc6iNkRmWjV7eAt0CgPy.',
 '9876543212','Waiter','Service','2024-03-01',
 'Bank of Baroda','40876543210','BARB0003456','OD/ANL/00123/003',
 '12-98-765432-000-0003','100987654323','CDEFG3456H', 13000.00);
CREATE INDEX idx_salary_staff_month ON salary_records(staff_id, salary_month);
CREATE INDEX idx_attendance_staff_date ON attendance(staff_id, att_date);
CREATE INDEX idx_sessions_token ON sessions(session_token);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);