<?php
require_once __DIR__ . "/db.php";
require_once __DIR__ . "/helpers.php";
function getBearerToken(): ?string
{
    $authHeader =
        $_SERVER["HTTP_AUTHORIZATION"] ??
        (apache_request_headers()["Authorization"] ?? "");
    if (preg_match("/Bearer\s+(\S+)/i", $authHeader, $m)) {
        return $m[1];
    }
    foreach (["fa_staff_token", "fa_admin_token"] as $name) {
        if (!empty($_COOKIE[$name])) {
            return $_COOKIE[$name];
        }
    }
    return null;
}
function resolveSession(PDO $db, string $token, string $userType): ?array
{
    $stmt = $db->prepare('SELECT s.user_id, s.expires_at
         FROM sessions s
         WHERE s.session_token = ?
           AND s.user_type     = ?
           AND s.expires_at    > NOW()
         LIMIT 1');
    $stmt->execute([$token, $userType]);
    $session = $stmt->fetch();
    if (!$session) {
        return null;
    }
    return $session;
}
function requireStaffAuth(): array
{
    $token = getBearerToken();
    if (!$token) {
        jsonErr("Unauthenticated. Please log in.", 401);
    }
    $db = getDB();
    $session = resolveSession($db, $token, "staff");
    if (!$session) {
        jsonErr("Session expired or invalid. Please log in again.", 401);
    }
    $stmt = $db->prepare('SELECT id, employee_id, name, email, designation, department,
                is_active, profile_photo, basic_salary
         FROM staff
         WHERE id = ?
         LIMIT 1');
    $stmt->execute([$session["user_id"]]);
    $staff = $stmt->fetch();
    if (!$staff || !(bool) $staff["is_active"]) {
        jsonErr("Account is inactive. Contact admin.", 401);
    }
    return $staff;
}
function requireAdminAuth(): array
{
    $token = getBearerToken();
    if (!$token) {
        jsonErr("Admin authentication required.", 401);
    }
    $db = getDB();
    $session = resolveSession($db, $token, "admin");
    if (!$session) {
        jsonErr("Admin session expired. Please log in again.", 401);
    }
    $stmt = $db->prepare('SELECT id, name, email, role, is_active
         FROM admins
         WHERE id = ?
         LIMIT 1');
    $stmt->execute([$session["user_id"]]);
    $admin = $stmt->fetch();
    if (!$admin || !(bool) $admin["is_active"]) {
        jsonErr("Admin account is inactive.", 401);
    }
    return $admin;
}
function requireSuperAdmin(): array
{
    $admin = requireAdminAuth();
    if ($admin["role"] !== "superadmin") {
        jsonErr("Superadmin access required.", 403);
    }
    return $admin;
}
function logoutSession(PDO $db, string $token): void
{
    $db->prepare("DELETE FROM sessions WHERE session_token = ?")->execute([
        $token,
    ]);
    foreach (["fa_staff_token", "fa_admin_token"] as $name) {
        if (isset($_COOKIE[$name])) {
            setcookie($name, "", [
                "expires" => time() - 3600,
                "path" => "/",
                "httponly" => true,
                "samesite" => "Strict",
            ]);
        }
    }
}
