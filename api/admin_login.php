<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
setCorsHeaders();
requirePost();
$body = getJsonBody();
$email = trim(strtolower($body["email"] ?? ""));
$password = trim($body["password"] ?? "");
if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    jsonErr("Enter a valid admin email address.");
}
if (empty($password)) {
    jsonErr("Password is required.");
}
$db = getDB();
$ip =
    $_SERVER["HTTP_X_FORWARDED_FOR"] ?? ($_SERVER["REMOTE_ADDR"] ?? "unknown");
$window = date("Y-m-d H:i", strtotime("-15 minutes"));
$failCheck = $db->prepare("SELECT COUNT(*) AS cnt
     FROM audit_log
     WHERE ip_address = ?
       AND action = 'ADMIN_LOGIN_FAIL'
       AND created_at >= ?");
$failCheck->execute([$ip, $window]);
$fails = (int) $failCheck->fetchColumn();
if ($fails >= 5) {
    auditLog(
        $db,
        null,
        "ADMIN_LOGIN_LOCKED",
        "admin",
        null,
        "IP locked out after $fails failures | IP: $ip",
    );
    jsonErr("Too many failed attempts. Please wait 15 minutes.", 429);
}
$stmt = $db->prepare('SELECT id, name, email, password, role, is_active
     FROM admins
     WHERE email = ?
     LIMIT 1');
$stmt->execute([$email]);
$admin = $stmt->fetch();
if (!$admin) {
    auditLog(
        $db,
        null,
        "ADMIN_LOGIN_FAIL",
        "admin",
        null,
        "Unknown admin email: $email | IP: $ip",
    );
    jsonErr("Invalid admin credentials.", 401);
}
if (!password_verify($password, $admin["password"])) {
    auditLog(
        $db,
        null,
        "ADMIN_LOGIN_FAIL",
        "admin",
        $admin["id"],
        "Wrong password | IP: $ip",
    );
    jsonErr("Invalid admin credentials.", 401);
}
if (!(bool) $admin["is_active"]) {
    auditLog(
        $db,
        $admin["id"],
        "ADMIN_LOGIN_BLOCKED",
        "admin",
        $admin["id"],
        "Disabled admin login attempt | IP: $ip",
    );
    jsonErr("This admin account is disabled. Contact the super-admin.", 401);
}
$token = createSession($db, $admin["id"], "admin");
$db->prepare("UPDATE admins SET last_login = NOW() WHERE id = ?")->execute([
    $admin["id"],
]);
auditLog(
    $db,
    $admin["id"],
    "ADMIN_LOGIN_OK",
    "admin",
    $admin["id"],
    "Admin login success | Role: {$admin["role"]} | IP: $ip",
);
setcookie("fa_admin_token", $token, [
    "expires" => time() + 8 * 3600,
    "path" => "/",
    "httponly" => true,
    "samesite" => "Strict",
]);
jsonOk([
    "name" => $admin["name"],
    "role" => $admin["role"],
    "admin_id" => $admin["id"],
    "token" => $token,
]);
