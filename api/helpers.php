<?php
require_once __DIR__ . "/db.php";

// ─── CORS ──────────────────────────────────────────────────────
function setCORS(): void
{
    header("Access-Control-Allow-Origin: *");
    header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
    header("Access-Control-Allow-Headers: Content-Type, Authorization");
    header("Content-Type: application/json; charset=utf-8");
    if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
        http_response_code(200);
        exit();
    }
}

// ─── JSON response helpers ────────────────────────────────────
function jsonOut(mixed $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit();
}

function jsonError(string $msg, int $code = 400): void
{
    jsonOut(["error" => $msg], $code);
}

// ─── Minimal JWT (HS256) ──────────────────────────────────────
function jwtEncode(array $payload, int $expSeconds = 43200): string
{
    $header = base64url_encode(json_encode(["alg" => "HS256", "typ" => "JWT"]));
    $payload["iat"] = time();
    $payload["exp"] = time() + $expSeconds;
    $body = base64url_encode(json_encode($payload));
    $sig = base64url_encode(
        hash_hmac("sha256", "$header.$body", JWT_SECRET, true),
    );
    return "$header.$body.$sig";
}

function jwtDecode(string $token): ?array
{
    $parts = explode(".", $token);
    if (count($parts) !== 3) {
        return null;
    }
    [$header, $body, $sig] = $parts;
    $expected = base64url_encode(
        hash_hmac("sha256", "$header.$body", JWT_SECRET, true),
    );
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    $payload = json_decode(base64url_decode($body), true);
    if (!$payload || $payload["exp"] < time()) {
        return null;
    }
    return $payload;
}

function base64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), "+/", "-_"), "=");
}

function base64url_decode(string $data): string
{
    return base64_decode(
        strtr($data, "-_", "+/") .
            str_repeat("=", (4 - (strlen($data) % 4)) % 4),
    );
}

// ─── Auth middleware ──────────────────────────────────────────
function requireAdmin(): array
{
    $auth = $_SERVER["HTTP_AUTHORIZATION"] ?? "";
    $token = "";
    if (preg_match("/Bearer\s+(.+)/i", $auth, $m)) {
        $token = $m[1];
    }
    if (!$token) {
        jsonError("Unauthorized", 401);
    }
    $payload = jwtDecode($token);
    if (!$payload) {
        jsonError("Invalid token", 401);
    }
    return $payload;
}

// ─── Request body helper ──────────────────────────────────────
function requestBody(): array
{
    $raw = file_get_contents("php://input");
    $data = json_decode($raw, true) ?? [];
    return array_merge($_POST, $data);
}

function logActivity(
    string $action,
    string $entity,
    mixed $entityId,
    string $desc,
    string $by = "admin",
): void {
    try {
        $db = getDB();
        $ip = $_SERVER["REMOTE_ADDR"] ?? "";
        $stmt = $db->prepare(
            "INSERT INTO activity_log (action, entity, entity_id, description, performed_by, ip_address) VALUES (?,?,?,?,?,?)",
        );
        $stmt->execute([
            $action,
            $entity,
            $entityId !== null ? (string) $entityId : null,
            $desc,
            $by,
            $ip,
        ]);
    } catch (Throwable) {
        /* non-critical */
    }
}
// ─── Next employee ID ─────────────────────────────────────────
function nextEmployeeId(): string
{
    $db = getDB();
    $res = $db->query("SELECT COUNT(*) AS cnt FROM staff");
    $row = $res->fetch_assoc();
    $year = date("Y");
    return "FA-" .
        $year .
        "-" .
        str_pad((int) $row["cnt"] + 1, 3, "0", STR_PAD_LEFT);
}

// ─── Method check ─────────────────────────────────────────────
function requireMethod(string ...$methods): void
{
    if (!in_array($_SERVER["REQUEST_METHOD"], $methods, true)) {
        jsonError("Method not allowed", 405);
    }
}
