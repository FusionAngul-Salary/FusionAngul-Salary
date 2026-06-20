<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
require_once __DIR__ . "/auth_check.php";
setCorsHeaders();
$staff = requireStaffAuth();
$db = getDB();
$stmt = $db->prepare(
    "SELECT * FROM salary_records WHERE staff_id = ? ORDER BY salary_month DESC LIMIT 12",
);
$stmt->execute([$staff["id"]]);
$salaries = $stmt->fetchAll();
$month = date("Y-m");
$att = $db->prepare("SELECT status, COUNT(*) as cnt FROM attendance
     WHERE staff_id = ? AND DATE_FORMAT(att_date,'%Y-%m') = ?
     GROUP BY status");
$att->execute([$staff["id"], $month]);
$attendance = [];
foreach ($att->fetchAll() as $row) {
    $attendance[$row["status"]] = (int) $row["cnt"];
}
$adv = $db->prepare("SELECT SUM(amount - recovered) as pending FROM advances
     WHERE staff_id = ? AND status != 'recovered'");
$adv->execute([$staff["id"]]);
$pendingAdvance = (float) ($adv->fetchColumn() ?? 0);
jsonOk([
    "staff" => $staff,
    "salary_records" => $salaries,
    "attendance" => $attendance,
    "pending_advance" => $pendingAdvance,
]);
