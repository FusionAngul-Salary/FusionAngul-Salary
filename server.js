// ============================================================
// FUSION ANGUL RESTAURANT - Backend API Server
// Run: node server.js
// Requires: npm install express mysql2 bcryptjs cors express-session
// ============================================================

const express = require("express");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const session = require("express-session");
const path = require("path");

const app = express();
const PORT = 3001;

// ── DB CONFIG ── Change these to match your MySQL setup ──
const DB_CONFIG = {
  host: "localhost",
  user: "root",
  password: "", // your MySQL root password
  database: "fusion_angul",
  waitForConnections: true,
  connectionLimit: 10,
};

let pool;
(async () => {
  pool = await mysql.createPool(DB_CONFIG);
  console.log("✅ MySQL connected");
})();

// ── MIDDLEWARE ──
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname)));
app.use(
  session({
    secret: "fusionangul_secret_2026",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 8 * 60 * 60 * 1000 }, // 8 hours
  }),
);

// ── AUTH MIDDLEWARE ──
const requireAuth = (req, res, next) => {
  if (req.session.adminId) return next();
  res.status(401).json({ error: "Unauthorized" });
};

// ── HELPER ──
const db = async (sql, params = []) => {
  const [rows] = await pool.execute(sql, params);
  return rows;
};

// ============================================================
// AUTH ROUTES
// ============================================================
app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const [admin] = await db("SELECT * FROM admins WHERE email = ?", [email]);
    if (!admin) return res.status(401).json({ error: "Invalid credentials" });

    // Support plain text password for initial setup
    let valid = false;
    if (admin.password_hash.startsWith("$2")) {
      valid = await bcrypt.compare(password, admin.password_hash);
    } else {
      valid = password === admin.password_hash;
    }
    if (!valid) return res.status(401).json({ error: "Invalid credentials" });

    await db("UPDATE admins SET last_login=NOW() WHERE id=?", [admin.id]);
    req.session.adminId = admin.id;
    req.session.adminName = admin.name;
    req.session.role = admin.role;

    res.json({
      success: true,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        restaurantName: admin.restaurant_name,
        location: admin.restaurant_location,
      },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get("/api/me", requireAuth, async (req, res) => {
  const [admin] = await db(
    "SELECT id,name,email,role,restaurant_name,restaurant_location FROM admins WHERE id=?",
    [req.session.adminId],
  );
  res.json(admin);
});

// ============================================================
// DASHBOARD STATS
// ============================================================
app.get("/api/stats", requireAuth, async (req, res) => {
  try {
    const { month, year } = req.query;
    const m = month || new Date().toLocaleString("en-IN", { month: "long" });
    const y = year || new Date().getFullYear();

    const [payroll] = await db(
      `SELECT COALESCE(SUM(gross_salary),0) AS total_gross,
              COALESCE(SUM(net_salary),0) AS total_net,
              COALESCE(SUM(pf_employee+pf_employer),0) AS total_pf,
              COALESCE(SUM(esi_employee+esi_employer),0) AS total_esi,
              COUNT(*) AS record_count,
              SUM(status='pending') AS pending_count,
              SUM(status='paid') AS paid_count
       FROM salary_records WHERE month=? AND year=?`,
      [m, y],
    );

    const [staffStats] = await db(
      `SELECT COUNT(*) AS total, SUM(status='active') AS active,
              SUM(status='inactive') AS inactive, SUM(status='terminated') AS terminated
       FROM staff`,
    );

    const [pendingApprovals] = await db(
      `SELECT COUNT(*) AS cnt FROM pending_approvals WHERE status='pending'`,
    );

    const [todayAtt] = await db(
      `SELECT SUM(status='present') AS present, SUM(status='absent') AS absent,
              SUM(status='half_day') AS half FROM attendance WHERE date=CURDATE()`,
    );

    res.json({
      payroll: payroll[0] || {},
      staff: staffStats[0] || {},
      pendingApprovals: pendingApprovals[0]?.cnt || 0,
      todayAttendance: todayAtt[0] || {},
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// STAFF ROUTES
// ============================================================
app.get("/api/staff", requireAuth, async (req, res) => {
  try {
    const { status, dept, q } = req.query;
    let sql = `SELECT s.*, CONCAT(s.first_name,' ',COALESCE(s.last_name,'')) AS full_name FROM staff s WHERE 1=1`;
    const params = [];
    if (status && status !== "all") {
      sql += " AND s.status=?";
      params.push(status);
    }
    if (dept && dept !== "all") {
      sql += " AND s.department=?";
      params.push(dept);
    }
    if (q) {
      sql +=
        " AND (s.first_name LIKE ? OR s.last_name LIKE ? OR s.employee_id LIKE ? OR s.email LIKE ?)";
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += " ORDER BY s.id DESC";
    const rows = await db(sql, params);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/staff/:id", requireAuth, async (req, res) => {
  try {
    const [s] = await db(
      `SELECT *, CONCAT(first_name,' ',COALESCE(last_name,'')) AS full_name FROM staff WHERE id=?`,
      [req.params.id],
    );
    if (!s) return res.status(404).json({ error: "Not found" });
    const salaryRecs = await db(
      "SELECT * FROM salary_records WHERE staff_id=? ORDER BY year DESC, id DESC LIMIT 12",
      [req.params.id],
    );
    const advances = await db(
      "SELECT * FROM advances WHERE staff_id=? ORDER BY id DESC",
      [req.params.id],
    );
    res.json({ ...s, salary_records: salaryRecs, advances });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/staff", requireAuth, async (req, res) => {
  try {
    const d = req.body;
    // Generate employee ID
    const [cnt] = await db("SELECT COUNT(*) AS c FROM staff");
    const empId = `FA-${new Date().getFullYear()}-${String((cnt[0]?.c || 0) + 1).padStart(3, "0")}`;

    const existing = await db("SELECT id FROM staff WHERE email=?", [d.email]);
    if (existing.length)
      return res.status(400).json({ error: "Email already exists" });

    const result = await db(
      `INSERT INTO staff (employee_id,first_name,last_name,email,phone,designation,department,
        join_date,basic_salary,bank_name,bank_account,ifsc_code,pf_number,esi_number,uan,pan,aadhar,address,
        emergency_contact,blood_group,status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        empId,
        d.first_name,
        d.last_name || "",
        d.email,
        d.phone || "",
        d.designation,
        d.department,
        d.join_date || new Date().toISOString().split("T")[0],
        d.basic_salary || 15000,
        d.bank_name || "",
        d.bank_account || "",
        d.ifsc_code || "",
        d.pf_number || "",
        d.esi_number || "",
        d.uan || "",
        d.pan || "",
        d.aadhar || "",
        d.address || "",
        d.emergency_contact || "",
        d.blood_group || "",
        "active",
      ],
    );
    await db(
      "INSERT INTO audit_log (admin_id,action,table_name,record_id) VALUES (?,?,?,?)",
      [req.session.adminId, "ADD_STAFF", "staff", result.insertId],
    );
    res.json({ success: true, id: result.insertId, employeeId: empId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put("/api/staff/:id", requireAuth, async (req, res) => {
  try {
    const d = req.body;
    await db(
      `UPDATE staff SET first_name=?,last_name=?,email=?,phone=?,designation=?,department=?,
        join_date=?,basic_salary=?,bank_name=?,bank_account=?,ifsc_code=?,pf_number=?,
        esi_number=?,uan=?,pan=?,aadhar=?,address=?,emergency_contact=?,blood_group=?,status=?,updated_at=NOW()
       WHERE id=?`,
      [
        d.first_name,
        d.last_name || "",
        d.email,
        d.phone || "",
        d.designation,
        d.department,
        d.join_date,
        d.basic_salary,
        d.bank_name || "",
        d.bank_account || "",
        d.ifsc_code || "",
        d.pf_number || "",
        d.esi_number || "",
        d.uan || "",
        d.pan || "",
        d.aadhar || "",
        d.address || "",
        d.emergency_contact || "",
        d.blood_group || "",
        d.status || "active",
        req.params.id,
      ],
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete("/api/staff/:id", requireAuth, async (req, res) => {
  try {
    const [s] = await db("SELECT * FROM staff WHERE id=?", [req.params.id]);
    if (!s) return res.status(404).json({ error: "Not found" });
    // Archive before deleting
    const salRecs = await db("SELECT * FROM salary_records WHERE staff_id=?", [
      req.params.id,
    ]);
    const [totals] = await db(
      "SELECT COALESCE(SUM(net_salary),0) AS total, COUNT(*) AS months FROM salary_records WHERE staff_id=?",
      [req.params.id],
    );
    await db(
      `INSERT INTO archived_staff (original_staff_id,employee_id,full_name,email,phone,designation,department,
        join_date,termination_date,termination_reason,termination_note,total_salary_paid,total_months_worked,
        last_salary,pf_number,esi_number,uan,pan,bank_name,bank_account,salary_history,archived_by)
       VALUES (?,?,?,?,?,?,?,?,CURDATE(),?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        s.id,
        s.employee_id,
        `${s.first_name} ${s.last_name || ""}`,
        s.email,
        s.phone || "",
        s.designation,
        s.department,
        s.join_date,
        req.body.reason || "other",
        req.body.note || "",
        totals[0]?.total || 0,
        totals[0]?.months || 0,
        salRecs[salRecs.length - 1]?.net_salary || 0,
        s.pf_number || "",
        s.esi_number || "",
        s.uan || "",
        s.pan || "",
        s.bank_name || "",
        s.bank_account || "",
        JSON.stringify(salRecs),
        req.session.adminId,
      ],
    );
    await db("DELETE FROM staff WHERE id=?", [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Toggle status
app.patch("/api/staff/:id/status", requireAuth, async (req, res) => {
  try {
    await db("UPDATE staff SET status=?,updated_at=NOW() WHERE id=?", [
      req.body.status,
      req.params.id,
    ]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// SALARY ROUTES
// ============================================================
app.get("/api/salary", requireAuth, async (req, res) => {
  try {
    const { month, year, status, staff_id } = req.query;
    let sql = `SELECT sr.*, CONCAT(s.first_name,' ',COALESCE(s.last_name,'')) AS staff_name,
                s.designation, s.department, s.employee_id, s.bank_name, s.bank_account,
                s.ifsc_code, s.pf_number, s.esi_number, s.uan, s.pan
               FROM salary_records sr
               JOIN staff s ON sr.staff_id=s.id WHERE 1=1`;
    const params = [];
    if (month) {
      sql += " AND sr.month=?";
      params.push(month);
    }
    if (year) {
      sql += " AND sr.year=?";
      params.push(year);
    }
    if (status && status !== "all") {
      sql += " AND sr.status=?";
      params.push(status);
    }
    if (staff_id) {
      sql += " AND sr.staff_id=?";
      params.push(staff_id);
    }
    sql += " ORDER BY sr.year DESC, sr.id DESC";
    const rows = await db(sql, params);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/salary", requireAuth, async (req, res) => {
  try {
    const d = req.body;
    const existing = await db(
      "SELECT id FROM salary_records WHERE staff_id=? AND month=? AND year=?",
      [d.staff_id, d.month, d.year],
    );
    if (existing.length)
      return res
        .status(400)
        .json({ error: `Salary already assigned for ${d.month} ${d.year}` });

    const lwp =
      d.days_worked < d.total_working_days
        ? Math.round(
            (d.gross_salary / d.total_working_days) *
              (d.total_working_days - d.days_worked),
          )
        : 0;
    const effGross = d.gross_salary - lwp;
    const basic = Math.round(effGross * 0.6);
    const pf_emp = Math.round(basic * 0.12);
    const pf_empr = Math.round(basic * 0.12);
    const esi_emp = Math.round(effGross * 0.0075);
    const esi_empr = Math.round(effGross * 0.0325);
    const net =
      d.gross_salary -
      pf_emp -
      esi_emp -
      (d.tds || 0) -
      (d.advance_deduction || 0) -
      (d.other_deductions || 0) -
      lwp;

    const result = await db(
      `INSERT INTO salary_records (staff_id,month,year,gross_salary,basic,hra,medical_allowance,conveyance,
        special_allowance,days_worked,total_working_days,pf_employee,pf_employer,esi_employee,esi_employer,
        tds,advance_deduction,other_deductions,lwp_deduction,net_salary,status,remarks,generated_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        d.staff_id,
        d.month,
        d.year,
        d.gross_salary,
        basic,
        Math.round(effGross * 0.2),
        Math.round(effGross * 0.05),
        Math.round(effGross * 0.08),
        d.gross_salary -
          basic -
          Math.round(effGross * 0.2) -
          Math.round(effGross * 0.05) -
          Math.round(effGross * 0.08),
        d.days_worked,
        d.total_working_days,
        pf_emp,
        pf_empr,
        esi_emp,
        esi_empr,
        d.tds || 0,
        d.advance_deduction || 0,
        d.other_deductions || 0,
        lwp,
        Math.max(0, net),
        "pending",
        d.remarks || "",
        req.session.adminId,
      ],
    );
    res.json({ success: true, id: result.insertId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/salary/:id/status", requireAuth, async (req, res) => {
  try {
    const { status, payment_mode, transaction_id } = req.body;
    await db(
      `UPDATE salary_records SET status=?,payment_date=?,payment_mode=?,transaction_id=?,updated_at=NOW() WHERE id=?`,
      [
        status,
        status === "paid" ? new Date().toISOString().split("T")[0] : null,
        payment_mode || "bank_transfer",
        transaction_id || null,
        req.params.id,
      ],
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/salary/mark-all-paid", requireAuth, async (req, res) => {
  try {
    const { month, year } = req.body;
    await db(
      `UPDATE salary_records SET status='paid', payment_date=CURDATE(), updated_at=NOW()
       WHERE status='pending'${month ? " AND month=?" : ""}${year ? " AND year=?" : ""}`,
      [...(month ? [month] : []), ...(year ? [year] : [])],
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete("/api/salary/:id", requireAuth, async (req, res) => {
  try {
    await db("DELETE FROM salary_records WHERE id=?", [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// ATTENDANCE ROUTES
// ============================================================
app.get("/api/attendance", requireAuth, async (req, res) => {
  try {
    const { month, staff_id } = req.query; // month = '2026-06'
    let sql = `SELECT a.*, CONCAT(s.first_name,' ',COALESCE(s.last_name,'')) AS staff_name,
                s.designation, s.employee_id
               FROM attendance a JOIN staff s ON a.staff_id=s.id WHERE 1=1`;
    const params = [];
    if (month) {
      sql += ' AND DATE_FORMAT(a.date,"%Y-%m")=?';
      params.push(month);
    }
    if (staff_id) {
      sql += " AND a.staff_id=?";
      params.push(staff_id);
    }
    sql += " ORDER BY a.date DESC";
    res.json(await db(sql, params));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/attendance/summary", requireAuth, async (req, res) => {
  try {
    const { month } = req.query; // '2026-06'
    const rows = await db(
      `SELECT s.id AS staff_id, CONCAT(s.first_name,' ',COALESCE(s.last_name,'')) AS name,
              s.designation, s.employee_id,
              SUM(a.status='present') AS present,
              SUM(a.status='absent') AS absent,
              SUM(a.status='half_day') AS half_day,
              SUM(a.status='holiday') AS holiday,
              SUM(a.status='leave') AS on_leave,
              MAX(CASE WHEN a.date=CURDATE() THEN a.status END) AS today_status
       FROM staff s
       LEFT JOIN attendance a ON s.id=a.staff_id AND DATE_FORMAT(a.date,'%Y-%m')=?
       WHERE s.status='active'
       GROUP BY s.id ORDER BY s.first_name`,
      [month || new Date().toISOString().slice(0, 7)],
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/attendance", requireAuth, async (req, res) => {
  try {
    const { staff_id, date, status, note } = req.body;
    await db(
      `INSERT INTO attendance (staff_id,date,status,note,marked_by) VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE status=VALUES(status),note=VALUES(note),marked_by=VALUES(marked_by)`,
      [staff_id, date, status, note || "", req.session.adminId],
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/attendance/bulk", requireAuth, async (req, res) => {
  try {
    const { staff_ids, date, status } = req.body;
    for (const sid of staff_ids) {
      await db(
        `INSERT INTO attendance (staff_id,date,status,marked_by) VALUES (?,?,?,?)
         ON DUPLICATE KEY UPDATE status=VALUES(status),marked_by=VALUES(marked_by)`,
        [sid, date, status, req.session.adminId],
      );
    }
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// PENDING APPROVALS ROUTES
// ============================================================
app.get("/api/approvals", requireAuth, async (req, res) => {
  try {
    res.json(
      await db(
        "SELECT * FROM pending_approvals WHERE status='pending' ORDER BY registered_at DESC",
      ),
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/approvals", async (req, res) => {
  // Public endpoint — portal signup
  try {
    const {
      name,
      email,
      phone,
      designation,
      department,
      password,
      id_proof_type,
      id_proof_number,
      note,
    } = req.body;
    const existing = await db(
      "SELECT id FROM pending_approvals WHERE email=?",
      [email],
    );
    if (existing.length)
      return res
        .status(400)
        .json({ error: "A request with this email already exists" });
    const staffExist = await db("SELECT id FROM staff WHERE email=?", [email]);
    if (staffExist.length)
      return res
        .status(400)
        .json({ error: "Email already registered as staff" });
    const hash = await bcrypt.hash(password, 10);
    await db(
      `INSERT INTO pending_approvals (name,email,phone,designation,department,password_hash,id_proof_type,id_proof_number,note)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        name,
        email,
        phone || "",
        designation,
        department,
        hash,
        id_proof_type || "",
        id_proof_number || "",
        note || "",
      ],
    );
    res.json({
      success: true,
      message: "Registration submitted. Please wait for admin approval.",
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/approvals/:id/approve", requireAuth, async (req, res) => {
  try {
    const [appr] = await db("SELECT * FROM pending_approvals WHERE id=?", [
      req.params.id,
    ]);
    if (!appr) return res.status(404).json({ error: "Not found" });

    const [cnt] = await db("SELECT COUNT(*) AS c FROM staff");
    const empId = `FA-${new Date().getFullYear()}-${String((cnt[0]?.c || 0) + 1).padStart(3, "0")}`;

    const nameParts = appr.name.split(" ");
    const result = await db(
      `INSERT INTO staff (employee_id,first_name,last_name,email,phone,designation,department,join_date,basic_salary,status)
       VALUES (?,?,?,?,?,?,?,CURDATE(),15000,'active')`,
      [
        empId,
        nameParts[0],
        nameParts.slice(1).join(" ") || "",
        appr.email,
        appr.phone || "",
        appr.designation,
        appr.department,
      ],
    );
    await db(
      "UPDATE pending_approvals SET status='approved',reviewed_at=NOW(),reviewed_by=? WHERE id=?",
      [req.session.adminId, req.params.id],
    );
    await db(
      "INSERT INTO audit_log (admin_id,action,table_name,record_id) VALUES (?,?,?,?)",
      [req.session.adminId, "APPROVE_STAFF", "staff", result.insertId],
    );
    res.json({ success: true, employeeId: empId, staffId: result.insertId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/approvals/:id/reject", requireAuth, async (req, res) => {
  try {
    await db(
      "UPDATE pending_approvals SET status='rejected',reviewed_at=NOW(),reviewed_by=?,rejection_reason=? WHERE id=?",
      [req.session.adminId, req.body.reason || "", req.params.id],
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// ADVANCES ROUTES
// ============================================================
app.get("/api/advances", requireAuth, async (req, res) => {
  try {
    const rows = await db(
      `SELECT a.*, CONCAT(s.first_name,' ',COALESCE(s.last_name,'')) AS staff_name, s.employee_id
       FROM advances a JOIN staff s ON a.staff_id=s.id ORDER BY a.id DESC`,
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/advances", requireAuth, async (req, res) => {
  try {
    const d = req.body;
    const per_month = Math.ceil(d.amount / (d.repayment_months || 1));
    const result = await db(
      `INSERT INTO advances (staff_id,amount,reason,given_date,repayment_months,amount_per_month,approved_by)
       VALUES (?,?,?,?,?,?,?)`,
      [
        d.staff_id,
        d.amount,
        d.reason || "",
        d.given_date,
        d.repayment_months || 1,
        per_month,
        req.session.adminId,
      ],
    );
    res.json({ success: true, id: result.insertId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// LEAVES ROUTES
// ============================================================
app.get("/api/leaves", requireAuth, async (req, res) => {
  try {
    const rows = await db(
      `SELECT l.*, CONCAT(s.first_name,' ',COALESCE(s.last_name,'')) AS staff_name, s.employee_id
       FROM leaves l JOIN staff s ON l.staff_id=s.id ORDER BY l.id DESC`,
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/leaves/:id", requireAuth, async (req, res) => {
  try {
    await db("UPDATE leaves SET status=?,approved_by=? WHERE id=?", [
      req.body.status,
      req.session.adminId,
      req.params.id,
    ]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// ARCHIVED STAFF ROUTES
// ============================================================
app.get("/api/archived", requireAuth, async (req, res) => {
  try {
    res.json(
      await db("SELECT * FROM archived_staff ORDER BY archived_at DESC"),
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch("/api/archived/:id/fnf", requireAuth, async (req, res) => {
  try {
    await db(
      `UPDATE archived_staff SET full_and_final_status='paid',full_and_final_date=CURDATE(),
        full_and_final_amount=?,gratuity_paid=? WHERE id=?`,
      [req.body.amount || 0, req.body.gratuity_paid ? 1 : 0, req.params.id],
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// ANALYTICS ROUTES
// ============================================================
app.get("/api/analytics/payroll-trend", requireAuth, async (req, res) => {
  try {
    const rows = await db(
      `SELECT month, year, SUM(gross_salary) AS total_gross, SUM(net_salary) AS total_net,
              COUNT(*) AS staff_count
       FROM salary_records
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
       GROUP BY year, month ORDER BY year, FIELD(month,
         'January','February','March','April','May','June',
         'July','August','September','October','November','December')`,
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/analytics/dept-dist", requireAuth, async (req, res) => {
  try {
    res.json(
      await db(
        `SELECT department, COUNT(*) AS count, AVG(basic_salary) AS avg_salary
       FROM staff WHERE status='active' GROUP BY department`,
      ),
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// SETTINGS ROUTES
// ============================================================
app.put("/api/settings", requireAuth, async (req, res) => {
  try {
    const d = req.body;
    await db(
      "UPDATE admins SET name=?,restaurant_name=?,restaurant_location=?,email=? WHERE id=?",
      [
        d.name,
        d.restaurant_name,
        d.restaurant_location,
        d.email,
        req.session.adminId,
      ],
    );
    req.session.adminName = d.name;
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put("/api/settings/password", requireAuth, async (req, res) => {
  try {
    const { current, newPass } = req.body;
    const [admin] = await db("SELECT password_hash FROM admins WHERE id=?", [
      req.session.adminId,
    ]);
    let valid = false;
    if (admin.password_hash.startsWith("$2")) {
      valid = await bcrypt.compare(current, admin.password_hash);
    } else {
      valid = current === admin.password_hash;
    }
    if (!valid)
      return res.status(400).json({ error: "Current password incorrect" });
    if (newPass.length < 6)
      return res.status(400).json({ error: "Min 6 characters required" });
    const hash = await bcrypt.hash(newPass, 10);
    await db("UPDATE admins SET password_hash=? WHERE id=?", [
      hash,
      req.session.adminId,
    ]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// AUDIT LOG
// ============================================================
app.get("/api/audit", requireAuth, async (req, res) => {
  try {
    res.json(
      await db(
        `SELECT al.*, a.name AS admin_name FROM audit_log al
       LEFT JOIN admins a ON al.admin_id=a.id ORDER BY al.id DESC LIMIT 100`,
      ),
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================================
// START SERVER
// ============================================================
app.listen(PORT, () => {
  console.log(
    `\n🔥 Fusion Angul Admin Server running at http://localhost:${PORT}`,
  );
  console.log(`📁 Serving admin.html from: ${__dirname}`);
  console.log(`\n   Default login: admin@fusionangul.com / Admin@123\n`);
});
