<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
require_once __DIR__ . "/auth_check.php";
setCorsHeaders();
$admin = requireAdminAuth();
$db = getDB();
$search = trim($_GET["search"] ?? "");
$status = $_GET["status"] ?? "all";
$where = "1=1";
$params = [];
if ($search !== "") {
    $where .=
        " AND (s.name LIKE ? OR s.employee_id LIKE ? OR s.email LIKE ? OR s.designation LIKE ?)";
    $like = "%$search%";
    array_push($params, $like, $like, $like, $like);
}
if ($status === "active") {
    $where .= " AND s.is_active = 1 AND s.basic_salary > 0";
}
if ($status === "inactive") {
    $where .= " AND s.is_active = 0 AND s.basic_salary > 0";
}
if ($status === "pending") {
    $where .= " AND s.is_active = 0 AND s.basic_salary = 0";
}
$stmt = $db->prepare("SELECT s.id, s.employee_id, s.name, s.email, s.phone,
            s.designation, s.department, s.join_date,
            s.basic_salary, s.is_active, s.profile_photo,
            s.created_at,
            (s.basic_salary = 0 AND s.is_active = 0) AS is_pending
     FROM staff s
     WHERE $where
     ORDER BY s.created_at DESC");
$stmt->execute($params);
$list = $stmt->fetchAll();
$counts = $db
    ->query(
        "SELECT
       COUNT(*) as total,
       SUM(is_active = 1) as active,
       SUM(is_active = 0 AND basic_salary > 0) as inactive,
       SUM(is_active = 0 AND basic_salary = 0) as pending
     FROM staff",
    )
    ->fetch();
jsonOk(["staff" => $list, "counts" => $counts]);
