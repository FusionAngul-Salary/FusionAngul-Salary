<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
require_once __DIR__ . "/auth_check.php";
setCorsHeaders();
$db = getDB();
$recordId = (int) ($_GET["record_id"] ?? 0);
if (!$recordId) {
    jsonErr("record_id required.");
}
$token = getBearerToken();
$isAdmin = false;
$staffId = null;
try {
    $admin = requireAdminAuth();
    $isAdmin = true;
} catch (\Throwable $e) {
    $staffUser = requireStaffAuth();
    $staffId = $staffUser["id"];
}
$stmt = $db->prepare('SELECT sr.*, s.name, s.employee_id, s.designation, s.department,
            s.bank_name, s.bank_account, s.bank_ifsc,
            s.pf_number, s.esi_number, s.uan, s.pan, s.phone, s.email,
            s.join_date
     FROM salary_records sr
     JOIN staff s ON s.id = sr.staff_id
     WHERE sr.id = ?');
$stmt->execute([$recordId]);
$r = $stmt->fetch();
if (!$r) {
    jsonErr("Salary record not found.", 404);
}
if (!$isAdmin && $r["staff_id"] !== $staffId) {
    jsonErr("Access denied.", 403);
}
jsonOk(["slip" => $r]);
