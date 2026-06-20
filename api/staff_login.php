<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";

setCORS();
requireMethod("POST");

$body = requestBody();
$email = trim($body["email"] ?? "");
$password = trim($body["password"] ?? "");

if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    jsonError("Enter a valid email address.");
}
if (empty($password)) {
    jsonError("Password is required.");
}

$db = getDB(); // PDO instance
$ip =
    $_SERVER["HTTP_X_FORWARDED_FOR"] ?? ($_SERVER["REMOTE_ADDR"] ?? "unknown");

// ─── Brute-force check (last 10 min) ────────────────────────────
// NOTE: assumes an `activity_log` table with columns:
// action, ip_address, created_at  — adjust names if yours differ.
$window = date("Y-m-d H:i:s", strtotime("-10 minutes"));
$failStmt = $db->prepare(
    "SELECT COUNT(*) AS cnt FROM activity_log
     WHERE ip_address = ? AND action = 'STAFF_LOGIN_FAIL' AND created_at >= ?",
);
$failStmt->execute([$ip, $window]);
$fails = (int) $failStmt->fetch()["cnt"];

if ($fails >= 10) {
    jsonError("Too many failed attempts. Please wait 10 minutes.", 429);
}

// ─── Fetch staff by email ────────────────────────────────────────
// NOTE: change "password" below to "password_hash" if that's your
// actual column name in the `staff` table.
$stmt = $db->prepare(
    "SELECT id, employee_id, name, email, password, designation, department,
            is_active, profile_photo
     FROM staff WHERE email = ? LIMIT 1",
);
$stmt->execute([$email]);
$staff = $stmt->fetch();

if (!$staff) {
    pdoLog(
        $db,
        "STAFF_LOGIN_FAIL",
        "staff",
        null,
        "Unknown email: $email | IP: $ip",
    );
    jsonError("Invalid email or password.", 401);
}

if (!password_verify($password, $staff["password"])) {
    pdoLog(
        $db,
        "STAFF_LOGIN_FAIL",
        "staff",
        $staff["id"],
        "Wrong password | IP: $ip",
    );
    jsonError("Invalid email or password.", 401);
}

if (!(bool) $staff["is_active"]) {
    pdoLog(
        $db,
        "STAFF_LOGIN_BLOCKED",
        "staff",
        $staff["id"],
        "Inactive account login attempt | IP: $ip",
    );
    jsonError("Your account is inactive. Please contact the admin.", 401);
}

// ─── Issue JWT (helpers.php's jwtEncode, HS256) ──────────────────
$token = jwtEncode([
    "staff_id" => $staff["id"],
    "role" => "staff",
]);

pdoLog($db, "STAFF_LOGIN_OK", "staff", $staff["id"], "Login success | IP: $ip");

setcookie("fa_staff_token", $token, [
    "expires" => time() + 8 * 3600,
    "path" => "/",
    "httponly" => true,
    "samesite" => "Strict",
]);

jsonOut([
    "name" => $staff["name"],
    "employee_id" => $staff["employee_id"],
    "designation" => $staff["designation"],
    "department" => $staff["department"],
    "profile_photo" => $staff["profile_photo"],
    "staff_id" => $staff["id"],
    "token" => $token,
]);

// ─── Local PDO-safe activity logger ──────────────────────────────
// helpers.php's logActivity() uses mysqli bind_param(), which is
// incompatible with the PDO connection returned by db.php. Using a
// local PDO version here instead so it doesn't crash.
function pdoLog(
    PDO $db,
    string $action,
    string $entity,
    mixed $entityId,
    string $desc,
): void {
    try {
        $ip = $_SERVER["REMOTE_ADDR"] ?? "";
        $stmt = $db->prepare(
            "INSERT INTO activity_log (action, entity, entity_id, description, performed_by, ip_address)
             VALUES (?, ?, ?, ?, ?, ?)",
        );
        $stmt->execute([
            $action,
            $entity,
            $entityId !== null ? (string) $entityId : null,
            $desc,
            "staff",
            $ip,
        ]);
    } catch (Throwable $e) {
        // non-critical, swallow
    }
}
