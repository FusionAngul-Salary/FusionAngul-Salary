<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
require_once __DIR__ . "/auth_check.php";
setCorsHeaders();
$db = getDB();
if ($_SERVER["REQUEST_METHOD"] === "GET") {
    requireAdminAuth();
    $month = $_GET["month"] ?? date("Y-m");
    $staffId = (int) ($_GET["staff_id"] ?? 0);
    $where = "DATE_FORMAT(att_date,'%Y-%m') = ?";
    $params = [$month];
    if ($staffId) {
        $where .= " AND staff_id = ?";
        $params[] = $staffId;
    }
    $rows = $db->prepare("SELECT a.*, s.name, s.employee_id, s.designation
         FROM attendance a
         JOIN staff s ON s.id = a.staff_id
         WHERE $where ORDER BY a.att_date, s.name");
    $rows->execute($params);
    jsonOk(["attendance" => $rows->fetchAll()]);
}
if ($_SERVER["REQUEST_METHOD"] === "POST") {
    requireAdminAuth();
    $body = getJsonBody();
    $staffId = (int) ($body["staff_id"] ?? 0);
    $date = $body["date"] ?? "";
    $status = $body["status"] ?? "present";
    $allowed = ["present", "absent", "half_day", "holiday", "sunday", "leave"];
    if (!$staffId || !$date) {
        jsonErr("staff_id and date required.");
    }
    if (!in_array($status, $allowed)) {
        jsonErr("Invalid status.");
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        jsonErr("Invalid date format. Use YYYY-MM-DD.");
    }
    $db->prepare(
        'INSERT INTO attendance (staff_id, att_date, status)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status)',
    )->execute([$staffId, $date, $status]);
    jsonOk(["message" => "Attendance marked."]);
}
jsonErr("Method not allowed.", 405);
